package db

import (
	"time"

	"github.com/Geophysicists/Aiji/internal/models"
)

func daysOffsetISO(days int) string {
	return time.Now().AddDate(0, 0, days).Format("2006-01-02")
}

func f64Ptr(v float64) *float64 { return &v }
func i64Ptr(v int64) *int64     { return &v }
func strPtr(v string) *string   { return &v }

func defaultExchangeRates() map[string]float64 {
	return map[string]float64{
		"CNY": 1,
		"USD": 7.24,
		"EUR": 7.82,
		"HKD": 0.93,
		"JPY": 0.048,
		"GBP": 9.15,
		"TWD": 0.225,
		"SGD": 5.38,
		"AUD": 4.72,
		"CAD": 5.18,
		"KRW": 0.0052,
		"CHF": 8.19,
	}
}

func defaultGoodsCategories() []models.GoodsCategory {
	return []models.GoodsCategory{
		{ID: 1, Title: "数码", SortOrder: 1, Status: 1, IconName: "digital_1.png"},
		{ID: 2, Title: "家电", SortOrder: 2, Status: 1, IconName: "dianqi_1.png"},
		{ID: 3, Title: "家具", SortOrder: 3, Status: 1, IconName: "furniture_1.png"},
		{ID: 4, Title: "服饰", SortOrder: 4, Status: 1, IconName: "clothing_1.png"},
		{ID: 5, Title: "交通", SortOrder: 5, Status: 1, IconName: "traffic_1.png"},
		{ID: 6, Title: "运动", SortOrder: 6, Status: 1, IconName: "sports_1.png"},
		{ID: 7, Title: "美妆个护", SortOrder: 7, Status: 1, IconName: "cosmetic_1.png"},
		{ID: 8, Title: "影音乐器", SortOrder: 8, Status: 1, IconName: "instruments_1.png"},
	}
}

func defaultSubCategories() []models.SubscriptionCategory {
	titles := []string{"AI 服务", "办公效率", "开发工具", "影音娱乐", "音乐音频", "云存储", "云服务", "学习教育", "健康运动", "生活会员", "其他"}
	out := make([]models.SubscriptionCategory, 0, len(titles))
	for i, t := range titles {
		out = append(out, models.SubscriptionCategory{
			ID:        int64(i + 1),
			Title:     t,
			SortOrder: int64(i + 1),
			Status:    1,
		})
	}
	return out
}

func defaultSettings(nickname string) map[string]any {
	return map[string]any{
		"themeMode":                 "light",
		"accentTheme":               "inkwell",
		"customAccentHex":           "#C84B31",
		"baseCurrency":              "CNY",
		"includeRetiredInTotal":     false,
		"calculateWithDepreciation": true,
		"showGoodsIcon":             true,
		"showPurchaseDate":          true,
		"showWarrantyCountdown":     true,
		"formatDaysAsYMD":           false,
		"globalReminderEnabled":     true,
		"backupReminderDays":        14,
		"lastBackupAt":              nil,
		"defaultGoodsView":          "list",
		"userNickname":              nickname,
		"points":                    380,
		"completedMissions":         []string{"first_goods", "first_sub", "first_value"},
		"aiApiEndpoint":             "",
		"aiApiKey":                  "",
		"aiModelName":               "gpt-4o-mini",
	}
}

func BuildCleanUserBundle(nickname string) models.PersistedBundle {
	return models.PersistedBundle{
		Version:                2,
		AppName:                "Ai 记 (Aiji)",
		ExportedAt:             time.Now().UnixMilli(),
		Settings:               defaultSettings(nickname),
		ExchangeRates:          defaultExchangeRates(),
		GoodsCategories:        defaultGoodsCategories(),
		SubscriptionCategories: defaultSubCategories(),
		Goods:                  []models.GoodsItem{},
		GoodsUsage:             []models.GoodsUsageRecord{},
		Subscriptions:          []models.SubscriptionItem{},
		SubscriptionPayments:   []models.SubscriptionPayment{},
		WealthAccounts:         []models.WealthAccount{},
		WealthRepayments:       []models.WealthRepaymentRecord{},
		WallLayouts: map[string]any{
			"all": map[string]any{
				"title":      "我的长期主义私藏置物墙",
				"bgStyle":    "warm-paper",
				"showNames":  true,
				"showPrices": true,
				"placements": map[string]any{},
			},
		},
	}
}

func starterWealthSeed(now int64) ([]models.WealthAccount, []models.WealthRepaymentRecord, models.ValueRecord, []models.ReminderRule) {
	dayMs := int64(86400000)
	accounts := []models.WealthAccount{
		{
			ID: 901, Kind: "investment", Subtype: "基金/ETF", Name: "沪深300与纳指ETF定投组合",
			Institution: "招商证券", Code: "510300 / 513100", IconName: "basic_15.png",
			Currency: "CNY", ExchangeRateToCny: 1, Principal: 120000, CurrentValue: 136850,
			AnnualRate: 8.6, StartDate: daysOffsetISO(-420), Status: "active", SortOrder: 1,
			Remarks: "每月发薪日自动定投宽基指数，长期复利核心仓位。", CreatedAt: now - dayMs*420, UpdatedAt: now,
		},
		{
			ID: 902, Kind: "investment", Subtype: "活期/货币", Name: "招行朝朝宝应急备用金",
			Institution: "招商银行", Code: "尾号 6628", IconName: "basic_8.png",
			Currency: "CNY", ExchangeRateToCny: 1, Principal: 50000, CurrentValue: 51120,
			AnnualRate: 1.85, MaturityDate: strPtr(daysOffsetISO(25)), StartDate: daysOffsetISO(-365),
			Status: "active", SortOrder: 2, Remarks: "6 个月生活应急流动性资金池，随取随用。",
			CreatedAt: now - dayMs*365, UpdatedAt: now,
		},
		{
			ID: 903, Kind: "credit", Subtype: "银行信用卡", Name: "招商银行全币种白金卡",
			Institution: "招商银行", Code: "尾号 8821", IconName: "basic_12.png",
			Currency: "CNY", ExchangeRateToCny: 1, CreditLimit: 60000, UsedBalance: 4680,
			StatementDay: i64Ptr(5), DueDay: i64Ptr(23), Status: "active", SortOrder: 3,
			Remarks: "日常餐饮、数字订阅与差旅主力信用卡，每月 23 日还款。", CreatedAt: now - dayMs*300, UpdatedAt: now,
		},
		{
			ID: 904, Kind: "loan", Subtype: "房贷按揭", Name: "首套住房商业按揭贷款",
			Institution: "建设银行", Code: "LPR-30BP", IconName: "furniture_1.png",
			Currency: "CNY", ExchangeRateToCny: 1, AnnualRate: 3.35,
			TotalPrincipal: 1200000, RemainingPrincipal: 1068500, RepaymentMethod: "equal_payment",
			TotalPeriods: 360, PaidPeriods: 42, MonthlyPayment: 5288.50,
			StartDate: daysOffsetISO(-1260), DueDay: i64Ptr(15), Status: "active", SortOrder: 4,
			Remarks:   "30 年期等额本息按揭，每月 15 日扣款，支持记录月供或提前还本并自动同步账本。",
			CreatedAt: now - dayMs*600, UpdatedAt: now,
		},
	}

	repayments := []models.WealthRepaymentRecord{
		{
			ID: 951, AccountID: 904, AccountKind: "loan", AccountName: "首套住房商业按揭贷款",
			Amount: 5288.50, PrincipalPart: 2305.60, InterestPart: 2982.90,
			Currency: "CNY", ExchangeRateToCny: 1, OccurredDate: daysOffsetISO(-7),
			IsPrepayment: false, LinkedValueRecordID: 508,
			Note:      "本月第 42 期房贷按揭扣款（本金 ¥2305.60 + 利息 ¥2982.90）",
			CreatedAt: now - dayMs*7, UpdatedAt: now - dayMs*7,
		},
	}

	syncedVal := models.ValueRecord{
		ID: 508, BillType: "支出", Amount: 5288.50, Type: "repay", Category: models.RepaymentSyncCategory,
		Tags:       []string{"房贷按揭", "自动同步"},
		Note:       "[财富账户自动同步] 首套住房商业按揭贷款 · 本金 ¥2305.60 + 利息 ¥2982.90",
		IsAutoSync: true, SyncSourceType: "loan_repayment", SyncAccountID: i64Ptr(904), SyncRepaymentID: i64Ptr(951),
		CreatedAt: now - dayMs*7, UpdatedAt: now - dayMs*7,
	}

	rems := []models.ReminderRule{
		{ID: 404, SourceType: "wealth", SourceID: 903, EventType: "credit_due", Enabled: true, DaysBefore: 3, ReminderTime: "09:30", CreatedAt: now - dayMs*30, UpdatedAt: now},
		{ID: 405, SourceType: "wealth", SourceID: 904, EventType: "loan_due", Enabled: true, DaysBefore: 3, ReminderTime: "09:00", CreatedAt: now - dayMs*30, UpdatedAt: now},
	}

	return accounts, repayments, syncedVal, rems
}

func BuildStarterWealthUpgradeDelta() models.SyncPushRequest {
	now := time.Now().UnixMilli()
	accounts, repayments, syncedVal, rems := starterWealthSeed(now)
	return models.SyncPushRequest{
		WealthAccounts:   accounts,
		WealthRepayments: repayments,
		ValueRecords:     []models.ValueRecord{syncedVal},
		Reminders:        rems,
	}
}

func BuildStarterSeedBundle() models.PersistedBundle {
	now := time.Now().UnixMilli()
	dayMs := int64(86400000)
	wealthAccounts, wealthRepayments, syncedVal, wealthRems := starterWealthSeed(now)

	baseRems := []models.ReminderRule{
		{ID: 401, SourceType: "goods", SourceID: 102, EventType: "warranty", Enabled: true, DaysBefore: 14, ReminderTime: "09:30", CreatedAt: now - dayMs*30, UpdatedAt: now},
		{ID: 402, SourceType: "subscription", SourceID: 204, EventType: "trial_end", Enabled: true, DaysBefore: 2, ReminderTime: "10:00", CreatedAt: now - dayMs*9, UpdatedAt: now},
		{ID: 403, SourceType: "subscription", SourceID: 201, EventType: "renewal", Enabled: true, DaysBefore: 3, ReminderTime: "09:00", CreatedAt: now - dayMs*60, UpdatedAt: now},
	}
	baseRems = append(baseRems, wealthRems...)

	return models.PersistedBundle{
		Version:                2,
		AppName:                "Ai 记 (Aiji)",
		ExportedAt:             now,
		Settings:               defaultSettings("长期主义记录者"),
		ExchangeRates:          defaultExchangeRates(),
		GoodsCategories:        defaultGoodsCategories(),
		SubscriptionCategories: defaultSubCategories(),
		Goods: []models.GoodsItem{
			{
				ID: 101, Name: `工作主力 MacBook Pro 14"`, Price: 14999, Currency: "CNY", ExchangeRateToCny: 1,
				PurchaseDate: daysOffsetISO(-420), PaybackTargetDaily: f64Ptr(30), WarrantyDate: strPtr(daysOffsetISO(310)),
				IconName: "basic_1.png", CategoryID: 1, Tags: []string{"生产力", "桌面主力", "高频"},
				Surcharges: []models.MoneyItemEntry{{ID: "s1", Name: "AppleCare+ 延保", Amount: 1999, Date: daysOffsetISO(-418), Note: "三年官方保障"}},
				Incomes:    []models.MoneyItemEntry{{ID: "i1", Name: "独立开发稿费回血", Amount: 3200, Date: daysOffsetISO(-120), Note: "副业产出抵扣"}},
				UseCount:   i64Ptr(385), Favorite: true, Remarks: "M系列芯片 32G+1T，每天写代码与设计的核心生产力设备。", SortOrder: 1,
			},
			{
				ID: 102, Name: "Sony WH-1000XM5 降噪耳机", Price: 1980, Currency: "CNY", ExchangeRateToCny: 1,
				PurchaseDate: daysOffsetISO(-315), PaybackTargetDaily: f64Ptr(6.5), WarrantyDate: strPtr(daysOffsetISO(50)),
				IconName: "digital_12.png", CategoryID: 1, Tags: []string{"通勤", "专注", "出差"},
				Surcharges: []models.MoneyItemEntry{}, Incomes: []models.MoneyItemEntry{},
				UseCount: i64Ptr(240), Favorite: true, Remarks: "地铁通勤与咖啡馆办公神器，已顺利达成目标日均价！", SortOrder: 2,
			},
			{
				ID: 103, Name: "Herman Miller 人体工学椅", Price: 7600, Currency: "CNY", ExchangeRateToCny: 1,
				PurchaseDate: daysOffsetISO(-540), PaybackTargetDaily: f64Ptr(10), ExpectedRetirementDate: strPtr(daysOffsetISO(1285)),
				WarrantyDate: strPtr(daysOffsetISO(3110)), IconName: "furniture_3.png", CategoryID: 3,
				Tags: []string{"护腰", "书房", "长期投资"}, Surcharges: []models.MoneyItemEntry{}, Incomes: []models.MoneyItemEntry{},
				Favorite: true, Remarks: "12年质保，按5年目标到期日规划日均极低。", SortOrder: 3,
			},
			{
				ID: 104, Name: "普拉提私教 12 次卡", Price: 2880, Currency: "CNY", ExchangeRateToCny: 1,
				PurchaseDate: daysOffsetISO(-65), WarrantyDate: strPtr(daysOffsetISO(115)),
				IconName: "sports_2.png", CategoryID: 6, Tags: []string{"次卡", "健康"},
				Surcharges: []models.MoneyItemEntry{}, Incomes: []models.MoneyItemEntry{},
				UseCount: i64Ptr(5), UseTotal: i64Ptr(12), Favorite: false, Remarks: "开启总次数模式，单次固定 240 元，还剩 7 次。", SortOrder: 4,
			},
			{
				ID: 105, Name: "Ricoh GR IIIx 街拍相机 (日版)", Price: 158000, Currency: "JPY", ExchangeRateToCny: 0.0485,
				PurchaseDate: daysOffsetISO(-190), PaybackTargetDaily: f64Ptr(1200), WarrantyDate: strPtr(daysOffsetISO(175)),
				IconName: "digital_8.png", CategoryID: 1, Tags: []string{"摄影", "随身", "海淘"},
				Surcharges: []models.MoneyItemEntry{{ID: "s2", Name: "原装电池与指柄", Amount: 11000, Date: daysOffsetISO(-188)}},
				Incomes:    []models.MoneyItemEntry{}, UseCount: i64Ptr(46), Favorite: true,
				Remarks: "东京旅行购入，原币日元记录并锁定购入汇率 0.0485。", SortOrder: 5,
			},
			{
				ID: 106, Name: "冲锋衣硬壳外套", Price: 1650, Currency: "CNY", ExchangeRateToCny: 1,
				PurchaseDate: daysOffsetISO(-230), PaybackTargetDaily: f64Ptr(8),
				IconName: "clothing_1.png", CategoryID: 4, Tags: []string{"户外", "通勤", "秋冬"},
				Surcharges: []models.MoneyItemEntry{}, Incomes: []models.MoneyItemEntry{},
				UseCount: i64Ptr(38), Remarks: "防风防雨，秋冬穿着率很高。", SortOrder: 6,
			},
			{
				ID: 107, Name: "iPad Air 4 (已出二手退役)", Price: 4399, Currency: "CNY", ExchangeRateToCny: 1,
				PurchaseDate: daysOffsetISO(-980), PaybackTargetDaily: f64Ptr(5),
				RetirementDate: strPtr(daysOffsetISO(-95)), ResalePrice: f64Ptr(1850),
				IconName: "digital_1.png", CategoryID: 1, Tags: []string{"已出二手", "平板"},
				Surcharges: []models.MoneyItemEntry{}, Incomes: []models.MoneyItemEntry{},
				UseCount: i64Ptr(310), Remarks: "陪伴两年多后 1850 元回血退役，折旧日均不到 3 元。", SortOrder: 7,
			},
		},
		GoodsUsage: []models.GoodsUsageRecord{
			{ID: 1, GoodsID: 104, Delta: 1, OccurredAt: now - dayMs*21, CreatedAt: now - dayMs*21, Note: "周末私教课"},
			{ID: 2, GoodsID: 104, Delta: 1, OccurredAt: now - dayMs*14, CreatedAt: now - dayMs*14, UndoneAt: i64Ptr(now - dayMs*14 + 60000), Note: "误触打卡（已撤销示范）"},
			{ID: 3, GoodsID: 102, Delta: 1, OccurredAt: now - 3600000*5, CreatedAt: now - 3600000*5, Note: "早高峰通勤专注"},
		},
		Subscriptions: []models.SubscriptionItem{
			{
				ID: 201, Name: "ChatGPT Plus", IconName: "basic_19.png", BillingAmount: 20, Currency: "USD",
				CycleUnit: "month", CycleCount: 1, StartDate: daysOffsetISO(-240), NextBillingDate: strPtr(daysOffsetISO(6)),
				AutoRenew: true, Status: "active", InitialTotal: 140, InitialTotalLocked: true,
				Category: "AI 服务", Remarks: "日常代码审查与方案推演主力助手", CreatedAt: now - dayMs*240, UpdatedAt: now,
			},
			{
				ID: 202, Name: "iCloud+ 200GB 家庭共享", IconName: "digital_37.png", BillingAmount: 21, Currency: "CNY",
				CycleUnit: "month", CycleCount: 1, StartDate: daysOffsetISO(-510), NextBillingDate: strPtr(daysOffsetISO(12)),
				AutoRenew: true, Status: "active", InitialTotal: 336,
				Category: "云存储", Remarks: "全家相册与设备云备份刚需", CreatedAt: now - dayMs*510, UpdatedAt: now,
			},
			{
				ID: 203, Name: "Apple Music 年度订阅", IconName: "instruments_13.png", BillingAmount: 110, Currency: "CNY",
				CycleUnit: "year", CycleCount: 1, StartDate: daysOffsetISO(-160), NextBillingDate: strPtr(daysOffsetISO(205)),
				AutoRenew: true, Status: "active", InitialTotal: 110, InitialTotalLocked: true,
				Category: "音乐音频", Remarks: "年付折合每月仅 9.17 元", CreatedAt: now - dayMs*160, UpdatedAt: now,
			},
			{
				ID: 204, Name: "Notion AI 试用体验", IconName: "art_10.png", BillingAmount: 10, Currency: "USD",
				CycleUnit: "month", CycleCount: 1, StartDate: daysOffsetISO(-9), TrialEndDate: strPtr(daysOffsetISO(5)),
				NextBillingDate: strPtr(daysOffsetISO(5)), AutoRenew: true, Status: "active", InitialTotal: 0, InitialTotalLocked: true,
				Category: "办公效率", Remarks: "14天试用期内评估是否留用", CreatedAt: now - dayMs*9, UpdatedAt: now,
			},
			{
				ID: 205, Name: "Things 3 全平台买断套装", IconName: "tools_1.png", BillingAmount: 488, Currency: "CNY",
				CycleUnit: "lifetime", CycleCount: 1, StartDate: daysOffsetISO(-390),
				AutoRenew: false, Status: "active", InitialTotal: 488, InitialTotalLocked: true,
				Category: "办公效率", Remarks: "永久买断代表作，只计入一次累计投入", CreatedAt: now - dayMs*390, UpdatedAt: now,
			},
		},
		SubscriptionPayments: []models.SubscriptionPayment{
			{ID: 301, SubscriptionID: 201, BillingDate: daysOffsetISO(-24), Amount: 20, Currency: "USD", Type: "charge", PaymentStatus: "paid", Source: "automatic", Remarks: "上月账期已确认扣费", CreatedAt: now - dayMs*24},
			{ID: 302, SubscriptionID: 202, BillingDate: daysOffsetISO(-18), Amount: 21, Currency: "CNY", Type: "charge", PaymentStatus: "paid", Source: "automatic", Remarks: "微信代扣已支付", CreatedAt: now - dayMs*18},
			{ID: 303, SubscriptionID: 201, BillingDate: daysOffsetISO(0), Amount: 20, Currency: "USD", Type: "charge", PaymentStatus: "pending", Source: "automatic", Remarks: "待核对信用卡账单确认支付", CreatedAt: now - 3600000},
		},
		SubscriptionPriceHistory: []models.SubscriptionPriceHistory{
			{ID: 1, SubscriptionID: 203, Amount: 100, Currency: "CNY", EffectiveDate: daysOffsetISO(-525), Remarks: "早期首年优惠价", CreatedAt: now - dayMs*525},
			{ID: 2, SubscriptionID: 203, Amount: 110, Currency: "CNY", EffectiveDate: daysOffsetISO(-160), Remarks: "标准年付价格", CreatedAt: now - dayMs*160},
		},
		Reminders: baseRems,
		ValueRecords: []models.ValueRecord{
			{ID: 501, BillType: "支出", Amount: 168, Type: "gui", Category: "书籍学习", Tags: []string{"架构", "深度学习"}, Note: "购入两本系统架构技术专著", CreatedAt: now - 3600000*6},
			{ID: 502, BillType: "支出", Amount: 46.5, Type: "xu", Category: "餐饮三餐", Tags: []string{"工作日午餐"}, Note: "轻食沙拉与黑咖啡", CreatedAt: now - 3600000*26},
			{ID: 503, BillType: "支出", Amount: 129, Type: "fou", Category: "冲动网购", Tags: []string{"直播间凑单"}, Note: "深夜刷直播买的桌面摆件", CreatedAt: now - dayMs*3},
			{ID: 504, BillType: "支出", Amount: 3200, Type: "xu", Category: "居住房租", Tags: []string{"固定开支"}, Note: "本月公寓租金与水电分摊", CreatedAt: now - dayMs*8},
			{ID: 505, BillType: "收入", Amount: 18500, Type: "core", Category: "主业薪资", Tags: []string{"月度工资"}, Note: "税后主业劳动收入", CreatedAt: now - dayMs*10},
			{ID: 506, BillType: "收入", Amount: 1420, Type: "sleep", Category: "股息理财", Tags: []string{"红利ETF"}, Note: "季度红利分红与插件版税", CreatedAt: now - dayMs*5},
			{ID: 507, BillType: "收入", Amount: 500, Type: "luck", Category: "红包礼金", Tags: []string{"征文奖"}, Note: "技术社区征文奖金", CreatedAt: now - dayMs*2},
			syncedVal,
		},
		WealthAccounts:   wealthAccounts,
		WealthRepayments: wealthRepayments,
		MoodLogs: []models.MoodLog{
			{ID: 601, Emoji: "🌿", Content: "把书桌彻底断舍离了一遍，只留下每天真正高频触摸的器物，内心格外澄澈。", CreatedAt: now - 3600000*4, Type: "keep", IsShredded: false},
			{ID: 602, Emoji: "🌧️", Content: "下午临时插进来三个冗长的对齐会，打断了原本的重构节奏，粉碎掉翻篇！", CreatedAt: now - dayMs, Type: "shred", IsShredded: true},
		},
		TimeSlices: []models.TimeSlice{
			{ID: 701, DurationMinutes: 120, CreatedAt: now - 3600000*3, CategoryType: "gui", Tags: []string{"💻 工作", "深度编码"}, Note: "完成双引擎数据库与多端增量同步模块"},
			{ID: 702, DurationMinutes: 45, CreatedAt: now - 3600000*7, CategoryType: "xu", Tags: []string{"🍲 吃饭", "午间散步"}, Note: "午餐加晒太阳恢复精力"},
			{ID: 703, DurationMinutes: 50, CreatedAt: now - dayMs, CategoryType: "fou", Tags: []string{"短视频"}, Note: "睡前无意识刷测评视频"},
		},
		SeedItems: []models.SeedCoolingItem{
			{
				ID: 801, Title: "Apple Studio Display 27寸 5K 显示器", Price: 11499, ImagePath: "digital_38.png",
				ItemURL: "https://www.apple.com.cn/studio-display/", Channel: "Apple 官网", ReasonTags: []string{"😍 颜值高", "💻 生产力升级"},
				CreatedAt: now - 3600000*16, Status: "cooling", CoolingAt: i64Ptr(now - 3600000*16), DurationHours: f64Ptr(72),
				TriggerReason: "🌃 深夜上头", Note: "强制冷静 72 小时看看是不是伪需求。",
			},
			{
				ID: 802, Title: "咖啡半自动意式浓缩机", Price: 3680, ImagePath: "kitchen_1.png",
				Channel: "京东自营", ReasonTags: []string{"💓 心动", "📉 等降价"}, CreatedAt: now - dayMs*6, Status: "active",
				Note: "先放种草清单观察一个月频次。",
			},
			{
				ID: 803, Title: "限量联名机械键盘套件", Price: 1899, ImagePath: "digital_46.png",
				Channel: "淘宝", ReasonTags: []string{"😍 颜值高"}, CreatedAt: now - dayMs*15, Status: "rejected",
				CoolingAt: i64Ptr(now - dayMs*15), DurationHours: f64Ptr(24), TriggerReason: "💸 限时打折", FinalizedAt: i64Ptr(now - dayMs*13),
				Note: "冷静后发现已有两把主力键盘，果断拔草省下 1899 元！",
			},
		},
		WallLayouts: map[string]any{
			"all": map[string]any{
				"title":      "我的长期主义桌面与随身私藏",
				"bgStyle":    "warm-paper",
				"showNames":  true,
				"showPrices": true,
				"placements": map[string]any{
					"101": map[string]any{"goodsId": 101, "x": 18, "y": 32, "scale": 1.2, "rotation": -3, "zIndex": 3},
					"102": map[string]any{"goodsId": 102, "x": 42, "y": 28, "scale": 1.05, "rotation": 4, "zIndex": 4},
					"103": map[string]any{"goodsId": 103, "x": 66, "y": 32, "scale": 1.15, "rotation": -2, "zIndex": 2},
					"104": map[string]any{"goodsId": 104, "x": 86, "y": 34, "scale": 0.95, "rotation": 3, "zIndex": 2},
					"105": map[string]any{"goodsId": 105, "x": 26, "y": 68, "scale": 1.08, "rotation": 4, "zIndex": 5},
					"106": map[string]any{"goodsId": 106, "x": 54, "y": 68, "scale": 1.0, "rotation": -3, "zIndex": 1},
					"107": map[string]any{"goodsId": 107, "x": 79, "y": 68, "scale": 0.96, "rotation": 2, "zIndex": 1},
				},
			},
		},
	}
}
