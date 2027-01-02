export type CurrencyCode =
  | 'CNY'
  | 'USD'
  | 'EUR'
  | 'JPY'
  | 'HKD'
  | 'GBP'
  | 'TWD'
  | 'KRW'
  | 'AUD'
  | 'CAD'
  | 'SGD'
  | 'CHF';

export interface CurrencyMeta {
  code: CurrencyCode;
  name: string;
  symbol: string;
  defaultRateToCny: number;
}

export interface MoneyItemEntry {
  id: string;
  name: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface GoodsItem {
  id: number;
  name: string;
  price: number;
  currency: CurrencyCode;
  exchangeRateToCny: number; // 1 original currency = X CNY (fixed at record time)
  purchaseDate: string; // YYYY-MM-DD
  dailyAvgPrice?: number | null; // 自定义日均价
  paybackTargetDaily?: number | null; // 目标日均价
  expectedRetirementDate?: string | null; // 目标到期日 (成本规划)
  retirementDate?: string | null; // 退役日期 (null = 服役中)
  resalePrice?: number | null; // 二手出售价格
  warrantyDate?: string | null; // 质保/保质到期日期
  iconName: string; // built-in icon filename, data URL, http URL, or iconify:...
  categoryId: number; // 0 = 未分类
  tags: string[];
  surcharges: MoneyItemEntry[]; // 附加费
  incomes: MoneyItemEntry[]; // 收益项
  useCount?: number | null; // null = 未开启使用次数; >= 0 = 开启
  useTotal?: number | null; // null = 不限总次数; > 0 = 次卡/固定总次数
  favorite: boolean;
  remarks: string;
  sortOrder: number;
  deleteDate?: string | null;
}

export interface GoodsUsageRecord {
  id: number;
  goodsId: number;
  delta: number; // +1, -1, etc.
  occurredAt: number; // timestamp ms
  createdAt: number;
  undoneAt?: number | null; // 撤销时间 (保留痕迹，不重复抵扣)
  archived: boolean;
  note?: string;
}

export interface GoodsCategory {
  id: number;
  title: string;
  sortOrder: number;
  status: number; // 1 = active
  iconName: string;
}

export type SubscriptionCycleUnit = 'day' | 'week' | 'month' | 'year' | 'lifetime';
export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export interface SubscriptionItem {
  id: number;
  name: string;
  iconName: string;
  billingAmount: number;
  currency: CurrencyCode;
  cycleUnit: SubscriptionCycleUnit;
  cycleCount: number; // 每隔 N 个周期 (lifetime 时为 1)
  startDate: string; // YYYY-MM-DD
  trialEndDate?: string | null;
  nextBillingDate?: string | null;
  autoRenew: boolean;
  status: SubscriptionStatus;
  initialTotal: number; // 历史初始累计
  initialTotalLocked?: boolean; // 手动校准后不再自动覆盖
  initialTotalDate?: string | null;
  category: string;
  remarks: string;
  createdAt: number;
  updatedAt: number;
  deleteDate?: string | null;
}

export interface SubscriptionCategory {
  id: number;
  title: string;
  sortOrder: number;
  status: number; // 1 = visible, 0 = hidden
}

export type PaymentType = 'charge' | 'refund';
export type PaymentStatus = 'paid' | 'pending' | 'skipped' | 'failed';

export interface SubscriptionPayment {
  id: number;
  subscriptionId: number;
  billingDate: string; // YYYY-MM-DD
  amount: number;
  currency: CurrencyCode;
  type: PaymentType;
  paymentStatus: PaymentStatus;
  source: 'automatic' | 'manual';
  occurrenceKey?: string;
  remarks: string;
  createdAt: number;
}

export interface SubscriptionPriceHistory {
  id: number;
  subscriptionId: number;
  amount: number;
  currency: CurrencyCode;
  effectiveDate: string;
  remarks: string;
  createdAt: number;
}

export interface ReminderRule {
  id: number;
  sourceType: 'goods' | 'subscription' | 'wealth';
  sourceId: number;
  eventType: 'warranty' | 'renewal' | 'trial_end' | 'credit_due' | 'loan_due' | 'wealth_maturity';
  enabled: boolean;
  daysBefore: number;
  reminderTime: string; // HH:mm
  lastScheduledAt?: number;
  createdAt: number;
  updatedAt: number;
}

export const REPAYMENT_SYNC_CATEGORY = '还贷与信用还款';

export const PRESET_EXPENSE_CATEGORIES = [
  '餐饮三餐',
  '居住房租',
  '通勤交通',
  '书籍学习',
  '运动健康',
  '数码办公',
  '冲动网购',
];

export const PRESET_INCOME_CATEGORIES = [
  '主业薪资',
  '股息理财',
  '兼职副业',
  '稿费咨询',
  '红包礼金',
  '退税补贴',
];

export type LedgerRepaymentFilter = 'exclude_repay' | 'include_repay' | 'only_repay';

export type ExpensePhilosophyType = 'gui' | 'xu' | 'fou' | 'later' | 'repay';
export type IncomePhilosophyType = 'core' | 'sleep' | 'luck' | 'later';
export type ValuePhilosophyType = ExpensePhilosophyType | IncomePhilosophyType;

export interface ValueRecord {
  id: number;
  billType: '支出' | '收入';
  amount: number;
  type: ValuePhilosophyType;
  category: string;
  tags: string[];
  note: string;
  imagePath?: string;
  isAutoSync?: boolean;
  syncSourceType?: 'credit_repayment' | 'loan_repayment' | string;
  syncAccountId?: number | null;
  syncRepaymentId?: number | null;
  createdAt: number; // timestamp ms
}

export type WealthAccountKind = 'investment' | 'credit' | 'loan';
export type LoanRepaymentMethod = 'equal_payment' | 'equal_principal' | 'custom';
export type WealthAccountStatus = 'active' | 'settled' | 'archived';

export interface WealthAccount {
  id: number;
  kind: WealthAccountKind;
  subtype: string; // 基金/ETF, 股票/权益, 活期/货币, 定期/国债, 银行信用卡, 消费信用分期, 房贷按揭, 车贷, 消费贷/其他
  name: string;
  institution: string;
  code?: string;
  iconName: string;
  currency: CurrencyCode;
  exchangeRateToCny: number;
  // Investment fields
  principal: number; // 投入本金
  currentValue: number; // 当前总市值/余额
  annualRate: number; // 参考年化收益率 / 贷款年利率 (%)
  maturityDate?: string | null; // 到期日 YYYY-MM-DD
  // Credit fields
  creditLimit: number; // 授信总额度
  usedBalance: number; // 当前已用待还余额
  statementDay?: number | null; // 每月账单日 1-31
  // Loan fields
  totalPrincipal: number; // 贷款原始本金
  remainingPrincipal: number; // 当前剩余待还本金
  repaymentMethod?: LoanRepaymentMethod;
  totalPeriods: number;
  paidPeriods: number;
  monthlyPayment: number; // 预计每期应还额
  startDate?: string;
  dueDay?: number | null; // 每月还款扣款日 1-31 (信用与贷款共用)
  // Common
  status: WealthAccountStatus;
  sortOrder: number;
  remarks: string;
  createdAt: number;
  updatedAt: number;
  deleteDate?: string | null;
}

export interface WealthRepaymentRecord {
  id: number;
  accountId: number;
  accountKind: 'credit' | 'loan';
  accountName: string;
  amount: number; // 原币本期实还总额 (= principalPart + interestPart)
  principalPart: number; // 抵扣本金/账单额
  interestPart: number; // 利息/手续费
  currency: CurrencyCode;
  exchangeRateToCny: number;
  occurredDate: string; // YYYY-MM-DD
  isPrepayment: boolean; // 是否提前还本
  linkedValueRecordId: number; // 自动同步生成的价值账本支出 ID
  note: string;
  createdAt: number;
}

export interface MoodLog {
  id: number;
  emoji: string;
  content: string;
  createdAt: number;
  type: 'keep' | 'shred'; // keep: 珍藏心底, shred: 粉碎封存
  isShredded: boolean;
}

export interface TimeSlice {
  id: number;
  durationMinutes: number;
  createdAt: number;
  categoryType: 'gui' | 'xu' | 'fou'; // 值:投资/成长, 需:生存/恢复, 耗:虚度/消耗
  tags: string[];
  note: string;
}

export type SeedItemStatus = 'active' | 'cooling' | 'purchased' | 'rejected' | 'deleted';

export interface SeedCoolingItem {
  id: number;
  title: string;
  price: number;
  imagePath?: string;
  itemUrl?: string;
  channel?: string;
  reasonTags: string[]; // 心动理由
  createdAt: number;
  status: SeedItemStatus;
  coolingAt?: number | null; // 开始冷静时间戳
  durationHours?: number | null; // 3, 24, 72, 168...
  triggerReason?: string; // 冲动来源
  finalizedAt?: number | null;
  syncedGoodsId?: number | null; // 已同步到物品资产 ID
  note: string;
}

export interface WallItemPlacement {
  goodsId: number;
  x: number; // percentage 5..90
  y: number; // percentage 8..88
  scale: number; // 0.5..2.0
  rotation: number; // -45..45 deg
  zIndex: number;
}

export interface WallLayoutConfig {
  title: string;
  bgStyle: 'warm-paper' | 'minimal-white' | 'warm-gray' | 'deep-ink' | 'morandi-sage' | 'grid-note';
  showNames: boolean;
  showPrices: boolean;
  placements: Record<number, WallItemPlacement>;
}

export type GoodsViewMode = 'list' | 'grid2' | 'grid3' | 'gallery' | 'companion';

export type AccentThemeId = 'inkwell' | 'vermilion' | 'forest' | 'morandi' | 'ocean' | 'custom';

export interface WorkbenchSettings {
  themeMode: 'system' | 'light' | 'dark';
  accentTheme: AccentThemeId;
  customAccentHex: string;
  baseCurrency: CurrencyCode;
  includeRetiredInTotal: boolean; // 退役资产计入核算
  calculateWithDepreciation: boolean; // 以折旧价计算 (扣除出售价)
  showGoodsIcon: boolean; // 显示物品图标
  showPurchaseDate: boolean; // 列表显示购买年月日
  showWarrantyCountdown: boolean; // 显示保修日倒计时
  formatDaysAsYMD: boolean; // 天数格式化 年月日
  globalReminderEnabled: boolean; // 提醒总开关
  backupReminderDays: number; // 未备份提醒间隔天数 (0 = 关闭)
  lastBackupAt?: number | null;
  defaultGoodsView: GoodsViewMode;
  userNickname: string;
  points: number;
  completedMissions: string[];
  aiApiEndpoint: string;
  aiApiKey: string;
  aiModelName: string;
  customExpenseCategories?: string[];
  customIncomeCategories?: string[];
  dismissedLedgerCategories?: string[];
}

export interface BackupSnapshotRecord {
  id: string;
  name: string;
  createdAt: number;
  itemCount: number;
  sizeBytes: number;
  syncCode: string;
}
