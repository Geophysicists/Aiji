package db

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/Geophysicists/Aiji/internal/models"
	"github.com/Geophysicists/Aiji/internal/seal"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	_ "modernc.org/sqlite"
)

type Store struct {
	db     *sql.DB
	driver string // "sqlite" or "postgres"
	cipher *seal.Cipher
}

func OpenStore(driver, dsn string) (*Store, error) {
	driver = strings.ToLower(strings.TrimSpace(driver))
	if driver == "" {
		driver = "sqlite"
	}

	var sqlDB *sql.DB
	var err error

	switch driver {
	case "sqlite", "sqlite3":
		driver = "sqlite"
		if dsn == "" {
			dsn = "./data/aiji.db"
		}
		if dsn != ":memory:" && !strings.HasPrefix(dsn, "file:") {
			_ = os.MkdirAll(filepath.Dir(dsn), 0o755)
		}
		sqlDB, err = sql.Open("sqlite", dsn)
		if err != nil {
			return nil, err
		}
		// SQLite optimal WAL & concurrency pragmas
		sqlDB.SetMaxOpenConns(1)
		pragmas := []string{
			"PRAGMA journal_mode = WAL;",
			"PRAGMA synchronous = NORMAL;",
			"PRAGMA busy_timeout = 5000;",
			"PRAGMA foreign_keys = ON;",
		}
		for _, p := range pragmas {
			if _, err := sqlDB.Exec(p); err != nil {
				_ = sqlDB.Close()
				return nil, fmt.Errorf("sqlite pragma failed (%s): %w", p, err)
			}
		}

	case "postgres", "postgresql", "pgx":
		driver = "postgres"
		if dsn == "" {
			return nil, errors.New("DATABASE_URL is required when DB_DRIVER=postgres")
		}
		sqlDB, err = sql.Open("pgx", dsn)
		if err != nil {
			return nil, err
		}
		sqlDB.SetMaxOpenConns(20)
		sqlDB.SetMaxIdleConns(5)
		sqlDB.SetConnMaxLifetime(30 * time.Minute)

	default:
		return nil, fmt.Errorf("unsupported DB_DRIVER: %s (expected sqlite or postgres)", driver)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := sqlDB.PingContext(ctx); err != nil {
		_ = sqlDB.Close()
		return nil, fmt.Errorf("database ping (%s) failed: %w", driver, err)
	}

	s := &Store{db: sqlDB, driver: driver}
	if err := s.migrate(ctx); err != nil {
		_ = sqlDB.Close()
		return nil, fmt.Errorf("database migration failed: %w", err)
	}
	return s, nil
}

func (s *Store) Driver() string { return s.driver }
func (s *Store) Close() error   { return s.db.Close() }

// Rebind converts '?' placeholders into '$1, $2, ...' when running against PostgreSQL.
func (s *Store) Rebind(q string) string {
	if s.driver != "postgres" {
		return q
	}
	var b strings.Builder
	b.Grow(len(q) + 32)
	idx := 1
	for i := 0; i < len(q); i++ {
		if q[i] == '?' {
			b.WriteByte('$')
			b.WriteString(strconv.Itoa(idx))
			idx++
		} else {
			b.WriteByte(q[i])
		}
	}
	return b.String()
}

func (s *Store) migrate(ctx context.Context) error {
	ddls := []string{
		`CREATE TABLE IF NOT EXISTS users (
			id TEXT PRIMARY KEY,
			username TEXT NOT NULL UNIQUE,
			password_hash TEXT NOT NULL,
			nickname TEXT NOT NULL DEFAULT '',
			wx_openid TEXT NOT NULL DEFAULT '',
			created_at BIGINT NOT NULL,
			updated_at BIGINT NOT NULL
		);`,
		`CREATE TABLE IF NOT EXISTS user_settings (
			user_id TEXT PRIMARY KEY,
			settings_json TEXT NOT NULL DEFAULT '{}',
			exchange_rates_json TEXT NOT NULL DEFAULT '{}',
			wall_layouts_json TEXT NOT NULL DEFAULT '{}',
			updated_at BIGINT NOT NULL,
			version BIGINT NOT NULL DEFAULT 1
		);`,
		`CREATE TABLE IF NOT EXISTS t_goods (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			name TEXT NOT NULL,
			price DOUBLE PRECISION NOT NULL DEFAULT 0,
			currency TEXT NOT NULL DEFAULT 'CNY',
			exchange_rate_to_cny DOUBLE PRECISION NOT NULL DEFAULT 1,
			purchase_date TEXT NOT NULL,
			daily_avg_price DOUBLE PRECISION,
			payback_target_daily DOUBLE PRECISION,
			expected_retirement_date TEXT,
			retirement_date TEXT,
			resale_price DOUBLE PRECISION,
			warranty_date TEXT,
			icon_name TEXT NOT NULL DEFAULT 'default.png',
			category_id BIGINT NOT NULL DEFAULT 0,
			tags_json TEXT NOT NULL DEFAULT '[]',
			surcharges_json TEXT NOT NULL DEFAULT '[]',
			incomes_json TEXT NOT NULL DEFAULT '[]',
			use_count BIGINT,
			use_total BIGINT,
			favorite INTEGER NOT NULL DEFAULT 0,
			remarks TEXT NOT NULL DEFAULT '',
			sort_order BIGINT NOT NULL DEFAULT 0,
			delete_date TEXT,
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_goods_sync ON t_goods(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_goods_usage (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			goods_id BIGINT NOT NULL,
			delta BIGINT NOT NULL,
			occurred_at BIGINT NOT NULL,
			created_at BIGINT NOT NULL,
			undone_at BIGINT,
			archived INTEGER NOT NULL DEFAULT 0,
			note TEXT NOT NULL DEFAULT '',
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_goods_usage_sync ON t_goods_usage(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_category (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			title TEXT NOT NULL,
			sort_order BIGINT NOT NULL DEFAULT 0,
			status BIGINT NOT NULL DEFAULT 1,
			icon_name TEXT NOT NULL DEFAULT '',
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_category_sync ON t_category(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_subscription (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			name TEXT NOT NULL,
			icon_name TEXT NOT NULL DEFAULT '',
			billing_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
			currency TEXT NOT NULL DEFAULT 'CNY',
			cycle_unit TEXT NOT NULL DEFAULT 'month',
			cycle_count BIGINT NOT NULL DEFAULT 1,
			start_date TEXT NOT NULL,
			trial_end_date TEXT,
			next_billing_date TEXT,
			auto_renew INTEGER NOT NULL DEFAULT 1,
			status TEXT NOT NULL DEFAULT 'active',
			initial_total DOUBLE PRECISION NOT NULL DEFAULT 0,
			initial_total_locked INTEGER NOT NULL DEFAULT 0,
			initial_total_date TEXT,
			category TEXT NOT NULL DEFAULT '',
			remarks TEXT NOT NULL DEFAULT '',
			created_at BIGINT NOT NULL,
			updated_at BIGINT NOT NULL,
			delete_date TEXT,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_subscription_sync ON t_subscription(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_subscription_category (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			title TEXT NOT NULL,
			sort_order BIGINT NOT NULL DEFAULT 0,
			status BIGINT NOT NULL DEFAULT 1,
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_sub_cat_sync ON t_subscription_category(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_subscription_payment (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			subscription_id BIGINT NOT NULL,
			billing_date TEXT NOT NULL,
			amount DOUBLE PRECISION NOT NULL DEFAULT 0,
			currency TEXT NOT NULL DEFAULT 'CNY',
			type TEXT NOT NULL DEFAULT 'charge',
			payment_status TEXT NOT NULL DEFAULT 'paid',
			source TEXT NOT NULL DEFAULT 'automatic',
			occurrence_key TEXT NOT NULL DEFAULT '',
			remarks TEXT NOT NULL DEFAULT '',
			created_at BIGINT NOT NULL,
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_sub_pay_sync ON t_subscription_payment(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_subscription_price_history (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			subscription_id BIGINT NOT NULL,
			amount DOUBLE PRECISION NOT NULL,
			currency TEXT NOT NULL,
			effective_date TEXT NOT NULL,
			remarks TEXT NOT NULL DEFAULT '',
			created_at BIGINT NOT NULL,
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_sub_hist_sync ON t_subscription_price_history(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_reminder_rule (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			source_type TEXT NOT NULL,
			source_id BIGINT NOT NULL,
			event_type TEXT NOT NULL,
			enabled INTEGER NOT NULL DEFAULT 1,
			days_before BIGINT NOT NULL DEFAULT 3,
			reminder_time TEXT NOT NULL DEFAULT '09:00',
			last_scheduled_at BIGINT,
			created_at BIGINT NOT NULL,
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_reminder_sync ON t_reminder_rule(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_value_record (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			bill_type TEXT NOT NULL DEFAULT '支出',
			amount DOUBLE PRECISION NOT NULL,
			type TEXT NOT NULL,
			category TEXT NOT NULL DEFAULT '',
			tags_json TEXT NOT NULL DEFAULT '[]',
			note TEXT NOT NULL DEFAULT '',
			image_path TEXT NOT NULL DEFAULT '',
			is_auto_sync INTEGER NOT NULL DEFAULT 0,
			sync_source_type TEXT NOT NULL DEFAULT '',
			sync_account_id BIGINT,
			sync_repayment_id BIGINT,
			created_at BIGINT NOT NULL,
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_value_sync ON t_value_record(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_wealth_account (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			kind TEXT NOT NULL DEFAULT 'investment',
			subtype TEXT NOT NULL DEFAULT '',
			name TEXT NOT NULL,
			institution TEXT NOT NULL DEFAULT '',
			code TEXT NOT NULL DEFAULT '',
			icon_name TEXT NOT NULL DEFAULT 'basic_15.png',
			currency TEXT NOT NULL DEFAULT 'CNY',
			exchange_rate_to_cny DOUBLE PRECISION NOT NULL DEFAULT 1,
			principal DOUBLE PRECISION NOT NULL DEFAULT 0,
			current_value DOUBLE PRECISION NOT NULL DEFAULT 0,
			annual_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
			maturity_date TEXT,
			credit_limit DOUBLE PRECISION NOT NULL DEFAULT 0,
			used_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
			statement_day BIGINT,
			total_principal DOUBLE PRECISION NOT NULL DEFAULT 0,
			remaining_principal DOUBLE PRECISION NOT NULL DEFAULT 0,
			repayment_method TEXT NOT NULL DEFAULT 'equal_payment',
			total_periods BIGINT NOT NULL DEFAULT 0,
			paid_periods BIGINT NOT NULL DEFAULT 0,
			monthly_payment DOUBLE PRECISION NOT NULL DEFAULT 0,
			start_date TEXT NOT NULL DEFAULT '',
			due_day BIGINT,
			status TEXT NOT NULL DEFAULT 'active',
			sort_order BIGINT NOT NULL DEFAULT 0,
			remarks TEXT NOT NULL DEFAULT '',
			created_at BIGINT NOT NULL,
			updated_at BIGINT NOT NULL,
			delete_date TEXT,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_wealth_account_sync ON t_wealth_account(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_wealth_repayment (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			account_id BIGINT NOT NULL,
			account_kind TEXT NOT NULL DEFAULT 'loan',
			account_name TEXT NOT NULL DEFAULT '',
			amount DOUBLE PRECISION NOT NULL DEFAULT 0,
			principal_part DOUBLE PRECISION NOT NULL DEFAULT 0,
			interest_part DOUBLE PRECISION NOT NULL DEFAULT 0,
			currency TEXT NOT NULL DEFAULT 'CNY',
			exchange_rate_to_cny DOUBLE PRECISION NOT NULL DEFAULT 1,
			occurred_date TEXT NOT NULL,
			is_prepayment INTEGER NOT NULL DEFAULT 0,
			linked_value_record_id BIGINT NOT NULL DEFAULT 0,
			note TEXT NOT NULL DEFAULT '',
			created_at BIGINT NOT NULL,
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_wealth_repayment_sync ON t_wealth_repayment(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_mood_logs (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			emoji TEXT NOT NULL DEFAULT '',
			content TEXT NOT NULL DEFAULT '',
			created_at BIGINT NOT NULL,
			type TEXT NOT NULL DEFAULT 'keep',
			is_shredded INTEGER NOT NULL DEFAULT 0,
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_mood_sync ON t_mood_logs(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_time_slices (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			duration_minutes BIGINT NOT NULL,
			created_at BIGINT NOT NULL,
			category_type TEXT NOT NULL,
			tags_json TEXT NOT NULL DEFAULT '[]',
			note TEXT NOT NULL DEFAULT '',
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_time_sync ON t_time_slices(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_seed_items (
			user_id TEXT NOT NULL,
			id BIGINT NOT NULL,
			sync_id TEXT NOT NULL,
			title TEXT NOT NULL,
			price DOUBLE PRECISION NOT NULL DEFAULT 0,
			image_path TEXT NOT NULL DEFAULT '',
			item_url TEXT NOT NULL DEFAULT '',
			channel TEXT NOT NULL DEFAULT '',
			reason_tags_json TEXT NOT NULL DEFAULT '[]',
			created_at BIGINT NOT NULL,
			status TEXT NOT NULL DEFAULT 'active',
			cooling_at BIGINT,
			duration_hours DOUBLE PRECISION,
			trigger_reason TEXT NOT NULL DEFAULT '',
			finalized_at BIGINT,
			synced_goods_id BIGINT,
			note TEXT NOT NULL DEFAULT '',
			updated_at BIGINT NOT NULL,
			deleted_at BIGINT NOT NULL DEFAULT 0,
			version BIGINT NOT NULL DEFAULT 1,
			PRIMARY KEY (user_id, id)
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_seed_sync ON t_seed_items(user_id, updated_at);`,

		`CREATE TABLE IF NOT EXISTS t_sync_codes (
			sync_code TEXT PRIMARY KEY,
			user_id TEXT NOT NULL,
			name TEXT NOT NULL DEFAULT '',
			bundle_json TEXT NOT NULL,
			item_count BIGINT NOT NULL DEFAULT 0,
			size_bytes BIGINT NOT NULL DEFAULT 0,
			created_at BIGINT NOT NULL
		);`,
		`CREATE INDEX IF NOT EXISTS idx_t_sync_codes_user ON t_sync_codes(user_id, created_at);`,

		`CREATE TABLE IF NOT EXISTS system_config (
			cfg_key TEXT PRIMARY KEY,
			cfg_value TEXT NOT NULL,
			updated_at BIGINT NOT NULL
		);`,

		`CREATE TABLE IF NOT EXISTS email_verification_codes (
			id TEXT PRIMARY KEY,
			email TEXT NOT NULL,
			purpose TEXT NOT NULL,
			code_hash TEXT NOT NULL,
			attempts BIGINT NOT NULL DEFAULT 0,
			expires_at BIGINT NOT NULL,
			used_at BIGINT NOT NULL DEFAULT 0,
			created_at BIGINT NOT NULL
		);`,
		`CREATE INDEX IF NOT EXISTS idx_email_codes_lookup ON email_verification_codes(email, purpose, created_at);`,
	}

	for _, ddl := range ddls {
		if _, err := s.db.ExecContext(ctx, ddl); err != nil {
			return fmt.Errorf("exec ddl failed: %w\nSQL: %s", err, ddl)
		}
	}

	// Idempotent schema upgrades for existing databases (SQLite & PostgreSQL)
	alterCols := [][2]string{
		{"is_auto_sync", "INTEGER NOT NULL DEFAULT 0"},
		{"sync_source_type", "TEXT NOT NULL DEFAULT ''"},
		{"sync_account_id", "BIGINT"},
		{"sync_repayment_id", "BIGINT"},
	}
	for _, col := range alterCols {
		if err := s.addColumnIfNotExists(ctx, "t_value_record", col[0], col[1]); err != nil {
			return err
		}
	}

	userAlterCols := [][2]string{
		{"email", "TEXT NOT NULL DEFAULT ''"},
		{"email_verified", "INTEGER NOT NULL DEFAULT 0"},
		{"role", "TEXT NOT NULL DEFAULT 'user'"},
		{"status", "TEXT NOT NULL DEFAULT 'active'"},
	}
	for _, col := range userAlterCols {
		if err := s.addColumnIfNotExists(ctx, "users", col[0], col[1]); err != nil {
			return err
		}
	}
	_, _ = s.db.ExecContext(ctx, `CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);`)

	// v2.4.0 dual-mode encryption: sealed payload column on every business table + E2EE envelope metadata on users
	for tbl := range scrubClauses {
		if err := s.addColumnIfNotExists(ctx, tbl, "enc_payload", "TEXT NOT NULL DEFAULT ''"); err != nil {
			return err
		}
	}
	e2eeCols := [][2]string{
		{"encryption_mode", "TEXT NOT NULL DEFAULT 'server'"},
		{"e2ee_kdf_salt", "TEXT NOT NULL DEFAULT ''"},
		{"e2ee_kdf_iterations", "BIGINT NOT NULL DEFAULT 0"},
		{"e2ee_wrapped_dek_pass", "TEXT NOT NULL DEFAULT ''"},
		{"e2ee_wrapped_dek_recovery", "TEXT NOT NULL DEFAULT ''"},
		{"e2ee_auth_hash", "TEXT NOT NULL DEFAULT ''"},
		{"e2ee_enabled_at", "BIGINT NOT NULL DEFAULT 0"},
		{"e2ee_key_updated_at", "BIGINT NOT NULL DEFAULT 0"},
	}
	for _, col := range e2eeCols {
		if err := s.addColumnIfNotExists(ctx, "users", col[0], col[1]); err != nil {
			return err
		}
	}

	return nil
}

func (s *Store) addColumnIfNotExists(ctx context.Context, table, colName, colDef string) error {
	if s.driver == "postgres" {
		q := fmt.Sprintf("ALTER TABLE %s ADD COLUMN IF NOT EXISTS %s %s;", table, colName, colDef)
		_, err := s.db.ExecContext(ctx, q)
		return err
	}
	q := fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s %s;", table, colName, colDef)
	if _, err := s.db.ExecContext(ctx, q); err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate column") {
			return nil
		}
		return err
	}
	return nil
}

/* ---------------- USER AUTH METHODS ---------------- */

func (s *Store) EnsureDefaultUser(ctx context.Context) error {
	now := time.Now().UnixMilli()
	var exists int
	err := s.db.QueryRowContext(ctx, s.Rebind(`SELECT 1 FROM users WHERE id = ?`), "default").Scan(&exists)
	if err == nil {
		// Seamless upgrade path: if existing default workspace has never had any wealth accounts seeded (including tombstones), seed starter wealth demo
		var wealthTotal int
		if cErr := s.db.QueryRowContext(ctx, s.Rebind(`SELECT COUNT(*) FROM t_wealth_account WHERE user_id = ?`), "default").Scan(&wealthTotal); cErr == nil && wealthTotal == 0 {
			delta := BuildStarterWealthUpgradeDelta()
			var maxValID, maxRemID int64
			_ = s.db.QueryRowContext(ctx, s.Rebind(`SELECT COALESCE(MAX(id), 0) FROM t_value_record WHERE user_id = ?`), "default").Scan(&maxValID)
			_ = s.db.QueryRowContext(ctx, s.Rebind(`SELECT COALESCE(MAX(id), 0) FROM t_reminder_rule WHERE user_id = ?`), "default").Scan(&maxRemID)
			if len(delta.ValueRecords) > 0 && maxValID >= delta.ValueRecords[0].ID {
				nextValID := maxValID + 1
				delta.ValueRecords[0].ID = nextValID
				if len(delta.WealthRepayments) > 0 {
					delta.WealthRepayments[0].LinkedValueRecordID = nextValID
				}
			}
			for i := range delta.Reminders {
				if maxRemID >= delta.Reminders[i].ID {
					maxRemID++
					delta.Reminders[i].ID = maxRemID
				}
			}
			_, _ = s.PushDelta(ctx, "default", delta)
		}
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	_, err = s.db.ExecContext(
		ctx,
		s.Rebind(`INSERT INTO users (id, username, password_hash, nickname, wx_openid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`),
		"default", "default", "", "默认自托管空间", "", now, now,
	)
	if err != nil {
		return err
	}
	return s.ReplaceFullBundle(ctx, "default", BuildStarterSeedBundle())
}

func (s *Store) CreateUser(ctx context.Context, username, passwordHash, nickname, email string, emailVerified bool, role string) (*models.UserAccount, error) {
	now := time.Now().UnixMilli()
	id := uuid.NewString()
	if nickname == "" {
		nickname = username
	}
	if role == "" {
		role = "user"
	}
	emailNorm := strings.ToLower(strings.TrimSpace(email))
	if emailNorm != "" {
		var existingID string
		err := s.db.QueryRowContext(ctx, s.Rebind(`SELECT id FROM users WHERE LOWER(email) = ? AND id <> 'default'`), emailNorm).Scan(&existingID)
		if err == nil && existingID != "" {
			return nil, errors.New("email already in use")
		}
	}
	_, err := s.db.ExecContext(
		ctx,
		s.Rebind(`INSERT INTO users (id, username, password_hash, nickname, email, email_verified, role, status, wx_openid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`),
		id, username, passwordHash, nickname, emailNorm, boolToInt(emailVerified), role, "", now, now,
	)
	if err != nil {
		return nil, err
	}
	// Seed default categories and starter settings for newly registered user
	_ = s.ReplaceFullBundle(ctx, id, BuildCleanUserBundle(nickname))
	return &models.UserAccount{
		ID:            id,
		Username:      username,
		Nickname:      nickname,
		Email:         emailNorm,
		EmailVerified: emailVerified,
		Role:          role,
		Status:        "active",
		CreatedAt:     now,
	}, nil
}

func (s *Store) GetUserForLogin(ctx context.Context, accountOrEmail string) (*models.UserAccount, string, error) {
	var u models.UserAccount
	var hash string
	var emailVerInt int
	cleaned := strings.TrimSpace(accountOrEmail)
	lowerCleaned := strings.ToLower(cleaned)
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id, username, password_hash, nickname, email, email_verified, role, status, wx_openid, created_at
			FROM users WHERE id <> 'default' AND (username = ? OR (email <> '' AND LOWER(email) = ?))`),
		cleaned, lowerCleaned,
	).Scan(&u.ID, &u.Username, &hash, &u.Nickname, &u.Email, &emailVerInt, &u.Role, &u.Status, &u.WxOpenID, &u.CreatedAt)
	if err != nil {
		return nil, "", err
	}
	u.EmailVerified = intToBool(emailVerInt)
	if u.Role == "" {
		u.Role = "user"
	}
	if u.Status == "" {
		u.Status = "active"
	}
	return &u, hash, nil
}

func (s *Store) GetUserByID(ctx context.Context, id string) (*models.UserAccount, error) {
	var u models.UserAccount
	var emailVerInt int
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id, username, nickname, email, email_verified, role, status, wx_openid, created_at FROM users WHERE id = ?`),
		id,
	).Scan(&u.ID, &u.Username, &u.Nickname, &u.Email, &emailVerInt, &u.Role, &u.Status, &u.WxOpenID, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	u.EmailVerified = intToBool(emailVerInt)
	if u.Role == "" {
		u.Role = "user"
	}
	if u.Status == "" {
		u.Status = "active"
	}
	return &u, nil
}

func (s *Store) GetOrCreateWeChatUser(ctx context.Context, openID, nickname string) (*models.UserAccount, error) {
	var u models.UserAccount
	var emailVerInt int
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT id, username, nickname, email, email_verified, role, status, wx_openid, created_at FROM users WHERE wx_openid = ?`),
		openID,
	).Scan(&u.ID, &u.Username, &u.Nickname, &u.Email, &emailVerInt, &u.Role, &u.Status, &u.WxOpenID, &u.CreatedAt)
	if err == nil {
		u.EmailVerified = intToBool(emailVerInt)
		return &u, nil
	}
	now := time.Now().UnixMilli()
	id := uuid.NewString()
	uname := "wx_" + openID
	if len(uname) > 24 {
		uname = uname[:24]
	}
	if nickname == "" {
		nickname = "微信同步用户"
	}
	_, err = s.db.ExecContext(
		ctx,
		s.Rebind(`INSERT INTO users (id, username, password_hash, nickname, email, email_verified, role, status, wx_openid, created_at, updated_at) VALUES (?, ?, ?, ?, '', 0, 'user', 'active', ?, ?, ?)`),
		id, uname, "", nickname, openID, now, now,
	)
	if err != nil {
		return nil, err
	}
	_ = s.ReplaceFullBundle(ctx, id, BuildCleanUserBundle(nickname))
	return &models.UserAccount{
		ID:        id,
		Username:  uname,
		Nickname:  nickname,
		Role:      "user",
		Status:    "active",
		WxOpenID:  openID,
		CreatedAt: now,
	}, nil
}

/* ---------------- HELPERS ---------------- */

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func intToBool(v int) bool { return v != 0 }

func mustJSON(v any) string {
	if v == nil {
		return "[]"
	}
	b, err := json.Marshal(v)
	if err != nil {
		return "[]"
	}
	return string(b)
}

func ensureSyncID(sid, prefix string, id int64) string {
	if sid != "" {
		return sid
	}
	return fmt.Sprintf("%s_%d_%s", prefix, id, uuid.NewString()[:8])
}

var allowedDeletionTables = map[string]string{
	"goods":                    "t_goods",
	"goodsUsage":               "t_goods_usage",
	"goodsCategories":          "t_category",
	"subscriptions":            "t_subscription",
	"subscriptionCategories":   "t_subscription_category",
	"subscriptionPayments":     "t_subscription_payment",
	"subscriptionPriceHistory": "t_subscription_price_history",
	"reminders":                "t_reminder_rule",
	"valueRecords":             "t_value_record",
	"wealthAccounts":           "t_wealth_account",
	"wealthRepayments":         "t_wealth_repayment",
	"moodLogs":                 "t_mood_logs",
	"timeSlices":               "t_time_slices",
	"seedItems":                "t_seed_items",
}

/* ---------------- PUSH DELTA & REPLACE BUNDLE ---------------- */

func (s *Store) PushDelta(ctx context.Context, userID string, req models.SyncPushRequest) (int64, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	now := time.Now().UnixMilli()
	if err := s.applyPushTx(ctx, tx, userID, req, now); err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return now, nil
}

func (s *Store) ReplaceFullBundle(ctx context.Context, userID string, b models.PersistedBundle) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := s.replaceFullBundleTx(ctx, tx, userID, b, time.Now().UnixMilli()); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) replaceFullBundleTx(ctx context.Context, tx *sql.Tx, userID string, b models.PersistedBundle, now int64) error {
	// Soft-delete all existing rows for userID so multi-end delta clients also observe removed items
	for _, sqlTable := range allowedDeletionTables {
		q := fmt.Sprintf(`UPDATE %s SET deleted_at = ?, updated_at = ?, enc_payload = '' WHERE user_id = ? AND deleted_at = 0`, sqlTable)
		if _, err := tx.ExecContext(ctx, s.Rebind(q), now, now, userID); err != nil {
			return err
		}
	}

	pushReq := models.SyncPushRequest{
		Settings:                 b.Settings,
		ExchangeRates:            b.ExchangeRates,
		WallLayouts:              b.WallLayouts,
		E2EESettings:             b.E2EESettings,
		Goods:                    b.Goods,
		GoodsUsage:               b.GoodsUsage,
		GoodsCategories:          b.GoodsCategories,
		Subscriptions:            b.Subscriptions,
		SubscriptionCategories:   b.SubscriptionCategories,
		SubscriptionPayments:     b.SubscriptionPayments,
		SubscriptionPriceHistory: b.SubscriptionPriceHistory,
		Reminders:                b.Reminders,
		ValueRecords:             b.ValueRecords,
		WealthAccounts:           b.WealthAccounts,
		WealthRepayments:         b.WealthRepayments,
		MoodLogs:                 b.MoodLogs,
		TimeSlices:               b.TimeSlices,
		SeedItems:                b.SeedItems,
	}
	if s.encryptionModeTx(ctx, tx, userID) == EncryptionModeE2EE {
		pushReq.Settings, pushReq.ExchangeRates, pushReq.WallLayouts = nil, nil, nil
	}
	return s.applyPushTx(ctx, tx, userID, pushReq, now+1)
}

func (s *Store) applyPushTx(ctx context.Context, tx *sql.Tx, userID string, req models.SyncPushRequest, now int64) error {
	mode := s.encryptionModeTx(ctx, tx, userID)

	// 1. Settings / ExchangeRates / WallLayouts (sealed with server key, or opaque E2EE blob)
	if req.Settings != nil || req.ExchangeRates != nil || req.WallLayouts != nil || req.E2EESettings != "" {
		var curSet, curRates, curWalls string
		if mode == EncryptionModeE2EE {
			if !seal.IsE2EE(req.E2EESettings) || req.Settings != nil || req.ExchangeRates != nil || req.WallLayouts != nil {
				return ErrPlaintextInE2EE
			}
			curSet, curRates, curWalls = req.E2EESettings, "{}", "{}"
		} else {
			if req.E2EESettings != "" {
				return ErrCipherInServer
			}
			err := tx.QueryRowContext(
				ctx,
				s.Rebind(`SELECT settings_json, exchange_rates_json, wall_layouts_json FROM user_settings WHERE user_id = ?`),
				userID,
			).Scan(&curSet, &curRates, &curWalls)
			if errors.Is(err, sql.ErrNoRows) {
				curSet, curRates, curWalls = "{}", "{}", "{}"
			} else if err != nil {
				return err
			}
			if seal.IsE2EE(curSet) {
				curSet, curRates, curWalls = "{}", "{}", "{}"
			}
			if curSet, err = s.openString(curSet); err != nil {
				return err
			}
			if curRates, err = s.openString(curRates); err != nil {
				return err
			}
			if curWalls, err = s.openString(curWalls); err != nil {
				return err
			}
			if req.Settings != nil {
				if raw, e := json.Marshal(req.Settings); e == nil {
					curSet = string(raw)
				}
			}
			if req.ExchangeRates != nil {
				if raw, e := json.Marshal(req.ExchangeRates); e == nil {
					curRates = string(raw)
				}
			}
			if req.WallLayouts != nil {
				if raw, e := json.Marshal(req.WallLayouts); e == nil {
					curWalls = string(raw)
				}
			}
			curSet, curRates, curWalls = s.sealString(curSet), s.sealString(curRates), s.sealString(curWalls)
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO user_settings (user_id, settings_json, exchange_rates_json, wall_layouts_json, updated_at, version)
				VALUES (?, ?, ?, ?, ?, 1)
				ON CONFLICT (user_id) DO UPDATE SET
					settings_json = EXCLUDED.settings_json,
					exchange_rates_json = EXCLUDED.exchange_rates_json,
					wall_layouts_json = EXCLUDED.wall_layouts_json,
					updated_at = EXCLUDED.updated_at,
					version = user_settings.version + 1`),
			userID, curSet, curRates, curWalls, now,
		)
		if err != nil {
			return err
		}
	}

	// 2. Goods
	for _, g := range req.Goods {
		ts := g.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		delAt := int64(0)
		if g.DeleteDate != nil && *g.DeleteDate != "" {
			delAt = ts
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_goods (
				user_id, id, sync_id, name, price, currency, exchange_rate_to_cny, purchase_date,
				daily_avg_price, payback_target_daily, expected_retirement_date, retirement_date,
				resale_price, warranty_date, icon_name, category_id, tags_json, surcharges_json,
				incomes_json, use_count, use_total, favorite, remarks, sort_order, delete_date,
				updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				name = EXCLUDED.name,
				price = EXCLUDED.price,
				currency = EXCLUDED.currency,
				exchange_rate_to_cny = EXCLUDED.exchange_rate_to_cny,
				purchase_date = EXCLUDED.purchase_date,
				daily_avg_price = EXCLUDED.daily_avg_price,
				payback_target_daily = EXCLUDED.payback_target_daily,
				expected_retirement_date = EXCLUDED.expected_retirement_date,
				retirement_date = EXCLUDED.retirement_date,
				resale_price = EXCLUDED.resale_price,
				warranty_date = EXCLUDED.warranty_date,
				icon_name = EXCLUDED.icon_name,
				category_id = EXCLUDED.category_id,
				tags_json = EXCLUDED.tags_json,
				surcharges_json = EXCLUDED.surcharges_json,
				incomes_json = EXCLUDED.incomes_json,
				use_count = EXCLUDED.use_count,
				use_total = EXCLUDED.use_total,
				favorite = EXCLUDED.favorite,
				remarks = EXCLUDED.remarks,
				sort_order = EXCLUDED.sort_order,
				delete_date = EXCLUDED.delete_date,
				updated_at = EXCLUDED.updated_at,
				deleted_at = EXCLUDED.deleted_at,
				version = t_goods.version + 1`),
			userID, g.ID, ensureSyncID(g.SyncID, "g", g.ID), g.Name, g.Price, g.Currency, g.ExchangeRateToCny, g.PurchaseDate,
			g.DailyAvgPrice, g.PaybackTargetDaily, g.ExpectedRetirementDate, g.RetirementDate,
			g.ResalePrice, g.WarrantyDate, g.IconName, g.CategoryID, mustJSON(g.Tags), mustJSON(g.Surcharges),
			mustJSON(g.Incomes), g.UseCount, g.UseTotal, boolToInt(g.Favorite), g.Remarks, g.SortOrder, g.DeleteDate,
			ts, delAt,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_goods", userID, g.ID, g, g.E2EE, mode); err != nil {
			return err
		}
	}

	// 3. Goods Usage
	for _, u := range req.GoodsUsage {
		ts := u.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_goods_usage (
				user_id, id, sync_id, goods_id, delta, occurred_at, created_at, undone_at, archived, note, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				goods_id = EXCLUDED.goods_id,
				delta = EXCLUDED.delta,
				occurred_at = EXCLUDED.occurred_at,
				undone_at = EXCLUDED.undone_at,
				archived = EXCLUDED.archived,
				note = EXCLUDED.note,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_goods_usage.version + 1`),
			userID, u.ID, ensureSyncID(u.SyncID, "gu", u.ID), u.GoodsID, u.Delta, u.OccurredAt, u.CreatedAt, u.UndoneAt, boolToInt(u.Archived), u.Note, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_goods_usage", userID, u.ID, u, u.E2EE, mode); err != nil {
			return err
		}
	}

	// 4. Goods Categories
	for _, c := range req.GoodsCategories {
		ts := c.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_category (user_id, id, sync_id, title, sort_order, status, icon_name, updated_at, deleted_at, version)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				title = EXCLUDED.title,
				sort_order = EXCLUDED.sort_order,
				status = EXCLUDED.status,
				icon_name = EXCLUDED.icon_name,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_category.version + 1`),
			userID, c.ID, ensureSyncID(c.SyncID, "cat", c.ID), c.Title, c.SortOrder, c.Status, c.IconName, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_category", userID, c.ID, c, c.E2EE, mode); err != nil {
			return err
		}
	}

	// 5. Subscriptions
	for _, sub := range req.Subscriptions {
		ts := now
		if sub.UpdatedAt > ts {
			ts = sub.UpdatedAt
		}
		delAt := int64(0)
		if sub.DeleteDate != nil && *sub.DeleteDate != "" {
			delAt = ts
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_subscription (
				user_id, id, sync_id, name, icon_name, billing_amount, currency, cycle_unit, cycle_count,
				start_date, trial_end_date, next_billing_date, auto_renew, status, initial_total,
				initial_total_locked, initial_total_date, category, remarks, created_at, updated_at,
				delete_date, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				name = EXCLUDED.name,
				icon_name = EXCLUDED.icon_name,
				billing_amount = EXCLUDED.billing_amount,
				currency = EXCLUDED.currency,
				cycle_unit = EXCLUDED.cycle_unit,
				cycle_count = EXCLUDED.cycle_count,
				start_date = EXCLUDED.start_date,
				trial_end_date = EXCLUDED.trial_end_date,
				next_billing_date = EXCLUDED.next_billing_date,
				auto_renew = EXCLUDED.auto_renew,
				status = EXCLUDED.status,
				initial_total = EXCLUDED.initial_total,
				initial_total_locked = EXCLUDED.initial_total_locked,
				initial_total_date = EXCLUDED.initial_total_date,
				category = EXCLUDED.category,
				remarks = EXCLUDED.remarks,
				updated_at = EXCLUDED.updated_at,
				delete_date = EXCLUDED.delete_date,
				deleted_at = EXCLUDED.deleted_at,
				version = t_subscription.version + 1`),
			userID, sub.ID, ensureSyncID(sub.SyncID, "sub", sub.ID), sub.Name, sub.IconName, sub.BillingAmount, sub.Currency,
			sub.CycleUnit, sub.CycleCount, sub.StartDate, sub.TrialEndDate, sub.NextBillingDate, boolToInt(sub.AutoRenew),
			sub.Status, sub.InitialTotal, boolToInt(sub.InitialTotalLocked), sub.InitialTotalDate, sub.Category,
			sub.Remarks, sub.CreatedAt, ts, sub.DeleteDate, delAt,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_subscription", userID, sub.ID, sub, sub.E2EE, mode); err != nil {
			return err
		}
	}

	// 6. Subscription Categories
	for _, sc := range req.SubscriptionCategories {
		ts := sc.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_subscription_category (user_id, id, sync_id, title, sort_order, status, updated_at, deleted_at, version)
			VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				title = EXCLUDED.title,
				sort_order = EXCLUDED.sort_order,
				status = EXCLUDED.status,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_subscription_category.version + 1`),
			userID, sc.ID, ensureSyncID(sc.SyncID, "scat", sc.ID), sc.Title, sc.SortOrder, sc.Status, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_subscription_category", userID, sc.ID, sc, sc.E2EE, mode); err != nil {
			return err
		}
	}

	// 7. Subscription Payments
	for _, p := range req.SubscriptionPayments {
		ts := p.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_subscription_payment (
				user_id, id, sync_id, subscription_id, billing_date, amount, currency, type,
				payment_status, source, occurrence_key, remarks, created_at, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				billing_date = EXCLUDED.billing_date,
				amount = EXCLUDED.amount,
				currency = EXCLUDED.currency,
				type = EXCLUDED.type,
				payment_status = EXCLUDED.payment_status,
				source = EXCLUDED.source,
				remarks = EXCLUDED.remarks,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_subscription_payment.version + 1`),
			userID, p.ID, ensureSyncID(p.SyncID, "spay", p.ID), p.SubscriptionID, p.BillingDate, p.Amount, p.Currency,
			p.Type, p.PaymentStatus, p.Source, p.OccurrenceKey, p.Remarks, p.CreatedAt, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_subscription_payment", userID, p.ID, p, p.E2EE, mode); err != nil {
			return err
		}
	}

	// 8. Subscription Price History
	for _, h := range req.SubscriptionPriceHistory {
		ts := h.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_subscription_price_history (
				user_id, id, sync_id, subscription_id, amount, currency, effective_date, remarks, created_at, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				amount = EXCLUDED.amount,
				currency = EXCLUDED.currency,
				effective_date = EXCLUDED.effective_date,
				remarks = EXCLUDED.remarks,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_subscription_price_history.version + 1`),
			userID, h.ID, ensureSyncID(h.SyncID, "shist", h.ID), h.SubscriptionID, h.Amount, h.Currency, h.EffectiveDate, h.Remarks, h.CreatedAt, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_subscription_price_history", userID, h.ID, h, h.E2EE, mode); err != nil {
			return err
		}
	}

	// 9. Reminders
	for _, r := range req.Reminders {
		ts := now
		if r.UpdatedAt > ts {
			ts = r.UpdatedAt
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_reminder_rule (
				user_id, id, sync_id, source_type, source_id, event_type, enabled, days_before,
				reminder_time, last_scheduled_at, created_at, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				source_type = EXCLUDED.source_type,
				source_id = EXCLUDED.source_id,
				event_type = EXCLUDED.event_type,
				enabled = EXCLUDED.enabled,
				days_before = EXCLUDED.days_before,
				reminder_time = EXCLUDED.reminder_time,
				last_scheduled_at = EXCLUDED.last_scheduled_at,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_reminder_rule.version + 1`),
			userID, r.ID, ensureSyncID(r.SyncID, "rem", r.ID), r.SourceType, r.SourceID, r.EventType, boolToInt(r.Enabled),
			r.DaysBefore, r.ReminderTime, r.LastScheduledAt, r.CreatedAt, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_reminder_rule", userID, r.ID, r, r.E2EE, mode); err != nil {
			return err
		}
	}

	// 10. Value Records (with locked auto-sync repayment category enforcement)
	for _, v := range req.ValueRecords {
		catTrimmed := strings.TrimSpace(v.Category)
		if mode == EncryptionModeServer && !v.IsAutoSync && (catTrimmed == models.RepaymentSyncCategory || v.Type == "repay") {
			return fmt.Errorf("「%s」为只读自动同步类目，不可手动录入或修改，请在「财富账户」中记录还款自动同步", models.RepaymentSyncCategory)
		}
		var existingAutoSync int
		err := tx.QueryRowContext(
			ctx,
			s.Rebind(`SELECT is_auto_sync FROM t_value_record WHERE user_id = ? AND id = ? AND deleted_at = 0`),
			userID, v.ID,
		).Scan(&existingAutoSync)
		if err == nil && existingAutoSync != 0 && !v.IsAutoSync {
			return errors.New("自动同步的还款支出记录为只读锁定状态，不可手动编辑")
		}
		if v.IsAutoSync {
			v.BillType = "支出"
			v.Type = "repay"
			v.Category = models.RepaymentSyncCategory
		}
		ts := v.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err = tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_value_record (
				user_id, id, sync_id, bill_type, amount, type, category, tags_json, note, image_path,
				is_auto_sync, sync_source_type, sync_account_id, sync_repayment_id,
				created_at, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				bill_type = EXCLUDED.bill_type,
				amount = EXCLUDED.amount,
				type = EXCLUDED.type,
				category = EXCLUDED.category,
				tags_json = EXCLUDED.tags_json,
				note = EXCLUDED.note,
				image_path = EXCLUDED.image_path,
				is_auto_sync = EXCLUDED.is_auto_sync,
				sync_source_type = EXCLUDED.sync_source_type,
				sync_account_id = EXCLUDED.sync_account_id,
				sync_repayment_id = EXCLUDED.sync_repayment_id,
				created_at = EXCLUDED.created_at,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_value_record.version + 1`),
			userID, v.ID, ensureSyncID(v.SyncID, "val", v.ID), v.BillType, v.Amount, v.Type, v.Category,
			mustJSON(v.Tags), v.Note, v.ImagePath,
			boolToInt(v.IsAutoSync), v.SyncSourceType, v.SyncAccountID, v.SyncRepaymentID,
			v.CreatedAt, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_value_record", userID, v.ID, v, v.E2EE, mode); err != nil {
			return err
		}
	}

	// 10b. Wealth Accounts
	for _, wa := range req.WealthAccounts {
		ts := now
		if wa.UpdatedAt > ts {
			ts = wa.UpdatedAt
		}
		creAt := wa.CreatedAt
		if creAt <= 0 {
			creAt = ts
		}
		delAt := int64(0)
		if wa.DeleteDate != nil && *wa.DeleteDate != "" {
			delAt = ts
		}
		exRate := wa.ExchangeRateToCny
		if exRate <= 0 {
			exRate = 1
		}
		cur := wa.Currency
		if cur == "" {
			cur = "CNY"
		}
		status := wa.Status
		if status == "" {
			status = "active"
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_wealth_account (
				user_id, id, sync_id, kind, subtype, name, institution, code, icon_name,
				currency, exchange_rate_to_cny, principal, current_value, annual_rate, maturity_date,
				credit_limit, used_balance, statement_day, total_principal, remaining_principal,
				repayment_method, total_periods, paid_periods, monthly_payment, start_date, due_day,
				status, sort_order, remarks, created_at, updated_at, delete_date, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				kind = EXCLUDED.kind,
				subtype = EXCLUDED.subtype,
				name = EXCLUDED.name,
				institution = EXCLUDED.institution,
				code = EXCLUDED.code,
				icon_name = EXCLUDED.icon_name,
				currency = EXCLUDED.currency,
				exchange_rate_to_cny = EXCLUDED.exchange_rate_to_cny,
				principal = EXCLUDED.principal,
				current_value = EXCLUDED.current_value,
				annual_rate = EXCLUDED.annual_rate,
				maturity_date = EXCLUDED.maturity_date,
				credit_limit = EXCLUDED.credit_limit,
				used_balance = EXCLUDED.used_balance,
				statement_day = EXCLUDED.statement_day,
				total_principal = EXCLUDED.total_principal,
				remaining_principal = EXCLUDED.remaining_principal,
				repayment_method = EXCLUDED.repayment_method,
				total_periods = EXCLUDED.total_periods,
				paid_periods = EXCLUDED.paid_periods,
				monthly_payment = EXCLUDED.monthly_payment,
				start_date = EXCLUDED.start_date,
				due_day = EXCLUDED.due_day,
				status = EXCLUDED.status,
				sort_order = EXCLUDED.sort_order,
				remarks = EXCLUDED.remarks,
				updated_at = EXCLUDED.updated_at,
				delete_date = EXCLUDED.delete_date,
				deleted_at = EXCLUDED.deleted_at,
				version = t_wealth_account.version + 1`),
			userID, wa.ID, ensureSyncID(wa.SyncID, "wa", wa.ID), wa.Kind, wa.Subtype, wa.Name, wa.Institution, wa.Code, wa.IconName,
			cur, exRate, wa.Principal, wa.CurrentValue, wa.AnnualRate, wa.MaturityDate,
			wa.CreditLimit, wa.UsedBalance, wa.StatementDay, wa.TotalPrincipal, wa.RemainingPrincipal,
			wa.RepaymentMethod, wa.TotalPeriods, wa.PaidPeriods, wa.MonthlyPayment, wa.StartDate, wa.DueDay,
			status, wa.SortOrder, wa.Remarks, creAt, ts, wa.DeleteDate, delAt,
		)
		if err != nil {
			return err
		}
		wa.Currency, wa.ExchangeRateToCny, wa.Status, wa.CreatedAt = cur, exRate, status, creAt
		if err := s.sealRow(ctx, tx, "t_wealth_account", userID, wa.ID, wa, wa.E2EE, mode); err != nil {
			return err
		}
	}

	// 10c. Wealth Repayments
	for _, wr := range req.WealthRepayments {
		ts := wr.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		creAt := wr.CreatedAt
		if creAt <= 0 {
			creAt = ts
		}
		exRate := wr.ExchangeRateToCny
		if exRate <= 0 {
			exRate = 1
		}
		cur := wr.Currency
		if cur == "" {
			cur = "CNY"
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_wealth_repayment (
				user_id, id, sync_id, account_id, account_kind, account_name, amount, principal_part, interest_part,
				currency, exchange_rate_to_cny, occurred_date, is_prepayment, linked_value_record_id,
				note, created_at, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				account_id = EXCLUDED.account_id,
				account_kind = EXCLUDED.account_kind,
				account_name = EXCLUDED.account_name,
				amount = EXCLUDED.amount,
				principal_part = EXCLUDED.principal_part,
				interest_part = EXCLUDED.interest_part,
				currency = EXCLUDED.currency,
				exchange_rate_to_cny = EXCLUDED.exchange_rate_to_cny,
				occurred_date = EXCLUDED.occurred_date,
				is_prepayment = EXCLUDED.is_prepayment,
				linked_value_record_id = EXCLUDED.linked_value_record_id,
				note = EXCLUDED.note,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_wealth_repayment.version + 1`),
			userID, wr.ID, ensureSyncID(wr.SyncID, "wrep", wr.ID), wr.AccountID, wr.AccountKind, wr.AccountName,
			wr.Amount, wr.PrincipalPart, wr.InterestPart, cur, exRate, wr.OccurredDate,
			boolToInt(wr.IsPrepayment), wr.LinkedValueRecordID, wr.Note, creAt, ts,
		)
		if err != nil {
			return err
		}
		wr.Currency, wr.ExchangeRateToCny, wr.CreatedAt = cur, exRate, creAt
		if err := s.sealRow(ctx, tx, "t_wealth_repayment", userID, wr.ID, wr, wr.E2EE, mode); err != nil {
			return err
		}
	}

	// 11. Mood Logs
	for _, m := range req.MoodLogs {
		ts := m.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_mood_logs (
				user_id, id, sync_id, emoji, content, created_at, type, is_shredded, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				emoji = EXCLUDED.emoji,
				content = EXCLUDED.content,
				type = EXCLUDED.type,
				is_shredded = EXCLUDED.is_shredded,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_mood_logs.version + 1`),
			userID, m.ID, ensureSyncID(m.SyncID, "mood", m.ID), m.Emoji, m.Content, m.CreatedAt, m.Type, boolToInt(m.IsShredded), ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_mood_logs", userID, m.ID, m, m.E2EE, mode); err != nil {
			return err
		}
	}

	// 12. Time Slices
	for _, t := range req.TimeSlices {
		ts := t.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_time_slices (
				user_id, id, sync_id, duration_minutes, created_at, category_type, tags_json, note, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				duration_minutes = EXCLUDED.duration_minutes,
				category_type = EXCLUDED.category_type,
				tags_json = EXCLUDED.tags_json,
				note = EXCLUDED.note,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_time_slices.version + 1`),
			userID, t.ID, ensureSyncID(t.SyncID, "time", t.ID), t.DurationMinutes, t.CreatedAt, t.CategoryType, mustJSON(t.Tags), t.Note, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_time_slices", userID, t.ID, t, t.E2EE, mode); err != nil {
			return err
		}
	}

	// 13. Seed & Cooling Items
	for _, sd := range req.SeedItems {
		ts := sd.UpdatedAt
		if ts <= 0 {
			ts = now
		}
		_, err := tx.ExecContext(
			ctx,
			s.Rebind(`INSERT INTO t_seed_items (
				user_id, id, sync_id, title, price, image_path, item_url, channel, reason_tags_json,
				created_at, status, cooling_at, duration_hours, trigger_reason, finalized_at,
				synced_goods_id, note, updated_at, deleted_at, version
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
			ON CONFLICT (user_id, id) DO UPDATE SET
				title = EXCLUDED.title,
				price = EXCLUDED.price,
				image_path = EXCLUDED.image_path,
				item_url = EXCLUDED.item_url,
				channel = EXCLUDED.channel,
				reason_tags_json = EXCLUDED.reason_tags_json,
				status = EXCLUDED.status,
				cooling_at = EXCLUDED.cooling_at,
				duration_hours = EXCLUDED.duration_hours,
				trigger_reason = EXCLUDED.trigger_reason,
				finalized_at = EXCLUDED.finalized_at,
				synced_goods_id = EXCLUDED.synced_goods_id,
				note = EXCLUDED.note,
				updated_at = EXCLUDED.updated_at,
				deleted_at = 0,
				version = t_seed_items.version + 1`),
			userID, sd.ID, ensureSyncID(sd.SyncID, "seed", sd.ID), sd.Title, sd.Price, sd.ImagePath, sd.ItemURL, sd.Channel,
			mustJSON(sd.ReasonTags), sd.CreatedAt, sd.Status, sd.CoolingAt, sd.DurationHours, sd.TriggerReason,
			sd.FinalizedAt, sd.SyncedGoodsID, sd.Note, ts,
		)
		if err != nil {
			return err
		}
		if err := s.sealRow(ctx, tx, "t_seed_items", userID, sd.ID, sd, sd.E2EE, mode); err != nil {
			return err
		}
	}

	// 14. Explicit Soft-Deletions (Tombstones)
	for _, del := range req.Deletions {
		sqlTable, ok := allowedDeletionTables[del.Table]
		if !ok {
			continue
		}
		q := fmt.Sprintf(`UPDATE %s SET deleted_at = ?, updated_at = ?, version = version + 1 WHERE user_id = ? AND id = ?`, sqlTable)
		if _, err := tx.ExecContext(ctx, s.Rebind(q), now, now, userID, del.ID); err != nil {
			return err
		}
	}

	return nil
}

/* ---------------- GET FULL BUNDLE & INCREMENTAL PULL ---------------- */

func (s *Store) GetFullBundle(ctx context.Context, userID string) (*models.PersistedBundle, error) {
	delta, err := s.PullDelta(ctx, userID, 0)
	if err != nil {
		return nil, err
	}

	snaps, _ := s.listBackupSnapshots(ctx, userID)

	ensureNonNil := func() *models.PersistedBundle {
		b := &models.PersistedBundle{
			Version:                  2,
			AppName:                  "Ai 记 (Aiji)",
			ExportedAt:               delta.ServerTime,
			ServerTime:               delta.ServerTime,
			Settings:                 delta.Settings,
			ExchangeRates:            delta.ExchangeRates,
			WallLayouts:              delta.WallLayouts,
			Goods:                    nonNilSlice(delta.Goods),
			GoodsUsage:               nonNilSlice(delta.GoodsUsage),
			GoodsCategories:          nonNilSlice(delta.GoodsCategories),
			Subscriptions:            nonNilSlice(delta.Subscriptions),
			SubscriptionCategories:   nonNilSlice(delta.SubscriptionCategories),
			SubscriptionPayments:     nonNilSlice(delta.SubscriptionPayments),
			SubscriptionPriceHistory: nonNilSlice(delta.SubscriptionPriceHistory),
			Reminders:                nonNilSlice(delta.Reminders),
			ValueRecords:             nonNilSlice(delta.ValueRecords),
			WealthAccounts:           nonNilSlice(delta.WealthAccounts),
			WealthRepayments:         nonNilSlice(delta.WealthRepayments),
			MoodLogs:                 nonNilSlice(delta.MoodLogs),
			TimeSlices:               nonNilSlice(delta.TimeSlices),
			SeedItems:                nonNilSlice(delta.SeedItems),
			BackupSnapshots:          nonNilSlice(snaps),
		}
		if b.Settings == nil {
			b.Settings = map[string]any{}
		}
		if b.ExchangeRates == nil {
			b.ExchangeRates = map[string]float64{}
		}
		if b.WallLayouts == nil {
			b.WallLayouts = map[string]any{}
		}
		return b
	}

	return ensureNonNil(), nil
}

func nonNilSlice[T any](in []T) []T {
	if in == nil {
		return []T{}
	}
	return in
}

func (s *Store) PullDelta(ctx context.Context, userID string, sinceMs int64) (*models.SyncPullResponse, error) {
	resp := &models.SyncPullResponse{
		ServerTime: time.Now().UnixMilli(),
		Since:      sinceMs,
	}

	// 1. User settings
	var setRaw, ratesRaw, wallsRaw string
	var setUpd int64
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT settings_json, exchange_rates_json, wall_layouts_json, updated_at FROM user_settings WHERE user_id = ?`),
		userID,
	).Scan(&setRaw, &ratesRaw, &wallsRaw, &setUpd)
	if err == nil && setUpd > sinceMs {
		if seal.IsE2EE(setRaw) {
			resp.E2EESettings = setRaw
		} else {
			for _, pair := range []struct {
				raw string
				dst any
			}{{setRaw, &resp.Settings}, {ratesRaw, &resp.ExchangeRates}, {wallsRaw, &resp.WallLayouts}} {
				plain, oerr := s.openString(pair.raw)
				if oerr != nil {
					return nil, oerr
				}
				_ = json.Unmarshal([]byte(plain), pair.dst)
			}
		}
	}

	// 2. Goods
	gRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, name, price, currency, exchange_rate_to_cny, purchase_date,
			daily_avg_price, payback_target_daily, expected_retirement_date, retirement_date,
			resale_price, warranty_date, icon_name, category_id, tags_json, surcharges_json,
			incomes_json, use_count, use_total, favorite, remarks, sort_order, delete_date,
			updated_at, deleted_at, enc_payload
		FROM t_goods WHERE user_id = ? AND updated_at > ? ORDER BY sort_order ASC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer gRows.Close()
	for gRows.Next() {
		var g models.GoodsItem
		var tagsStr, surStr, incStr string
		var fav int
		var delAt int64
		var enc string
		if err := gRows.Scan(
			&g.ID, &g.SyncID, &g.Name, &g.Price, &g.Currency, &g.ExchangeRateToCny, &g.PurchaseDate,
			&g.DailyAvgPrice, &g.PaybackTargetDaily, &g.ExpectedRetirementDate, &g.RetirementDate,
			&g.ResalePrice, &g.WarrantyDate, &g.IconName, &g.CategoryID, &tagsStr, &surStr,
			&incStr, &g.UseCount, &g.UseTotal, &fav, &g.Remarks, &g.SortOrder, &g.DeleteDate,
			&g.UpdatedAt, &delAt, &enc,
		); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "goods", ID: g.ID})
			}
			continue
		}
		g.Favorite = intToBool(fav)
		_ = json.Unmarshal([]byte(tagsStr), &g.Tags)
		_ = json.Unmarshal([]byte(surStr), &g.Surcharges)
		_ = json.Unmarshal([]byte(incStr), &g.Incomes)
		g.Tags = nonNilSlice(g.Tags)
		g.Surcharges = nonNilSlice(g.Surcharges)
		g.Incomes = nonNilSlice(g.Incomes)
		if upd := g.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &g)
			if oerr != nil {
				return nil, oerr
			}
			g.UpdatedAt, g.E2EE = upd, e2
		}
		resp.Goods = append(resp.Goods, g)
	}

	// 3. Goods Usage
	uRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, goods_id, delta, occurred_at, created_at, undone_at, archived, note, updated_at, deleted_at, enc_payload
		FROM t_goods_usage WHERE user_id = ? AND updated_at > ? ORDER BY occurred_at DESC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer uRows.Close()
	for uRows.Next() {
		var u models.GoodsUsageRecord
		var arch int
		var delAt int64
		var enc string
		if err := uRows.Scan(&u.ID, &u.SyncID, &u.GoodsID, &u.Delta, &u.OccurredAt, &u.CreatedAt, &u.UndoneAt, &arch, &u.Note, &u.UpdatedAt, &delAt, &enc); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "goodsUsage", ID: u.ID})
			}
			continue
		}
		u.Archived = intToBool(arch)
		if upd := u.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &u)
			if oerr != nil {
				return nil, oerr
			}
			u.UpdatedAt, u.E2EE = upd, e2
		}
		resp.GoodsUsage = append(resp.GoodsUsage, u)
	}

	// 4. Goods Categories
	cRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, title, sort_order, status, icon_name, updated_at, deleted_at, enc_payload
		FROM t_category WHERE user_id = ? AND updated_at > ? ORDER BY sort_order ASC, id ASC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer cRows.Close()
	for cRows.Next() {
		var c models.GoodsCategory
		var delAt int64
		var enc string
		if err := cRows.Scan(&c.ID, &c.SyncID, &c.Title, &c.SortOrder, &c.Status, &c.IconName, &c.UpdatedAt, &delAt, &enc); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "goodsCategories", ID: c.ID})
			}
			continue
		}
		if upd := c.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &c)
			if oerr != nil {
				return nil, oerr
			}
			c.UpdatedAt, c.E2EE = upd, e2
		}
		resp.GoodsCategories = append(resp.GoodsCategories, c)
	}

	// 5. Subscriptions
	sRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, name, icon_name, billing_amount, currency, cycle_unit, cycle_count,
			start_date, trial_end_date, next_billing_date, auto_renew, status, initial_total,
			initial_total_locked, initial_total_date, category, remarks, created_at, updated_at,
			delete_date, deleted_at, enc_payload
		FROM t_subscription WHERE user_id = ? AND updated_at > ? ORDER BY id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer sRows.Close()
	for sRows.Next() {
		var sub models.SubscriptionItem
		var ar, locked int
		var delAt int64
		var enc string
		if err := sRows.Scan(
			&sub.ID, &sub.SyncID, &sub.Name, &sub.IconName, &sub.BillingAmount, &sub.Currency,
			&sub.CycleUnit, &sub.CycleCount, &sub.StartDate, &sub.TrialEndDate, &sub.NextBillingDate,
			&ar, &sub.Status, &sub.InitialTotal, &locked, &sub.InitialTotalDate, &sub.Category,
			&sub.Remarks, &sub.CreatedAt, &sub.UpdatedAt, &sub.DeleteDate, &delAt, &enc,
		); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "subscriptions", ID: sub.ID})
			}
			continue
		}
		sub.AutoRenew = intToBool(ar)
		sub.InitialTotalLocked = intToBool(locked)
		if upd := sub.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &sub)
			if oerr != nil {
				return nil, oerr
			}
			sub.UpdatedAt, sub.E2EE = upd, e2
		}
		resp.Subscriptions = append(resp.Subscriptions, sub)
	}

	// 6. Subscription Categories
	scRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, title, sort_order, status, updated_at, deleted_at, enc_payload
		FROM t_subscription_category WHERE user_id = ? AND updated_at > ? ORDER BY sort_order ASC, id ASC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer scRows.Close()
	for scRows.Next() {
		var sc models.SubscriptionCategory
		var delAt int64
		var enc string
		if err := scRows.Scan(&sc.ID, &sc.SyncID, &sc.Title, &sc.SortOrder, &sc.Status, &sc.UpdatedAt, &delAt, &enc); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "subscriptionCategories", ID: sc.ID})
			}
			continue
		}
		if upd := sc.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &sc)
			if oerr != nil {
				return nil, oerr
			}
			sc.UpdatedAt, sc.E2EE = upd, e2
		}
		resp.SubscriptionCategories = append(resp.SubscriptionCategories, sc)
	}

	// 7. Subscription Payments
	spRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, subscription_id, billing_date, amount, currency, type, payment_status, source, occurrence_key, remarks, created_at, updated_at, deleted_at, enc_payload
		FROM t_subscription_payment WHERE user_id = ? AND updated_at > ? ORDER BY billing_date DESC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer spRows.Close()
	for spRows.Next() {
		var p models.SubscriptionPayment
		var delAt int64
		var enc string
		if err := spRows.Scan(&p.ID, &p.SyncID, &p.SubscriptionID, &p.BillingDate, &p.Amount, &p.Currency, &p.Type, &p.PaymentStatus, &p.Source, &p.OccurrenceKey, &p.Remarks, &p.CreatedAt, &p.UpdatedAt, &delAt, &enc); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "subscriptionPayments", ID: p.ID})
			}
			continue
		}
		if upd := p.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &p)
			if oerr != nil {
				return nil, oerr
			}
			p.UpdatedAt, p.E2EE = upd, e2
		}
		resp.SubscriptionPayments = append(resp.SubscriptionPayments, p)
	}

	// 8. Subscription Price History
	shRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, subscription_id, amount, currency, effective_date, remarks, created_at, updated_at, deleted_at, enc_payload
		FROM t_subscription_price_history WHERE user_id = ? AND updated_at > ? ORDER BY effective_date DESC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer shRows.Close()
	for shRows.Next() {
		var h models.SubscriptionPriceHistory
		var delAt int64
		var enc string
		if err := shRows.Scan(&h.ID, &h.SyncID, &h.SubscriptionID, &h.Amount, &h.Currency, &h.EffectiveDate, &h.Remarks, &h.CreatedAt, &h.UpdatedAt, &delAt, &enc); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "subscriptionPriceHistory", ID: h.ID})
			}
			continue
		}
		if upd := h.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &h)
			if oerr != nil {
				return nil, oerr
			}
			h.UpdatedAt, h.E2EE = upd, e2
		}
		resp.SubscriptionPriceHistory = append(resp.SubscriptionPriceHistory, h)
	}

	// 9. Reminders
	rRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, source_type, source_id, event_type, enabled, days_before, reminder_time, last_scheduled_at, created_at, updated_at, deleted_at, enc_payload
		FROM t_reminder_rule WHERE user_id = ? AND updated_at > ? ORDER BY id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer rRows.Close()
	for rRows.Next() {
		var r models.ReminderRule
		var en int
		var delAt int64
		var enc string
		if err := rRows.Scan(&r.ID, &r.SyncID, &r.SourceType, &r.SourceID, &r.EventType, &en, &r.DaysBefore, &r.ReminderTime, &r.LastScheduledAt, &r.CreatedAt, &r.UpdatedAt, &delAt, &enc); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "reminders", ID: r.ID})
			}
			continue
		}
		r.Enabled = intToBool(en)
		if upd := r.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &r)
			if oerr != nil {
				return nil, oerr
			}
			r.UpdatedAt, r.E2EE = upd, e2
		}
		resp.Reminders = append(resp.Reminders, r)
	}

	// 10. Value Records
	vRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, bill_type, amount, type, category, tags_json, note, image_path,
			is_auto_sync, sync_source_type, sync_account_id, sync_repayment_id,
			created_at, updated_at, deleted_at, enc_payload
		FROM t_value_record WHERE user_id = ? AND updated_at > ? ORDER BY created_at DESC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer vRows.Close()
	for vRows.Next() {
		var v models.ValueRecord
		var tagsStr string
		var autoSync int
		var delAt int64
		var enc string
		if err := vRows.Scan(
			&v.ID, &v.SyncID, &v.BillType, &v.Amount, &v.Type, &v.Category, &tagsStr, &v.Note, &v.ImagePath,
			&autoSync, &v.SyncSourceType, &v.SyncAccountID, &v.SyncRepaymentID,
			&v.CreatedAt, &v.UpdatedAt, &delAt, &enc,
		); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "valueRecords", ID: v.ID})
			}
			continue
		}
		v.IsAutoSync = intToBool(autoSync)
		_ = json.Unmarshal([]byte(tagsStr), &v.Tags)
		v.Tags = nonNilSlice(v.Tags)
		if upd := v.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &v)
			if oerr != nil {
				return nil, oerr
			}
			v.UpdatedAt, v.E2EE = upd, e2
		}
		resp.ValueRecords = append(resp.ValueRecords, v)
	}

	// 10b. Wealth Accounts
	waRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, kind, subtype, name, institution, code, icon_name,
			currency, exchange_rate_to_cny, principal, current_value, annual_rate, maturity_date,
			credit_limit, used_balance, statement_day, total_principal, remaining_principal,
			repayment_method, total_periods, paid_periods, monthly_payment, start_date, due_day,
			status, sort_order, remarks, created_at, updated_at, delete_date, deleted_at, enc_payload
		FROM t_wealth_account WHERE user_id = ? AND updated_at > ? ORDER BY sort_order ASC, id ASC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer waRows.Close()
	for waRows.Next() {
		var wa models.WealthAccount
		var delAt int64
		var enc string
		if err := waRows.Scan(
			&wa.ID, &wa.SyncID, &wa.Kind, &wa.Subtype, &wa.Name, &wa.Institution, &wa.Code, &wa.IconName,
			&wa.Currency, &wa.ExchangeRateToCny, &wa.Principal, &wa.CurrentValue, &wa.AnnualRate, &wa.MaturityDate,
			&wa.CreditLimit, &wa.UsedBalance, &wa.StatementDay, &wa.TotalPrincipal, &wa.RemainingPrincipal,
			&wa.RepaymentMethod, &wa.TotalPeriods, &wa.PaidPeriods, &wa.MonthlyPayment, &wa.StartDate, &wa.DueDay,
			&wa.Status, &wa.SortOrder, &wa.Remarks, &wa.CreatedAt, &wa.UpdatedAt, &wa.DeleteDate, &delAt, &enc,
		); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "wealthAccounts", ID: wa.ID})
			}
			continue
		}
		if upd := wa.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &wa)
			if oerr != nil {
				return nil, oerr
			}
			wa.UpdatedAt, wa.E2EE = upd, e2
		}
		resp.WealthAccounts = append(resp.WealthAccounts, wa)
	}

	// 10c. Wealth Repayments
	wrRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, account_id, account_kind, account_name, amount, principal_part, interest_part,
			currency, exchange_rate_to_cny, occurred_date, is_prepayment, linked_value_record_id,
			note, created_at, updated_at, deleted_at, enc_payload
		FROM t_wealth_repayment WHERE user_id = ? AND updated_at > ? ORDER BY occurred_date DESC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer wrRows.Close()
	for wrRows.Next() {
		var wr models.WealthRepaymentRecord
		var prepay int
		var delAt int64
		var enc string
		if err := wrRows.Scan(
			&wr.ID, &wr.SyncID, &wr.AccountID, &wr.AccountKind, &wr.AccountName,
			&wr.Amount, &wr.PrincipalPart, &wr.InterestPart,
			&wr.Currency, &wr.ExchangeRateToCny, &wr.OccurredDate, &prepay, &wr.LinkedValueRecordID,
			&wr.Note, &wr.CreatedAt, &wr.UpdatedAt, &delAt, &enc,
		); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "wealthRepayments", ID: wr.ID})
			}
			continue
		}
		wr.IsPrepayment = intToBool(prepay)
		if upd := wr.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &wr)
			if oerr != nil {
				return nil, oerr
			}
			wr.UpdatedAt, wr.E2EE = upd, e2
		}
		resp.WealthRepayments = append(resp.WealthRepayments, wr)
	}

	// 11. Mood Logs
	mRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, emoji, content, created_at, type, is_shredded, updated_at, deleted_at, enc_payload
		FROM t_mood_logs WHERE user_id = ? AND updated_at > ? ORDER BY created_at DESC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer mRows.Close()
	for mRows.Next() {
		var m models.MoodLog
		var shred int
		var delAt int64
		var enc string
		if err := mRows.Scan(&m.ID, &m.SyncID, &m.Emoji, &m.Content, &m.CreatedAt, &m.Type, &shred, &m.UpdatedAt, &delAt, &enc); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "moodLogs", ID: m.ID})
			}
			continue
		}
		m.IsShredded = intToBool(shred)
		if upd := m.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &m)
			if oerr != nil {
				return nil, oerr
			}
			m.UpdatedAt, m.E2EE = upd, e2
		}
		resp.MoodLogs = append(resp.MoodLogs, m)
	}

	// 12. Time Slices
	tRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, duration_minutes, created_at, category_type, tags_json, note, updated_at, deleted_at, enc_payload
		FROM t_time_slices WHERE user_id = ? AND updated_at > ? ORDER BY created_at DESC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer tRows.Close()
	for tRows.Next() {
		var t models.TimeSlice
		var tagsStr string
		var delAt int64
		var enc string
		if err := tRows.Scan(&t.ID, &t.SyncID, &t.DurationMinutes, &t.CreatedAt, &t.CategoryType, &tagsStr, &t.Note, &t.UpdatedAt, &delAt, &enc); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "timeSlices", ID: t.ID})
			}
			continue
		}
		_ = json.Unmarshal([]byte(tagsStr), &t.Tags)
		t.Tags = nonNilSlice(t.Tags)
		if upd := t.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &t)
			if oerr != nil {
				return nil, oerr
			}
			t.UpdatedAt, t.E2EE = upd, e2
		}
		resp.TimeSlices = append(resp.TimeSlices, t)
	}

	// 13. Seed & Cooling Items
	sdRows, err := s.db.QueryContext(ctx, s.Rebind(`
		SELECT id, sync_id, title, price, image_path, item_url, channel, reason_tags_json,
			created_at, status, cooling_at, duration_hours, trigger_reason, finalized_at,
			synced_goods_id, note, updated_at, deleted_at, enc_payload
		FROM t_seed_items WHERE user_id = ? AND updated_at > ? ORDER BY created_at DESC, id DESC`), userID, sinceMs)
	if err != nil {
		return nil, err
	}
	defer sdRows.Close()
	for sdRows.Next() {
		var sd models.SeedCoolingItem
		var rStr string
		var delAt int64
		var enc string
		if err := sdRows.Scan(
			&sd.ID, &sd.SyncID, &sd.Title, &sd.Price, &sd.ImagePath, &sd.ItemURL, &sd.Channel,
			&rStr, &sd.CreatedAt, &sd.Status, &sd.CoolingAt, &sd.DurationHours, &sd.TriggerReason,
			&sd.FinalizedAt, &sd.SyncedGoodsID, &sd.Note, &sd.UpdatedAt, &delAt, &enc,
		); err != nil {
			return nil, err
		}
		if delAt > 0 {
			if sinceMs > 0 {
				resp.Deletions = append(resp.Deletions, models.DeletedRecord{Table: "seedItems", ID: sd.ID})
			}
			continue
		}
		_ = json.Unmarshal([]byte(rStr), &sd.ReasonTags)
		sd.ReasonTags = nonNilSlice(sd.ReasonTags)
		if upd := sd.UpdatedAt; true {
			e2, oerr := s.openRow(enc, &sd)
			if oerr != nil {
				return nil, oerr
			}
			sd.UpdatedAt, sd.E2EE = upd, e2
		}
		resp.SeedItems = append(resp.SeedItems, sd)
	}

	sortPullResponse(resp)
	return resp, nil
}

/* ---------------- SERVER-BACKED SYNC CODES ---------------- */

func (s *Store) SaveSyncCode(ctx context.Context, syncCode, userID, name, bundleJSON string, itemCount, sizeBytes int64) error {
	now := time.Now().UnixMilli()
	_, err := s.db.ExecContext(
		ctx,
		s.Rebind(`INSERT INTO t_sync_codes (sync_code, user_id, name, bundle_json, item_count, size_bytes, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (sync_code) DO UPDATE SET bundle_json = EXCLUDED.bundle_json, created_at = EXCLUDED.created_at`),
		syncCode, userID, name, s.sealString(bundleJSON), itemCount, sizeBytes, now,
	)
	return err
}

func (s *Store) GetSyncCodeBundle(ctx context.Context, syncCode string) (string, error) {
	var raw string
	err := s.db.QueryRowContext(
		ctx,
		s.Rebind(`SELECT bundle_json FROM t_sync_codes WHERE sync_code = ?`),
		syncCode,
	).Scan(&raw)
	if err != nil {
		return "", err
	}
	return s.openString(raw)
}

func (s *Store) listBackupSnapshots(ctx context.Context, userID string) ([]models.BackupSnapshotRecord, error) {
	rows, err := s.db.QueryContext(
		ctx,
		s.Rebind(`SELECT sync_code, name, created_at, item_count, size_bytes FROM t_sync_codes WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`),
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []models.BackupSnapshotRecord
	for rows.Next() {
		var rec models.BackupSnapshotRecord
		if err := rows.Scan(&rec.SyncCode, &rec.Name, &rec.CreatedAt, &rec.ItemCount, &rec.SizeBytes); err == nil {
			rec.ID = strconv.FormatInt(rec.CreatedAt, 10)
			out = append(out, rec)
		}
	}
	return out, nil
}
