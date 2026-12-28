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
  sourceType: 'goods' | 'subscription';
  sourceId: number;
  eventType: 'warranty' | 'renewal' | 'trial_end';
  enabled: boolean;
  daysBefore: number;
  reminderTime: string; // HH:mm
  lastScheduledAt?: number;
  createdAt: number;
  updatedAt: number;
}

export type ExpensePhilosophyType = 'gui' | 'xu' | 'fou' | 'later';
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
  createdAt: number; // timestamp ms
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
}

export interface BackupSnapshotRecord {
  id: string;
  name: string;
  createdAt: number;
  itemCount: number;
  sizeBytes: number;
  syncCode: string;
}
