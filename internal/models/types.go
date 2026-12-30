package models

type MoneyItemEntry struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Amount float64 `json:"amount"`
	Date   string  `json:"date"`
	Note   string  `json:"note,omitempty"`
}

type GoodsItem struct {
	ID                     int64            `json:"id"`
	SyncID                 string           `json:"syncId,omitempty"`
	E2EE                   string           `json:"e2ee,omitempty"`
	Name                   string           `json:"name"`
	Price                  float64          `json:"price"`
	Currency               string           `json:"currency"`
	ExchangeRateToCny      float64          `json:"exchangeRateToCny"`
	PurchaseDate           string           `json:"purchaseDate"`
	DailyAvgPrice          *float64         `json:"dailyAvgPrice"`
	PaybackTargetDaily     *float64         `json:"paybackTargetDaily"`
	ExpectedRetirementDate *string          `json:"expectedRetirementDate"`
	RetirementDate         *string          `json:"retirementDate"`
	ResalePrice            *float64         `json:"resalePrice"`
	WarrantyDate           *string          `json:"warrantyDate"`
	IconName               string           `json:"iconName"`
	CategoryID             int64            `json:"categoryId"`
	Tags                   []string         `json:"tags"`
	Surcharges             []MoneyItemEntry `json:"surcharges"`
	Incomes                []MoneyItemEntry `json:"incomes"`
	UseCount               *int64           `json:"useCount"`
	UseTotal               *int64           `json:"useTotal"`
	Favorite               bool             `json:"favorite"`
	Remarks                string           `json:"remarks"`
	SortOrder              int64            `json:"sortOrder"`
	DeleteDate             *string          `json:"deleteDate,omitempty"`
	UpdatedAt              int64            `json:"updatedAt,omitempty"`
}

type GoodsUsageRecord struct {
	ID         int64  `json:"id"`
	SyncID     string `json:"syncId,omitempty"`
	E2EE       string `json:"e2ee,omitempty"`
	GoodsID    int64  `json:"goodsId"`
	Delta      int64  `json:"delta"`
	OccurredAt int64  `json:"occurredAt"`
	CreatedAt  int64  `json:"createdAt"`
	UndoneAt   *int64 `json:"undoneAt,omitempty"`
	Archived   bool   `json:"archived"`
	Note       string `json:"note,omitempty"`
	UpdatedAt  int64  `json:"updatedAt,omitempty"`
}

type GoodsCategory struct {
	ID        int64  `json:"id"`
	SyncID    string `json:"syncId,omitempty"`
	E2EE      string `json:"e2ee,omitempty"`
	Title     string `json:"title"`
	SortOrder int64  `json:"sortOrder"`
	Status    int64  `json:"status"`
	IconName  string `json:"iconName"`
	UpdatedAt int64  `json:"updatedAt,omitempty"`
}

type SubscriptionItem struct {
	ID                 int64   `json:"id"`
	SyncID             string  `json:"syncId,omitempty"`
	E2EE               string  `json:"e2ee,omitempty"`
	Name               string  `json:"name"`
	IconName           string  `json:"iconName"`
	BillingAmount      float64 `json:"billingAmount"`
	Currency           string  `json:"currency"`
	CycleUnit          string  `json:"cycleUnit"`
	CycleCount         int64   `json:"cycleCount"`
	StartDate          string  `json:"startDate"`
	TrialEndDate       *string `json:"trialEndDate"`
	NextBillingDate    *string `json:"nextBillingDate"`
	AutoRenew          bool    `json:"autoRenew"`
	Status             string  `json:"status"`
	InitialTotal       float64 `json:"initialTotal"`
	InitialTotalLocked bool    `json:"initialTotalLocked,omitempty"`
	InitialTotalDate   *string `json:"initialTotalDate,omitempty"`
	Category           string  `json:"category"`
	Remarks            string  `json:"remarks"`
	CreatedAt          int64   `json:"createdAt"`
	UpdatedAt          int64   `json:"updatedAt"`
	DeleteDate         *string `json:"deleteDate,omitempty"`
}

type SubscriptionCategory struct {
	ID        int64  `json:"id"`
	SyncID    string `json:"syncId,omitempty"`
	E2EE      string `json:"e2ee,omitempty"`
	Title     string `json:"title"`
	SortOrder int64  `json:"sortOrder"`
	Status    int64  `json:"status"`
	UpdatedAt int64  `json:"updatedAt,omitempty"`
}

type SubscriptionPayment struct {
	ID             int64   `json:"id"`
	SyncID         string  `json:"syncId,omitempty"`
	E2EE           string  `json:"e2ee,omitempty"`
	SubscriptionID int64   `json:"subscriptionId"`
	BillingDate    string  `json:"billingDate"`
	Amount         float64 `json:"amount"`
	Currency       string  `json:"currency"`
	Type           string  `json:"type"`
	PaymentStatus  string  `json:"paymentStatus"`
	Source         string  `json:"source"`
	OccurrenceKey  string  `json:"occurrenceKey,omitempty"`
	Remarks        string  `json:"remarks"`
	CreatedAt      int64   `json:"createdAt"`
	UpdatedAt      int64   `json:"updatedAt,omitempty"`
}

type SubscriptionPriceHistory struct {
	ID             int64   `json:"id"`
	SyncID         string  `json:"syncId,omitempty"`
	E2EE           string  `json:"e2ee,omitempty"`
	SubscriptionID int64   `json:"subscriptionId"`
	Amount         float64 `json:"amount"`
	Currency       string  `json:"currency"`
	EffectiveDate  string  `json:"effectiveDate"`
	Remarks        string  `json:"remarks"`
	CreatedAt      int64   `json:"createdAt"`
	UpdatedAt      int64   `json:"updatedAt,omitempty"`
}

type ReminderRule struct {
	ID              int64  `json:"id"`
	SyncID          string `json:"syncId,omitempty"`
	E2EE            string `json:"e2ee,omitempty"`
	SourceType      string `json:"sourceType"`
	SourceID        int64  `json:"sourceId"`
	EventType       string `json:"eventType"`
	Enabled         bool   `json:"enabled"`
	DaysBefore      int64  `json:"daysBefore"`
	ReminderTime    string `json:"reminderTime"`
	LastScheduledAt *int64 `json:"lastScheduledAt,omitempty"`
	CreatedAt       int64  `json:"createdAt"`
	UpdatedAt       int64  `json:"updatedAt"`
}

const RepaymentSyncCategory = "还贷与信用还款"

type ValueRecord struct {
	ID              int64    `json:"id"`
	SyncID          string   `json:"syncId,omitempty"`
	E2EE            string   `json:"e2ee,omitempty"`
	BillType        string   `json:"billType"`
	Amount          float64  `json:"amount"`
	Type            string   `json:"type"`
	Category        string   `json:"category"`
	Tags            []string `json:"tags"`
	Note            string   `json:"note"`
	ImagePath       string   `json:"imagePath,omitempty"`
	IsAutoSync      bool     `json:"isAutoSync,omitempty"`
	SyncSourceType  string   `json:"syncSourceType,omitempty"`
	SyncAccountID   *int64   `json:"syncAccountId,omitempty"`
	SyncRepaymentID *int64   `json:"syncRepaymentId,omitempty"`
	CreatedAt       int64    `json:"createdAt"`
	UpdatedAt       int64    `json:"updatedAt,omitempty"`
}

type WealthAccount struct {
	ID                 int64   `json:"id"`
	SyncID             string  `json:"syncId,omitempty"`
	E2EE               string  `json:"e2ee,omitempty"`
	Kind               string  `json:"kind"` // "investment" | "credit" | "loan"
	Subtype            string  `json:"subtype"`
	Name               string  `json:"name"`
	Institution        string  `json:"institution"`
	Code               string  `json:"code,omitempty"`
	IconName           string  `json:"iconName"`
	Currency           string  `json:"currency"`
	ExchangeRateToCny  float64 `json:"exchangeRateToCny"`
	Principal          float64 `json:"principal"`
	CurrentValue       float64 `json:"currentValue"`
	AnnualRate         float64 `json:"annualRate"`
	MaturityDate       *string `json:"maturityDate,omitempty"`
	CreditLimit        float64 `json:"creditLimit"`
	UsedBalance        float64 `json:"usedBalance"`
	StatementDay       *int64  `json:"statementDay,omitempty"`
	TotalPrincipal     float64 `json:"totalPrincipal"`
	RemainingPrincipal float64 `json:"remainingPrincipal"`
	RepaymentMethod    string  `json:"repaymentMethod,omitempty"` // "equal_payment" | "equal_principal" | "custom"
	TotalPeriods       int64   `json:"totalPeriods"`
	PaidPeriods        int64   `json:"paidPeriods"`
	MonthlyPayment     float64 `json:"monthlyPayment"`
	StartDate          string  `json:"startDate,omitempty"`
	DueDay             *int64  `json:"dueDay,omitempty"`
	Status             string  `json:"status"` // "active" | "settled" | "archived"
	SortOrder          int64   `json:"sortOrder"`
	Remarks            string  `json:"remarks"`
	CreatedAt          int64   `json:"createdAt"`
	UpdatedAt          int64   `json:"updatedAt"`
	DeleteDate         *string `json:"deleteDate,omitempty"`
}

type WealthRepaymentRecord struct {
	ID                  int64   `json:"id"`
	SyncID              string  `json:"syncId,omitempty"`
	E2EE                string  `json:"e2ee,omitempty"`
	AccountID           int64   `json:"accountId"`
	AccountKind         string  `json:"accountKind"` // "credit" | "loan"
	AccountName         string  `json:"accountName"`
	Amount              float64 `json:"amount"`
	PrincipalPart       float64 `json:"principalPart"`
	InterestPart        float64 `json:"interestPart"`
	Currency            string  `json:"currency"`
	ExchangeRateToCny   float64 `json:"exchangeRateToCny"`
	OccurredDate        string  `json:"occurredDate"`
	IsPrepayment        bool    `json:"isPrepayment"`
	LinkedValueRecordID int64   `json:"linkedValueRecordId"`
	Note                string  `json:"note"`
	CreatedAt           int64   `json:"createdAt"`
	UpdatedAt           int64   `json:"updatedAt,omitempty"`
}

type MoodLog struct {
	ID         int64  `json:"id"`
	SyncID     string `json:"syncId,omitempty"`
	E2EE       string `json:"e2ee,omitempty"`
	Emoji      string `json:"emoji"`
	Content    string `json:"content"`
	CreatedAt  int64  `json:"createdAt"`
	Type       string `json:"type"`
	IsShredded bool   `json:"isShredded"`
	UpdatedAt  int64  `json:"updatedAt,omitempty"`
}

type TimeSlice struct {
	ID              int64    `json:"id"`
	SyncID          string   `json:"syncId,omitempty"`
	E2EE            string   `json:"e2ee,omitempty"`
	DurationMinutes int64    `json:"durationMinutes"`
	CreatedAt       int64    `json:"createdAt"`
	CategoryType    string   `json:"categoryType"`
	Tags            []string `json:"tags"`
	Note            string   `json:"note"`
	UpdatedAt       int64    `json:"updatedAt,omitempty"`
}

type SeedCoolingItem struct {
	ID            int64    `json:"id"`
	SyncID        string   `json:"syncId,omitempty"`
	E2EE          string   `json:"e2ee,omitempty"`
	Title         string   `json:"title"`
	Price         float64  `json:"price"`
	ImagePath     string   `json:"imagePath,omitempty"`
	ItemURL       string   `json:"itemUrl,omitempty"`
	Channel       string   `json:"channel,omitempty"`
	ReasonTags    []string `json:"reasonTags"`
	CreatedAt     int64    `json:"createdAt"`
	Status        string   `json:"status"`
	CoolingAt     *int64   `json:"coolingAt"`
	DurationHours *float64 `json:"durationHours"`
	TriggerReason string   `json:"triggerReason,omitempty"`
	FinalizedAt   *int64   `json:"finalizedAt"`
	SyncedGoodsID *int64   `json:"syncedGoodsId"`
	Note          string   `json:"note"`
	UpdatedAt     int64    `json:"updatedAt,omitempty"`
}

type BackupSnapshotRecord struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	CreatedAt int64  `json:"createdAt"`
	ItemCount int64  `json:"itemCount"`
	SizeBytes int64  `json:"sizeBytes"`
	SyncCode  string `json:"syncCode"`
}

type PersistedBundle struct {
	Version                  int                        `json:"version"`
	AppName                  string                     `json:"appName"`
	ExportedAt               int64                      `json:"exportedAt"`
	Settings                 map[string]any             `json:"settings"`
	ExchangeRates            map[string]float64         `json:"exchangeRates"`
	Goods                    []GoodsItem                `json:"goods"`
	GoodsUsage               []GoodsUsageRecord         `json:"goodsUsage"`
	GoodsCategories          []GoodsCategory            `json:"goodsCategories"`
	Subscriptions            []SubscriptionItem         `json:"subscriptions"`
	SubscriptionCategories   []SubscriptionCategory     `json:"subscriptionCategories"`
	SubscriptionPayments     []SubscriptionPayment      `json:"subscriptionPayments"`
	SubscriptionPriceHistory []SubscriptionPriceHistory `json:"subscriptionPriceHistory"`
	Reminders                []ReminderRule             `json:"reminders"`
	ValueRecords             []ValueRecord              `json:"valueRecords"`
	WealthAccounts           []WealthAccount            `json:"wealthAccounts"`
	WealthRepayments         []WealthRepaymentRecord    `json:"wealthRepayments"`
	MoodLogs                 []MoodLog                  `json:"moodLogs"`
	TimeSlices               []TimeSlice                `json:"timeSlices"`
	SeedItems                []SeedCoolingItem          `json:"seedItems"`
	WallLayouts              map[string]any             `json:"wallLayouts"`
	E2EESettings             string                     `json:"e2eeSettings,omitempty"`
	BackupSnapshots          []BackupSnapshotRecord     `json:"backupSnapshots"`
	ServerTime               int64                      `json:"serverTime,omitempty"`
	Engine                   string                     `json:"engine,omitempty"`
}

type DeletedRecord struct {
	Table string `json:"table"`
	ID    int64  `json:"id"`
}

type SyncPushRequest struct {
	ClientID                 string                     `json:"clientId,omitempty"`
	Settings                 map[string]any             `json:"settings,omitempty"`
	ExchangeRates            map[string]float64         `json:"exchangeRates,omitempty"`
	WallLayouts              map[string]any             `json:"wallLayouts,omitempty"`
	E2EESettings             string                     `json:"e2eeSettings,omitempty"`
	Goods                    []GoodsItem                `json:"goods,omitempty"`
	GoodsUsage               []GoodsUsageRecord         `json:"goodsUsage,omitempty"`
	GoodsCategories          []GoodsCategory            `json:"goodsCategories,omitempty"`
	Subscriptions            []SubscriptionItem         `json:"subscriptions,omitempty"`
	SubscriptionCategories   []SubscriptionCategory     `json:"subscriptionCategories,omitempty"`
	SubscriptionPayments     []SubscriptionPayment      `json:"subscriptionPayments,omitempty"`
	SubscriptionPriceHistory []SubscriptionPriceHistory `json:"subscriptionPriceHistory,omitempty"`
	Reminders                []ReminderRule             `json:"reminders,omitempty"`
	ValueRecords             []ValueRecord              `json:"valueRecords,omitempty"`
	WealthAccounts           []WealthAccount            `json:"wealthAccounts,omitempty"`
	WealthRepayments         []WealthRepaymentRecord    `json:"wealthRepayments,omitempty"`
	MoodLogs                 []MoodLog                  `json:"moodLogs,omitempty"`
	TimeSlices               []TimeSlice                `json:"timeSlices,omitempty"`
	SeedItems                []SeedCoolingItem          `json:"seedItems,omitempty"`
	Deletions                []DeletedRecord            `json:"deletions,omitempty"`
}

type SyncPullResponse struct {
	ServerTime               int64                      `json:"serverTime"`
	Since                    int64                      `json:"since"`
	Settings                 map[string]any             `json:"settings,omitempty"`
	ExchangeRates            map[string]float64         `json:"exchangeRates,omitempty"`
	WallLayouts              map[string]any             `json:"wallLayouts,omitempty"`
	E2EESettings             string                     `json:"e2eeSettings,omitempty"`
	Goods                    []GoodsItem                `json:"goods,omitempty"`
	GoodsUsage               []GoodsUsageRecord         `json:"goodsUsage,omitempty"`
	GoodsCategories          []GoodsCategory            `json:"goodsCategories,omitempty"`
	Subscriptions            []SubscriptionItem         `json:"subscriptions,omitempty"`
	SubscriptionCategories   []SubscriptionCategory     `json:"subscriptionCategories,omitempty"`
	SubscriptionPayments     []SubscriptionPayment      `json:"subscriptionPayments,omitempty"`
	SubscriptionPriceHistory []SubscriptionPriceHistory `json:"subscriptionPriceHistory,omitempty"`
	Reminders                []ReminderRule             `json:"reminders,omitempty"`
	ValueRecords             []ValueRecord              `json:"valueRecords,omitempty"`
	WealthAccounts           []WealthAccount            `json:"wealthAccounts,omitempty"`
	WealthRepayments         []WealthRepaymentRecord    `json:"wealthRepayments,omitempty"`
	MoodLogs                 []MoodLog                  `json:"moodLogs,omitempty"`
	TimeSlices               []TimeSlice                `json:"timeSlices,omitempty"`
	SeedItems                []SeedCoolingItem          `json:"seedItems,omitempty"`
	Deletions                []DeletedRecord            `json:"deletions,omitempty"`
}

type UserAccount struct {
	ID            string `json:"id"`
	Username      string `json:"username"`
	Nickname      string `json:"nickname"`
	Email         string `json:"email,omitempty"`
	EmailVerified bool   `json:"emailVerified"`
	Role          string `json:"role"`   // "user" | "super_admin"
	Status        string `json:"status"` // "active" | "disabled"
	WxOpenID      string `json:"wxOpenId,omitempty"`
	CreatedAt     int64  `json:"createdAt"`
}

type AdminUserSummary struct {
	UserAccount
	UpdatedAt   int64 `json:"updatedAt"`
	GoodsCount  int64 `json:"goodsCount"`
	WealthCount int64 `json:"wealthCount"`
	SubsCount   int64 `json:"subsCount"`
	LedgerCount int64 `json:"ledgerCount"`
}

type SystemConfig struct {
	SiteTitle                string `json:"siteTitle"`
	AllowRegistration        bool   `json:"allowRegistration"`
	AllowPublicWorkspace     bool   `json:"allowPublicWorkspace"`
	RequireEmailVerification bool   `json:"requireEmailVerification"`
	SmtpHost                 string `json:"smtpHost"`
	SmtpPort                 int    `json:"smtpPort"`
	SmtpUser                 string `json:"smtpUser"`
	SmtpPass                 string `json:"smtpPass,omitempty"`
	SmtpPassSet              bool   `json:"smtpPassSet"`
	SmtpFrom                 string `json:"smtpFrom"`
	SmtpFromName             string `json:"smtpFromName"`
	SmtpReplyTo              string `json:"smtpReplyTo"`
	SmtpSSLMode              string `json:"smtpSslMode"` // "ssl" | "starttls" | "none"
	WxAppID                  string `json:"wxAppId"`
	WxSecret                 string `json:"wxSecret,omitempty"`
	WxSecretSet              bool   `json:"wxSecretSet"`
}

type PublicAuthConfig struct {
	SiteTitle                string `json:"siteTitle"`
	AllowRegistration        bool   `json:"allowRegistration"`
	AllowPublicWorkspace     bool   `json:"allowPublicWorkspace"`
	RequireEmailVerification bool   `json:"requireEmailVerification"`
	SmtpConfigured           bool   `json:"smtpConfigured"`
	TrialEnabled             bool   `json:"trialEnabled"`
	TrialUsername            string `json:"trialUsername,omitempty"`
	TrialPassword            string `json:"trialPassword,omitempty"`
}

// EncryptionStatus describes a user's storage encryption scheme.
// Scheme 1 ("server"): transparent server-side AES-256-GCM at rest (default for everyone).
// Scheme 2 ("e2ee"): zero-knowledge end-to-end encryption using envelope keys (DEK wrapped by KEKs).
type EncryptionStatus struct {
	Mode               string `json:"mode"`
	ServerAtRest       string `json:"serverAtRest"`
	KdfSalt            string `json:"kdfSalt,omitempty"`
	KdfIterations      int64  `json:"kdfIterations,omitempty"`
	WrappedDekPass     string `json:"wrappedDekPass,omitempty"`
	WrappedDekRecovery string `json:"wrappedDekRecovery,omitempty"`
	EnabledAt          int64  `json:"enabledAt,omitempty"`
	KeyUpdatedAt       int64  `json:"keyUpdatedAt,omitempty"`
}
