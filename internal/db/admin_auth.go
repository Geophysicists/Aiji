package db

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/Geophysicists/Aiji/internal/models"
	"github.com/google/uuid"
)

const MaskedSecretPlaceholder = "********"

/* ---------------- SYSTEM CONFIG ---------------- */

func (s *Store) GetSystemConfigRaw(ctx context.Context, envWxAppID, envWxSecret string) (models.SystemConfig, error) {
	cfg := models.SystemConfig{
		SiteTitle:                "Ai 记",
		AllowRegistration:        true,
		AllowPublicWorkspace:     true,
		RequireEmailVerification: true,
		SmtpPort:                 465,
		SmtpSSLMode:              "ssl",
		WxAppID:                  envWxAppID,
		WxSecret:                 envWxSecret,
	}

	rows, err := s.db.QueryContext(ctx, `SELECT cfg_key, cfg_value FROM system_config`)
	if err != nil {
		return cfg, err
	}
	defer rows.Close()

	kv := make(map[string]string)
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err == nil {
			kv[k] = v
		}
	}

	if v, ok := kv["site_title"]; ok && strings.TrimSpace(v) != "" {
		cfg.SiteTitle = strings.TrimSpace(v)
	}
	if v, ok := kv["allow_registration"]; ok {
		cfg.AllowRegistration = v == "true" || v == "1"
	}
	if v, ok := kv["allow_public_workspace"]; ok {
		cfg.AllowPublicWorkspace = v == "true" || v == "1"
	}
	if v, ok := kv["require_email_verification"]; ok {
		cfg.RequireEmailVerification = v == "true" || v == "1"
	}
	if v, ok := kv["smtp_host"]; ok {
		cfg.SmtpHost = strings.TrimSpace(v)
	}
	if v, ok := kv["smtp_port"]; ok {
		if p, err := strconv.Atoi(v); err == nil && p > 0 {
			cfg.SmtpPort = p
		}
	}
	if v, ok := kv["smtp_user"]; ok {
		cfg.SmtpUser = strings.TrimSpace(v)
	}
	if v, ok := kv["smtp_pass"]; ok {
		if dec, err := s.openString(v); err == nil {
			cfg.SmtpPass = dec
		}
	}
	if v, ok := kv["smtp_from"]; ok {
		cfg.SmtpFrom = strings.TrimSpace(v)
	}
	if v, ok := kv["smtp_from_name"]; ok {
		cfg.SmtpFromName = strings.TrimSpace(v)
	}
	if v, ok := kv["smtp_reply_to"]; ok {
		cfg.SmtpReplyTo = strings.TrimSpace(v)
	}
	if v, ok := kv["smtp_ssl_mode"]; ok && v != "" {
		cfg.SmtpSSLMode = v
	}
	if v, ok := kv["wx_appid"]; ok && strings.TrimSpace(v) != "" {
		cfg.WxAppID = strings.TrimSpace(v)
	}
	if v, ok := kv["wx_secret"]; ok && v != "" {
		if dec, err := s.openString(v); err == nil {
			cfg.WxSecret = dec
		}
	}

	cfg.SmtpPassSet = cfg.SmtpPass != ""
	cfg.WxSecretSet = cfg.WxSecret != ""
	return cfg, nil
}

func (s *Store) GetSystemConfigMasked(ctx context.Context, envWxAppID, envWxSecret string) (models.SystemConfig, error) {
	cfg, err := s.GetSystemConfigRaw(ctx, envWxAppID, envWxSecret)
	if err != nil {
		return cfg, err
	}
	if cfg.SmtpPass != "" {
		cfg.SmtpPass = MaskedSecretPlaceholder
	}
	if cfg.WxSecret != "" {
		cfg.WxSecret = MaskedSecretPlaceholder
	}
	return cfg, nil
}

func (s *Store) UpdateSystemConfig(ctx context.Context, next models.SystemConfig, envWxAppID, envWxSecret string) error {
	existing, err := s.GetSystemConfigRaw(ctx, envWxAppID, envWxSecret)
	if err != nil {
		return err
	}

	smtpPass := strings.TrimSpace(next.SmtpPass)
	if smtpPass == MaskedSecretPlaceholder {
		smtpPass = existing.SmtpPass
	}
	wxSecret := strings.TrimSpace(next.WxSecret)
	if wxSecret == MaskedSecretPlaceholder {
		wxSecret = existing.WxSecret
	}
	title := strings.TrimSpace(next.SiteTitle)
	if title == "" {
		title = "Ai 记"
	}
	port := next.SmtpPort
	if port <= 0 || port > 65535 {
		port = 465
	}
	sslMode := strings.ToLower(strings.TrimSpace(next.SmtpSSLMode))
	if sslMode != "ssl" && sslMode != "starttls" && sslMode != "none" {
		sslMode = "ssl"
	}

	pairs := [][2]string{
		{"site_title", title},
		{"allow_registration", strconv.FormatBool(next.AllowRegistration)},
		{"allow_public_workspace", strconv.FormatBool(next.AllowPublicWorkspace)},
		{"require_email_verification", strconv.FormatBool(next.RequireEmailVerification)},
		{"smtp_host", strings.TrimSpace(next.SmtpHost)},
		{"smtp_port", strconv.Itoa(port)},
		{"smtp_user", strings.TrimSpace(next.SmtpUser)},
		{"smtp_pass", s.sealString(smtpPass)},
		{"smtp_from", strings.TrimSpace(next.SmtpFrom)},
		{"smtp_from_name", strings.TrimSpace(next.SmtpFromName)},
		{"smtp_reply_to", strings.TrimSpace(next.SmtpReplyTo)},
		{"smtp_ssl_mode", sslMode},
		{"wx_appid", strings.TrimSpace(next.WxAppID)},
		{"wx_secret", s.sealString(wxSecret)},
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	now := time.Now().UnixMilli()
	for _, p := range pairs {
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO system_config (cfg_key, cfg_value, updated_at) VALUES (?, ?, ?)
				ON CONFLICT (cfg_key) DO UPDATE SET cfg_value = EXCLUDED.cfg_value, updated_at = EXCLUDED.updated_at`),
			p[0], p[1], now,
		)
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

/* ---------------- EMAIL OTP CODES ---------------- */

func hashOTPCode(email, purpose, code string) string {
	h := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(email)) + "|" + purpose + "|" + strings.TrimSpace(code)))
	return hex.EncodeToString(h[:])
}

func generateSixDigitCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

func (s *Store) CreateEmailVerificationCode(ctx context.Context, email, purpose string) (string, error) {
	emailNorm := strings.ToLower(strings.TrimSpace(email))
	now := time.Now().UnixMilli()

	// Check 60s send cooldown
	var lastCreated int64
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT COALESCE(MAX(created_at), 0) FROM email_verification_codes WHERE email = ? AND purpose = ?`),
		emailNorm, purpose,
	).Scan(&lastCreated)
	if err == nil && lastCreated > 0 && now-lastCreated < 60_000 {
		waitSec := (60_000 - (now - lastCreated) + 999) / 1000
		return "", fmt.Errorf("发送过于频繁，请在 %d 秒后重试", waitSec)
	}

	code, err := generateSixDigitCode()
	if err != nil {
		return "", err
	}
	id := uuid.NewString()
	expiresAt := now + 10*60*1000 // 10 minutes
	_, err = s.db.ExecContext(
		ctx,
		s.Rebind(`INSERT INTO email_verification_codes (id, email, purpose, code_hash, attempts, expires_at, used_at, created_at)
			VALUES (?, ?, ?, ?, 0, ?, 0, ?)`),
		id, emailNorm, purpose, hashOTPCode(emailNorm, purpose, code), expiresAt, now,
	)
	if err != nil {
		return "", err
	}
	// Periodically purge expired codes older than 24h
	_, _ = s.db.ExecContext(ctx, s.Rebind(`DELETE FROM email_verification_codes WHERE created_at < ?`), now-24*3600*1000)
	return code, nil
}

func (s *Store) VerifyAndConsumeEmailCode(ctx context.Context, email, purpose, code string) error {
	emailNorm := strings.ToLower(strings.TrimSpace(email))
	codeClean := strings.TrimSpace(code)
	if len(codeClean) != 6 {
		return errors.New("请输入 6 位数字邮箱验证码")
	}
	now := time.Now().UnixMilli()

	var rowID, storedHash string
	var attempts, expiresAt int64
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id, code_hash, attempts, expires_at FROM email_verification_codes
			WHERE email = ? AND purpose = ? AND used_at = 0
			ORDER BY created_at DESC LIMIT 1`),
		emailNorm, purpose,
	).Scan(&rowID, &storedHash, &attempts, &expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return errors.New("请先点击获取邮箱验证码")
	}
	if err != nil {
		return err
	}
	if now > expiresAt {
		return errors.New("验证码已过期（有效期 10 分钟），请重新获取")
	}
	if attempts >= 5 {
		return errors.New("验证码错误次数过多已失效，请重新获取")
	}
	expectedHash := hashOTPCode(emailNorm, purpose, codeClean)
	if storedHash != expectedHash {
		_, _ = s.db.ExecContext(ctx, s.Rebind(`UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = ?`), rowID)
		return errors.New("邮箱验证码不正确")
	}
	_, err = s.db.ExecContext(ctx, s.Rebind(`UPDATE email_verification_codes SET used_at = ? WHERE id = ?`), now, rowID)
	return err
}

/* ---------------- EMAIL LOOKUP & PASSWORD RECOVERY ---------------- */

func (s *Store) IsEmailTaken(ctx context.Context, email, excludeUserID string) (bool, error) {
	emailNorm := strings.ToLower(strings.TrimSpace(email))
	if emailNorm == "" {
		return false, nil
	}
	var id string
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id FROM users WHERE LOWER(email) = ? AND id <> 'default' AND id <> ? LIMIT 1`),
		emailNorm, excludeUserID,
	).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return id != "", nil
}

func (s *Store) GetUserByEmail(ctx context.Context, email string) (*models.UserAccount, error) {
	emailNorm := strings.ToLower(strings.TrimSpace(email))
	var u models.UserAccount
	var emailVerInt int
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id, username, nickname, email, email_verified, role, status, wx_openid, created_at
			FROM users WHERE id <> 'default' AND LOWER(email) = ? LIMIT 1`),
		emailNorm,
	).Scan(&u.ID, &u.Username, &u.Nickname, &u.Email, &emailVerInt, &u.Role, &u.Status, &u.WxOpenID, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	u.EmailVerified = intToBool(emailVerInt)
	return &u, nil
}

func (s *Store) UpdateUserPassword(ctx context.Context, userID, passwordHash string) error {
	now := time.Now().UnixMilli()
	_, err := s.db.ExecContext(
		ctx,
		s.Rebind(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND id <> 'default'`),
		passwordHash, now, userID,
	)
	return err
}

func (s *Store) BindUserEmail(ctx context.Context, userID, email string, verified bool) error {
	emailNorm := strings.ToLower(strings.TrimSpace(email))
	taken, err := s.IsEmailTaken(ctx, emailNorm, userID)
	if err != nil {
		return err
	}
	if taken {
		return errors.New("该邮箱已被其他账号绑定")
	}
	now := time.Now().UnixMilli()
	_, err = s.db.ExecContext(
		ctx,
		s.Rebind(`UPDATE users SET email = ?, email_verified = ?, updated_at = ? WHERE id = ? AND id <> 'default'`),
		emailNorm, boolToInt(verified), now, userID,
	)
	return err
}

/* ---------------- SUPER ADMIN BOOTSTRAP & MANAGEMENT ---------------- */

func (s *Store) CountSuperAdmins(ctx context.Context) (int, error) {
	var cnt int
	err := s.db.QueryRowContext(
		ctx,
		`SELECT COUNT(*) FROM users WHERE id <> 'default' AND role = 'super_admin' AND status = 'active'`,
	).Scan(&cnt)
	return cnt, err
}

const (
	TrialAccountUsername    = "demo"
	TrialAccountDefaultPass = "demo123456"
)

// BootstrapSuperAdmin creates the initial super_admin user, or upgrades an existing username to super_admin.
func (s *Store) BootstrapSuperAdmin(ctx context.Context, username, passwordHash, nickname, email string) (*models.UserAccount, error) {
	uname := strings.TrimSpace(username)
	if len(uname) < 2 || len(uname) > 32 || uname == "default" || strings.EqualFold(uname, TrialAccountUsername) {
		return nil, errors.New("管理员用户名需为 2~32 个字符（且不可为 default 或公开试用账号 demo）")
	}
	emailNorm := strings.ToLower(strings.TrimSpace(email))
	if nickname == "" {
		nickname = "超级管理员"
	}
	now := time.Now().UnixMilli()

	var existingID string
	err := s.db.QueryRowContext(ctx, s.Rebind(`SELECT id FROM users WHERE username = ?`), uname).Scan(&existingID)
	if err == nil && existingID != "" {
		emailVer := 0
		if emailNorm != "" {
			emailVer = 1
		}
		_, uErr := s.db.ExecContext(
			ctx,
			s.Rebind(`UPDATE users SET password_hash = ?, nickname = ?, email = CASE WHEN ? <> '' THEN ? ELSE email END,
				email_verified = CASE WHEN ? <> '' THEN ? ELSE email_verified END,
				role = 'super_admin', status = 'active', updated_at = ? WHERE id = ?`),
			passwordHash, nickname, emailNorm, emailNorm, emailNorm, emailVer, now, existingID,
		)
		if uErr != nil {
			return nil, uErr
		}
		return s.GetUserByID(ctx, existingID)
	}

	return s.CreateUser(ctx, uname, passwordHash, nickname, emailNorm, emailNorm != "", "super_admin")
}

func (s *Store) ListAdminUsers(ctx context.Context) ([]models.AdminUserSummary, error) {
	rows, err := s.db.QueryContext(
		ctx,
		`SELECT u.id, u.username, u.nickname, u.email, u.email_verified, u.role, u.status, u.wx_openid, u.created_at, u.updated_at,
			(SELECT COUNT(*) FROM t_goods g WHERE g.user_id = u.id AND g.deleted_at = 0) AS goods_cnt,
			(SELECT COUNT(*) FROM t_wealth_account w WHERE w.user_id = u.id AND w.deleted_at = 0) AS wealth_cnt,
			(SELECT COUNT(*) FROM t_subscription sub WHERE sub.user_id = u.id AND sub.deleted_at = 0) AS subs_cnt,
			(SELECT COUNT(*) FROM t_value_record v WHERE v.user_id = u.id AND v.deleted_at = 0) AS ledger_cnt
		FROM users u
		WHERE u.id <> 'default'
		ORDER BY CASE WHEN u.role = 'super_admin' THEN 0 ELSE 1 END, u.created_at DESC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.AdminUserSummary
	for rows.Next() {
		var item models.AdminUserSummary
		var emailVer int
		if err := rows.Scan(
			&item.ID, &item.Username, &item.Nickname, &item.Email, &emailVer,
			&item.Role, &item.Status, &item.WxOpenID, &item.CreatedAt, &item.UpdatedAt,
			&item.GoodsCount, &item.WealthCount, &item.SubsCount, &item.LedgerCount,
		); err != nil {
			return nil, err
		}
		item.EmailVerified = intToBool(emailVer)
		if item.Role == "" {
			item.Role = "user"
		}
		if item.Status == "" {
			item.Status = "active"
		}
		list = append(list, item)
	}
	if list == nil {
		list = []models.AdminUserSummary{}
	}
	return list, nil
}

type AdminUserUpdatePatch struct {
	Nickname      *string
	Email         *string
	EmailVerified *bool
	Role          *string
	Status        *string
	PasswordHash  *string
}

func (s *Store) UpdateAdminUser(ctx context.Context, actorAdminID, targetUserID string, patch AdminUserUpdatePatch) (*models.UserAccount, error) {
	if targetUserID == "default" {
		return nil, errors.New("不可直接修改默认公共体验空间伪账号")
	}
	target, err := s.GetUserByID(ctx, targetUserID)
	if err != nil {
		return nil, errors.New("目标用户不存在")
	}

	nextNick := target.Nickname
	if patch.Nickname != nil && strings.TrimSpace(*patch.Nickname) != "" {
		nextNick = strings.TrimSpace(*patch.Nickname)
	}

	nextEmail := target.Email
	if patch.Email != nil {
		nextEmail = strings.ToLower(strings.TrimSpace(*patch.Email))
		if nextEmail != "" {
			taken, err := s.IsEmailTaken(ctx, nextEmail, targetUserID)
			if err != nil {
				return nil, err
			}
			if taken {
				return nil, errors.New("该邮箱已被其他用户绑定")
			}
		}
	}

	nextEmailVer := target.EmailVerified
	if patch.EmailVerified != nil {
		nextEmailVer = *patch.EmailVerified
	}
	if nextEmail == "" {
		nextEmailVer = false
	}

	nextRole := target.Role
	if patch.Role != nil {
		if *patch.Role != "user" && *patch.Role != "super_admin" {
			return nil, errors.New("无效的角色类型")
		}
		nextRole = *patch.Role
	}

	nextStatus := target.Status
	if patch.Status != nil {
		if *patch.Status != "active" && *patch.Status != "disabled" {
			return nil, errors.New("无效的账号状态")
		}
		nextStatus = *patch.Status
	}

	if strings.EqualFold(target.Username, TrialAccountUsername) && nextRole == "super_admin" {
		return nil, errors.New("公开试用账号 demo 仅限普通用户权限，不可升级为超级管理员")
	}

	// Protect current super admin from self-lockout and protect last super admin
	if targetUserID == actorAdminID && (nextRole != "super_admin" || nextStatus != "active") {
		return nil, errors.New("不能降权或禁用当前正在登录的超级管理员自身")
	}
	if target.Role == "super_admin" && (nextRole != "super_admin" || nextStatus != "active") {
		cnt, _ := s.CountSuperAdmins(ctx)
		if cnt <= 1 {
			return nil, errors.New("系统至少需要保留一名启用状态的超级管理员")
		}
	}

	now := time.Now().UnixMilli()
	if patch.PasswordHash != nil && *patch.PasswordHash != "" {
		_, err = s.db.ExecContext(
			ctx,
			s.Rebind(`UPDATE users SET nickname = ?, email = ?, email_verified = ?, role = ?, status = ?, password_hash = ?, updated_at = ? WHERE id = ?`),
			nextNick, nextEmail, boolToInt(nextEmailVer), nextRole, nextStatus, *patch.PasswordHash, now, targetUserID,
		)
	} else {
		_, err = s.db.ExecContext(
			ctx,
			s.Rebind(`UPDATE users SET nickname = ?, email = ?, email_verified = ?, role = ?, status = ?, updated_at = ? WHERE id = ?`),
			nextNick, nextEmail, boolToInt(nextEmailVer), nextRole, nextStatus, now, targetUserID,
		)
	}
	if err != nil {
		return nil, err
	}
	return s.GetUserByID(ctx, targetUserID)
}

func (s *Store) DeleteAdminUser(ctx context.Context, actorAdminID, targetUserID string) error {
	if targetUserID == "default" {
		return errors.New("默认公共空间不可删除，可在设置中关闭未登录访问")
	}
	if targetUserID == actorAdminID {
		return errors.New("不能删除当前正在登录的超级管理员自身")
	}
	target, err := s.GetUserByID(ctx, targetUserID)
	if err != nil {
		return errors.New("目标用户不存在")
	}
	if target.Role == "super_admin" {
		cnt, _ := s.CountSuperAdmins(ctx)
		if cnt <= 1 {
			return errors.New("系统至少需要保留一名超级管理员")
		}
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	userTables := []string{
		"user_settings",
		"t_goods",
		"t_goods_usage",
		"t_category",
		"t_subscription",
		"t_subscription_category",
		"t_subscription_payment",
		"t_subscription_price_history",
		"t_reminder_rule",
		"t_value_record",
		"t_wealth_account",
		"t_wealth_repayment",
		"t_mood_logs",
		"t_time_slices",
		"t_seed_items",
		"t_sync_codes",
	}
	for _, tbl := range userTables {
		q := fmt.Sprintf("DELETE FROM %s WHERE user_id = ?", tbl)
		if _, err := tx.ExecContext(ctx, s.Rebind(q), targetUserID); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, s.Rebind(`DELETE FROM users WHERE id = ?`), targetUserID); err != nil {
		return err
	}
	return tx.Commit()
}

type TableStatItem struct {
	Table string `json:"table"`
	Label string `json:"label"`
	Rows  int64  `json:"rows"`
}

func (s *Store) GetAdminTableStats(ctx context.Context) ([]TableStatItem, error) {
	specs := []struct {
		tbl     string
		label   string
		softDel bool
	}{
		{"users", "注册用户账号", false},
		{"t_goods", "物品资产记录", true},
		{"t_goods_usage", "物品打卡流水", true},
		{"t_category", "物品分类", true},
		{"t_wealth_account", "财富与信贷账户", true},
		{"t_wealth_repayment", "还款同步流水", true},
		{"t_subscription", "周期订阅与买断", true},
		{"t_subscription_category", "订阅分类", true},
		{"t_subscription_payment", "订阅账单核对", true},
		{"t_subscription_price_history", "订阅调价历史", true},
		{"t_value_record", "价值账本收支", true},
		{"t_seed_items", "种草与冷静池", true},
		{"t_time_slices", "时间切片记录", true},
		{"t_mood_logs", "情绪树洞记录", true},
		{"t_reminder_rule", "到期提醒规则", true},
		{"t_sync_codes", "跨端备份同步码", false},
		{"email_verification_codes", "邮箱验证码记录", false},
	}

	out := make([]TableStatItem, 0, len(specs))
	for _, sp := range specs {
		var q string
		if sp.tbl == "users" {
			q = "SELECT COUNT(*) FROM users WHERE id <> 'default'"
		} else if sp.softDel {
			q = fmt.Sprintf("SELECT COUNT(*) FROM %s WHERE deleted_at = 0", sp.tbl)
		} else {
			q = fmt.Sprintf("SELECT COUNT(*) FROM %s", sp.tbl)
		}
		var cnt int64
		_ = s.db.QueryRowContext(ctx, q).Scan(&cnt)
		out = append(out, TableStatItem{
			Table: sp.tbl,
			Label: sp.label,
			Rows:  cnt,
		})
	}
	return out, nil
}

func (s *Store) GetReferencedUploadFilenames(ctx context.Context) (map[string]bool, error) {
	refs := make(map[string]bool)
	queries := []string{
		`SELECT icon_name FROM t_goods WHERE deleted_at = 0`,
		`SELECT icon_name FROM t_subscription WHERE deleted_at = 0`,
		`SELECT icon_name FROM t_wealth_account WHERE deleted_at = 0`,
		`SELECT image_path FROM t_value_record WHERE deleted_at = 0 AND image_path <> ''`,
		`SELECT image_path FROM t_seed_items WHERE deleted_at = 0 AND image_path <> ''`,
	}
	for _, q := range queries {
		rows, err := s.db.QueryContext(ctx, q)
		if err != nil {
			continue
		}
		for rows.Next() {
			var p string
			if err := rows.Scan(&p); err == nil && p != "" {
				if strings.Contains(p, "/uploads/") {
					base := filepath.Base(p)
					if base != "" && base != "." && base != "/" {
						refs[base] = true
					}
				}
			}
		}
		_ = rows.Close()
	}
	return refs, nil
}

/* ---------------- NON-ADMIN TRIAL ACCOUNT (@demo) ---------------- */

func (s *Store) EnsureTrialUser(ctx context.Context, passwordHash string) error {
	var provisioned string
	_ = s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT cfg_value FROM system_config WHERE cfg_key = ?`),
		"trial_user_provisioned",
	).Scan(&provisioned)
	if provisioned == "true" {
		return nil
	}

	var existingID string
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id FROM users WHERE LOWER(username) = ? LIMIT 1`),
		TrialAccountUsername,
	).Scan(&existingID)
	if errors.Is(err, sql.ErrNoRows) || existingID == "" {
		now := time.Now().UnixMilli()
		newID := uuid.NewString()
		_, iErr := s.db.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO users (id, username, password_hash, nickname, email, email_verified, role, status, wx_openid, created_at, updated_at)
				VALUES (?, ?, ?, ?, '', 0, 'user', 'active', '', ?, ?)`),
			newID, TrialAccountUsername, passwordHash, "体验试用账号", now, now,
		)
		if iErr != nil {
			return iErr
		}
		starter := BuildStarterSeedBundle()
		if starter.Settings != nil {
			starter.Settings["userNickname"] = "体验试用账号"
		}
		if rErr := s.ReplaceFullBundle(ctx, newID, starter); rErr != nil {
			return rErr
		}
	}

	now := time.Now().UnixMilli()
	_, _ = s.db.ExecContext(
		ctx,
		s.Rebind(`INSERT INTO system_config (cfg_key, cfg_value, updated_at) VALUES (?, 'true', ?)
			ON CONFLICT(cfg_key) DO UPDATE SET cfg_value = 'true', updated_at = EXCLUDED.updated_at`),
		"trial_user_provisioned", now,
	)
	return nil
}

func (s *Store) IsTrialAccountAvailable(ctx context.Context) bool {
	var id string
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id FROM users WHERE LOWER(username) = ? AND role = 'user' AND status = 'active' LIMIT 1`),
		TrialAccountUsername,
	).Scan(&id)
	return err == nil && id != ""
}

func (s *Store) ResetTrialWorkspace(ctx context.Context) error {
	var trialID string
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id FROM users WHERE LOWER(username) = ? AND role = 'user' LIMIT 1`),
		TrialAccountUsername,
	).Scan(&trialID)
	if err != nil || trialID == "" {
		return errors.New("试用账号 (@demo) 不存在或已被删除")
	}
	starter := BuildStarterSeedBundle()
	if starter.Settings != nil {
		starter.Settings["userNickname"] = "体验试用账号"
	}
	return s.ReplaceFullBundle(ctx, trialID, starter)
}
