package db

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"sort"
	"strings"
	"time"

	"github.com/Geophysicists/Aiji/internal/models"
	"github.com/Geophysicists/Aiji/internal/seal"
)

const (
	EncryptionModeServer = "server"
	EncryptionModeE2EE   = "e2ee"
)

var (
	ErrPlaintextInE2EE  = errors.New("端到端加密模式已开启：请先输入独立加密主密码解锁后再保存（服务器拒绝写入明文）")
	ErrCipherInServer   = errors.New("当前账号为服务端透明加密模式，拒绝写入端到端加密密文，请刷新页面后重试")
	ErrE2EEAlreadyOn    = errors.New("该账号已开启端到端加密")
	ErrE2EENotEnabled   = errors.New("该账号尚未开启端到端加密")
	ErrE2EEAuthMismatch = errors.New("端到端加密密钥校验失败：独立加密主密码或恢复密钥不正确")
)

// scrubClauses wipes every business column after the full row has been sealed into enc_payload.
// Only sync metadata (user_id, id, sync_id, updated_at, deleted_at, version, delete_date), ordering,
// the read-only repayment lock flag and media file references (content-hash filenames used for
// orphan cleanup) remain in clear text.
var scrubClauses = map[string]string{
	"t_goods": `name = '', price = 0, currency = 'CNY', exchange_rate_to_cny = 1, purchase_date = '',
		daily_avg_price = NULL, payback_target_daily = NULL, expected_retirement_date = NULL, retirement_date = NULL,
		resale_price = NULL, warranty_date = NULL, category_id = 0, tags_json = '[]', surcharges_json = '[]',
		incomes_json = '[]', use_count = NULL, use_total = NULL, favorite = 0, remarks = ''`,
	"t_goods_usage": `goods_id = 0, delta = 0, occurred_at = 0, created_at = 0, undone_at = NULL, archived = 0, note = ''`,
	"t_category":    `title = '', sort_order = 0, status = 0`,
	"t_subscription": `name = '', billing_amount = 0, currency = 'CNY', cycle_unit = '', cycle_count = 0, start_date = '',
		trial_end_date = NULL, next_billing_date = NULL, auto_renew = 0, status = '', initial_total = 0,
		initial_total_locked = 0, initial_total_date = NULL, category = '', remarks = '', created_at = 0`,
	"t_subscription_category": `title = '', sort_order = 0, status = 0`,
	"t_subscription_payment": `subscription_id = 0, billing_date = '', amount = 0, currency = 'CNY', type = '',
		payment_status = '', source = '', occurrence_key = '', remarks = '', created_at = 0`,
	"t_subscription_price_history": `subscription_id = 0, amount = 0, currency = 'CNY', effective_date = '', remarks = '', created_at = 0`,
	"t_reminder_rule": `source_type = '', source_id = 0, event_type = '', enabled = 0, days_before = 0, reminder_time = '',
		last_scheduled_at = NULL, created_at = 0`,
	"t_value_record": `bill_type = '', amount = 0, type = '', category = '', tags_json = '[]', note = '',
		sync_source_type = '', sync_account_id = NULL, sync_repayment_id = NULL, created_at = 0`,
	"t_wealth_account": `kind = '', subtype = '', name = '', institution = '', code = '', currency = 'CNY',
		exchange_rate_to_cny = 1, principal = 0, current_value = 0, annual_rate = 0, maturity_date = NULL,
		credit_limit = 0, used_balance = 0, statement_day = NULL, total_principal = 0, remaining_principal = 0,
		repayment_method = '', total_periods = 0, paid_periods = 0, monthly_payment = 0, start_date = '',
		due_day = NULL, status = '', remarks = '', created_at = 0`,
	"t_wealth_repayment": `account_id = 0, account_kind = '', account_name = '', amount = 0, principal_part = 0,
		interest_part = 0, currency = 'CNY', exchange_rate_to_cny = 1, occurred_date = '', is_prepayment = 0,
		linked_value_record_id = 0, note = '', created_at = 0`,
	"t_mood_logs":   `emoji = '', content = '', created_at = 0, type = '', is_shredded = 0`,
	"t_time_slices": `duration_minutes = 0, created_at = 0, category_type = '', tags_json = '[]', note = ''`,
	"t_seed_items": `title = '', price = 0, item_url = '', channel = '', reason_tags_json = '[]', created_at = 0,
		status = '', cooling_at = NULL, duration_hours = NULL, trigger_reason = '', finalized_at = NULL,
		synced_goods_id = NULL, note = ''`,
}

// SetCipher installs the Scheme 1 server master-key cipher.
func (s *Store) SetCipher(c *seal.Cipher) { s.cipher = c }

func (s *Store) sealBytes(plain []byte) (string, error) {
	if s.cipher == nil {
		return string(plain), nil
	}
	return s.cipher.Encrypt(plain)
}

func (s *Store) sealString(plain string) string {
	if plain == "" || seal.IsServerSealed(plain) || seal.IsE2EE(plain) {
		return plain
	}
	out, err := s.sealBytes([]byte(plain))
	if err != nil {
		return plain
	}
	return out
}

func (s *Store) openString(v string) (string, error) {
	if !seal.IsServerSealed(v) {
		return v, nil
	}
	if s.cipher == nil {
		return "", errors.New("服务端数据加密主密钥未加载")
	}
	b, err := s.cipher.Decrypt(v)
	return string(b), err
}

// openRow restores business fields from enc_payload. For Scheme 2 rows it returns the E2EE ciphertext to attach.
func (s *Store) openRow(enc string, dst any) (string, error) {
	switch {
	case enc == "":
		return "", nil
	case seal.IsE2EE(enc):
		return enc, nil
	default:
		plain, err := s.openString(enc)
		if err != nil {
			return "", err
		}
		if err := json.Unmarshal([]byte(plain), dst); err != nil {
			return "", fmt.Errorf("解析加密载荷失败: %w", err)
		}
		return "", nil
	}
}

func (s *Store) encryptionModeTx(ctx context.Context, q interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}, userID string) string {
	var mode string
	if err := q.QueryRowContext(ctx, s.Rebind(`SELECT encryption_mode FROM users WHERE id = ?`), userID).Scan(&mode); err != nil {
		return EncryptionModeServer
	}
	if mode == EncryptionModeE2EE {
		return EncryptionModeE2EE
	}
	return EncryptionModeServer
}

// GetEncryptionMode returns "server" (Scheme 1) or "e2ee" (Scheme 2).
func (s *Store) GetEncryptionMode(ctx context.Context, userID string) string {
	return s.encryptionModeTx(ctx, s.db, userID)
}

// sealRow writes the encrypted payload and wipes plaintext business columns within the same transaction.
func (s *Store) sealRow(ctx context.Context, tx *sql.Tx, table, userID string, id int64, item any, e2ee, mode string) error {
	var enc string
	if mode == EncryptionModeE2EE {
		if !seal.IsE2EE(e2ee) {
			return ErrPlaintextInE2EE
		}
		enc = e2ee
	} else {
		if e2ee != "" {
			return ErrCipherInServer
		}
		raw, err := json.Marshal(item)
		if err != nil {
			return err
		}
		enc, err = s.sealBytes(raw)
		if err != nil {
			return err
		}
	}
	q := fmt.Sprintf(`UPDATE %s SET enc_payload = ?, %s WHERE user_id = ? AND id = ?`, table, scrubClauses[table])
	_, err := tx.ExecContext(ctx, s.Rebind(q), enc, userID, id)
	return err
}

// sortPullResponse restores the deterministic ordering previously provided by SQL ORDER BY on plaintext columns.
func sortPullResponse(r *models.SyncPullResponse) {
	sort.SliceStable(r.Goods, func(i, j int) bool {
		a, b := r.Goods[i], r.Goods[j]
		if a.SortOrder != b.SortOrder {
			return a.SortOrder < b.SortOrder
		}
		return a.ID > b.ID
	})
	sort.SliceStable(r.GoodsUsage, func(i, j int) bool {
		a, b := r.GoodsUsage[i], r.GoodsUsage[j]
		if a.OccurredAt != b.OccurredAt {
			return a.OccurredAt > b.OccurredAt
		}
		return a.ID > b.ID
	})
	sort.SliceStable(r.GoodsCategories, func(i, j int) bool {
		a, b := r.GoodsCategories[i], r.GoodsCategories[j]
		if a.SortOrder != b.SortOrder {
			return a.SortOrder < b.SortOrder
		}
		return a.ID < b.ID
	})
	sort.SliceStable(r.Subscriptions, func(i, j int) bool { return r.Subscriptions[i].ID > r.Subscriptions[j].ID })
	sort.SliceStable(r.SubscriptionCategories, func(i, j int) bool {
		a, b := r.SubscriptionCategories[i], r.SubscriptionCategories[j]
		if a.SortOrder != b.SortOrder {
			return a.SortOrder < b.SortOrder
		}
		return a.ID < b.ID
	})
	sort.SliceStable(r.SubscriptionPayments, func(i, j int) bool {
		a, b := r.SubscriptionPayments[i], r.SubscriptionPayments[j]
		if a.BillingDate != b.BillingDate {
			return a.BillingDate > b.BillingDate
		}
		return a.ID > b.ID
	})
	sort.SliceStable(r.SubscriptionPriceHistory, func(i, j int) bool {
		a, b := r.SubscriptionPriceHistory[i], r.SubscriptionPriceHistory[j]
		if a.EffectiveDate != b.EffectiveDate {
			return a.EffectiveDate > b.EffectiveDate
		}
		return a.ID > b.ID
	})
	sort.SliceStable(r.Reminders, func(i, j int) bool { return r.Reminders[i].ID > r.Reminders[j].ID })
	sort.SliceStable(r.ValueRecords, func(i, j int) bool {
		a, b := r.ValueRecords[i], r.ValueRecords[j]
		if a.CreatedAt != b.CreatedAt {
			return a.CreatedAt > b.CreatedAt
		}
		return a.ID > b.ID
	})
	sort.SliceStable(r.WealthAccounts, func(i, j int) bool {
		a, b := r.WealthAccounts[i], r.WealthAccounts[j]
		if a.SortOrder != b.SortOrder {
			return a.SortOrder < b.SortOrder
		}
		return a.ID < b.ID
	})
	sort.SliceStable(r.WealthRepayments, func(i, j int) bool {
		a, b := r.WealthRepayments[i], r.WealthRepayments[j]
		if a.OccurredDate != b.OccurredDate {
			return a.OccurredDate > b.OccurredDate
		}
		return a.ID > b.ID
	})
	sort.SliceStable(r.MoodLogs, func(i, j int) bool {
		a, b := r.MoodLogs[i], r.MoodLogs[j]
		if a.CreatedAt != b.CreatedAt {
			return a.CreatedAt > b.CreatedAt
		}
		return a.ID > b.ID
	})
	sort.SliceStable(r.TimeSlices, func(i, j int) bool {
		a, b := r.TimeSlices[i], r.TimeSlices[j]
		if a.CreatedAt != b.CreatedAt {
			return a.CreatedAt > b.CreatedAt
		}
		return a.ID > b.ID
	})
	sort.SliceStable(r.SeedItems, func(i, j int) bool {
		a, b := r.SeedItems[i], r.SeedItems[j]
		if a.CreatedAt != b.CreatedAt {
			return a.CreatedAt > b.CreatedAt
		}
		return a.ID > b.ID
	})

	for i := range r.Goods {
		if r.Goods[i].Tags == nil {
			r.Goods[i].Tags = []string{}
		}
		if r.Goods[i].Surcharges == nil {
			r.Goods[i].Surcharges = []models.MoneyItemEntry{}
		}
		if r.Goods[i].Incomes == nil {
			r.Goods[i].Incomes = []models.MoneyItemEntry{}
		}
	}
	for i := range r.ValueRecords {
		if r.ValueRecords[i].Tags == nil {
			r.ValueRecords[i].Tags = []string{}
		}
	}
	for i := range r.TimeSlices {
		if r.TimeSlices[i].Tags == nil {
			r.TimeSlices[i].Tags = []string{}
		}
	}
	for i := range r.SeedItems {
		if r.SeedItems[i].ReasonTags == nil {
			r.SeedItems[i].ReasonTags = []string{}
		}
	}
}

/* ---------------- STARTUP MIGRATION: PLAINTEXT -> SCHEME 1 ---------------- */

// MigrateEncryptAtRest seals every legacy plaintext row / setting / sync snapshot / secret with the server key.
func (s *Store) MigrateEncryptAtRest(ctx context.Context) (int, error) {
	if s.cipher == nil {
		return 0, errors.New("cipher not configured")
	}
	sealed := 0

	// 1. user_settings
	if rows, err := s.db.QueryContext(ctx, `SELECT user_id, settings_json, exchange_rates_json, wall_layouts_json FROM user_settings`); err == nil {
		type rec struct{ uid, a, b, c string }
		var list []rec
		for rows.Next() {
			var r rec
			if rows.Scan(&r.uid, &r.a, &r.b, &r.c) == nil {
				if seal.IsE2EE(r.a) {
					continue
				}
				if !seal.IsServerSealed(r.a) || !seal.IsServerSealed(r.b) || !seal.IsServerSealed(r.c) {
					list = append(list, r)
				}
			}
		}
		_ = rows.Close()
		for _, r := range list {
			if _, err := s.db.ExecContext(ctx, s.Rebind(`UPDATE user_settings SET settings_json = ?, exchange_rates_json = ?, wall_layouts_json = ? WHERE user_id = ?`),
				s.sealString(r.a), s.sealString(r.b), s.sealString(r.c), r.uid); err == nil {
				sealed++
			}
		}
	}

	// 2. sync code snapshots
	if rows, err := s.db.QueryContext(ctx, `SELECT sync_code, bundle_json FROM t_sync_codes`); err == nil {
		pending := map[string]string{}
		for rows.Next() {
			var code, raw string
			if rows.Scan(&code, &raw) == nil && !seal.IsServerSealed(raw) {
				pending[code] = raw
			}
		}
		_ = rows.Close()
		for code, raw := range pending {
			if _, err := s.db.ExecContext(ctx, s.Rebind(`UPDATE t_sync_codes SET bundle_json = ? WHERE sync_code = ?`), s.sealString(raw), code); err == nil {
				sealed++
			}
		}
	}

	// 3. system secrets
	for _, key := range []string{"smtp_pass", "wx_secret"} {
		var v string
		if err := s.db.QueryRowContext(ctx, s.Rebind(`SELECT cfg_value FROM system_config WHERE cfg_key = ?`), key).Scan(&v); err == nil && v != "" && !seal.IsServerSealed(v) {
			if _, err := s.db.ExecContext(ctx, s.Rebind(`UPDATE system_config SET cfg_value = ? WHERE cfg_key = ?`), s.sealString(v), key); err == nil {
				sealed++
			}
		}
	}

	// 4. active entity rows still in plaintext -> re-push through the sealing write path
	var unionParts []string
	for tbl := range scrubClauses {
		unionParts = append(unionParts, fmt.Sprintf("SELECT DISTINCT user_id FROM %s WHERE deleted_at = 0 AND enc_payload = ''", tbl))
	}
	uidRows, err := s.db.QueryContext(ctx, strings.Join(unionParts, " UNION "))
	if err != nil {
		return sealed, err
	}
	var uids []string
	for uidRows.Next() {
		var uid string
		if uidRows.Scan(&uid) == nil {
			uids = append(uids, uid)
		}
	}
	_ = uidRows.Close()

	for _, uid := range uids {
		if s.GetEncryptionMode(ctx, uid) == EncryptionModeE2EE {
			continue
		}
		delta, err := s.PullDelta(ctx, uid, 0)
		if err != nil {
			log.Printf("[aiji] at-rest migration: read user %s failed: %v", uid, err)
			continue
		}
		req := models.SyncPushRequest{
			Goods:                    delta.Goods,
			GoodsUsage:               delta.GoodsUsage,
			GoodsCategories:          delta.GoodsCategories,
			Subscriptions:            delta.Subscriptions,
			SubscriptionCategories:   delta.SubscriptionCategories,
			SubscriptionPayments:     delta.SubscriptionPayments,
			SubscriptionPriceHistory: delta.SubscriptionPriceHistory,
			Reminders:                delta.Reminders,
			ValueRecords:             delta.ValueRecords,
			WealthAccounts:           delta.WealthAccounts,
			WealthRepayments:         delta.WealthRepayments,
			MoodLogs:                 delta.MoodLogs,
			TimeSlices:               delta.TimeSlices,
			SeedItems:                delta.SeedItems,
		}
		tx, err := s.db.BeginTx(ctx, nil)
		if err != nil {
			continue
		}
		if err := s.applyPushTx(ctx, tx, uid, req, time.Now().UnixMilli()); err != nil {
			_ = tx.Rollback()
			log.Printf("[aiji] at-rest migration: seal user %s failed: %v", uid, err)
			continue
		}
		if err := tx.Commit(); err == nil {
			sealed++
		}
	}

	// 5. wipe plaintext left on soft-deleted tombstones
	for tbl, clause := range scrubClauses {
		q := fmt.Sprintf("UPDATE %s SET %s WHERE deleted_at > 0 AND enc_payload = ''", tbl, clause)
		if res, err := s.db.ExecContext(ctx, q); err == nil {
			if n, _ := res.RowsAffected(); n > 0 {
				sealed++
			}
		}
	}
	return sealed, nil
}

/* ---------------- SCHEME 2: END-TO-END ENCRYPTION KEY MANAGEMENT ---------------- */

func (s *Store) GetEncryptionStatus(ctx context.Context, userID string) (models.EncryptionStatus, string, error) {
	st := models.EncryptionStatus{Mode: EncryptionModeServer, ServerAtRest: "AES-256-GCM"}
	var mode, authHash string
	err := s.db.QueryRowContext(ctx, s.Rebind(`SELECT encryption_mode, e2ee_kdf_salt, e2ee_kdf_iterations, e2ee_wrapped_dek_pass,
		e2ee_wrapped_dek_recovery, e2ee_auth_hash, e2ee_enabled_at, e2ee_key_updated_at FROM users WHERE id = ?`), userID).Scan(
		&mode, &st.KdfSalt, &st.KdfIterations, &st.WrappedDekPass, &st.WrappedDekRecovery, &authHash, &st.EnabledAt, &st.KeyUpdatedAt,
	)
	if err != nil {
		return st, "", err
	}
	if mode == EncryptionModeE2EE {
		st.Mode = EncryptionModeE2EE
	} else {
		st = models.EncryptionStatus{Mode: EncryptionModeServer, ServerAtRest: "AES-256-GCM"}
		authHash = ""
	}
	return st, authHash, nil
}

// EnableE2EE atomically switches the account to Scheme 2 and replaces every row with browser-made ciphertext.
func (s *Store) EnableE2EE(ctx context.Context, userID string, meta models.EncryptionStatus, authHash string, bundle models.PersistedBundle) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if s.encryptionModeTx(ctx, tx, userID) == EncryptionModeE2EE {
		return ErrE2EEAlreadyOn
	}
	now := time.Now().UnixMilli()
	if _, err := tx.ExecContext(ctx, s.Rebind(`UPDATE users SET encryption_mode = 'e2ee', e2ee_kdf_salt = ?, e2ee_kdf_iterations = ?,
		e2ee_wrapped_dek_pass = ?, e2ee_wrapped_dek_recovery = ?, e2ee_auth_hash = ?, e2ee_enabled_at = ?, e2ee_key_updated_at = ?,
		updated_at = ? WHERE id = ? AND id <> 'default'`),
		meta.KdfSalt, meta.KdfIterations, meta.WrappedDekPass, meta.WrappedDekRecovery, authHash, now, now, now, userID); err != nil {
		return err
	}
	if err := s.replaceFullBundleTx(ctx, tx, userID, bundle, now); err != nil {
		return err
	}
	for tbl := range scrubClauses {
		q := fmt.Sprintf(`UPDATE %s SET enc_payload = '' WHERE user_id = ? AND deleted_at > 0`, tbl)
		if _, err := tx.ExecContext(ctx, s.Rebind(q), userID); err != nil {
			return err
		}
	}
	// Remove server-readable sync snapshots once the account becomes zero-knowledge
	if _, err := tx.ExecContext(ctx, s.Rebind(`DELETE FROM t_sync_codes WHERE user_id = ?`), userID); err != nil {
		return err
	}
	return tx.Commit()
}

// UpdateE2EEPasswordWrap re-wraps the unchanged DEK with a new master-password KEK (no data re-encryption needed).
func (s *Store) UpdateE2EEPasswordWrap(ctx context.Context, userID, wrappedDekPass string) error {
	now := time.Now().UnixMilli()
	res, err := s.db.ExecContext(ctx, s.Rebind(`UPDATE users SET e2ee_wrapped_dek_pass = ?, e2ee_key_updated_at = ?, updated_at = ?
		WHERE id = ? AND encryption_mode = 'e2ee'`), wrappedDekPass, now, now, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrE2EENotEnabled
	}
	return nil
}

// DisableE2EE atomically switches back to Scheme 1, re-sealing the decrypted bundle with the server key.
func (s *Store) DisableE2EE(ctx context.Context, userID string, bundle models.PersistedBundle) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if s.encryptionModeTx(ctx, tx, userID) != EncryptionModeE2EE {
		return ErrE2EENotEnabled
	}
	now := time.Now().UnixMilli()
	if _, err := tx.ExecContext(ctx, s.Rebind(`UPDATE users SET encryption_mode = 'server', e2ee_kdf_salt = '', e2ee_kdf_iterations = 0,
		e2ee_wrapped_dek_pass = '', e2ee_wrapped_dek_recovery = '', e2ee_auth_hash = '', e2ee_enabled_at = 0, e2ee_key_updated_at = 0,
		updated_at = ? WHERE id = ?`), now, userID); err != nil {
		return err
	}
	bundle.E2EESettings = ""
	if err := s.replaceFullBundleTx(ctx, tx, userID, bundle, now); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) CountE2EEUsers(ctx context.Context) int {
	var n int
	_ = s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM users WHERE encryption_mode = 'e2ee'`).Scan(&n)
	return n
}
