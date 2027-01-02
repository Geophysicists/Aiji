import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  BackupSnapshotRecord,
  CurrencyCode,
  GoodsCategory,
  GoodsItem,
  GoodsUsageRecord,
  MoodLog,
  PRESET_EXPENSE_CATEGORIES,
  PRESET_INCOME_CATEGORIES,
  ReminderRule,
  REPAYMENT_SYNC_CATEGORY,
  SeedCoolingItem,
  SubscriptionCategory,
  SubscriptionItem,
  SubscriptionPayment,
  SubscriptionPriceHistory,
  TimeSlice,
  ValueRecord,
  WallLayoutConfig,
  WealthAccount,
  WealthRepaymentRecord,
  WorkbenchSettings,
} from '../types/models';
import {
  DEFAULT_EXCHANGE_RATES,
  DEFAULT_GOODS_CATEGORIES,
  DEFAULT_SETTINGS,
  DEFAULT_SUBSCRIPTION_CATEGORIES,
  DEFAULT_WALL_LAYOUT,
} from '../data/seedData';
import {
  estimateLoanInstallment,
  formatMoney,
  isRepaymentValueRecord,
  parseLocalDate,
  todayISO,
} from '../utils/calculators';
import {
  aijiApi,
  EncryptionStatus,
  getAuthToken,
  PublicAuthConfig,
  setAuthToken,
  SyncPullPayload,
  SyncPushPayload,
  UserAccount,
} from '../services/apiClient';
import {
  buildSessionMaterial,
  DEFAULT_KDF_ITERATIONS,
  deriveKEK,
  E2EESessionMaterial,
  generateRawDEK,
  generateRecoveryKey,
  generateSaltBase64,
  hasE2EECipherInPayload,
  normalizeRecoveryKey,
  openPulledPayload,
  sealFullBundle,
  sealPushPayload,
  sortBundleCollections,
  unwrapDEK,
  wrapDEK,
} from '../utils/e2eeCrypto';

const LEGACY_STORAGE_KEY = 'aiji_workbench_v2';
const LEGACY_SYNC_PREFIX = 'aiji_sync_';
const PRIVACY_HIDE_KEY = 'aiji_amounts_hidden_v1';
const DRILL_STORAGE_PREFIX = 'aiji_e2ee_drill_';

export type DrillIntervalHours = 2 | 12 | 24 | 72 | 168;

export interface RecoveryKitPromptData {
  kind: 'initial_enable' | 'password_changed' | 'recovery_reset';
  masterPassword: string;
  recoveryKey?: string;
  emailSent: boolean;
  emailError?: string;
  maskedEmail?: string;
}

interface StoredDrillState {
  intervalHours: DrillIntervalHours;
  lastVerifiedAt: number;
  snoozedUntil?: number;
}

const VALID_DRILL_HOURS: DrillIntervalHours[] = [2, 12, 24, 72, 168];

function readDrillState(userId: string): StoredDrillState {
  try {
    const raw = localStorage.getItem(`${DRILL_STORAGE_PREFIX}${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredDrillState>;
      const hrs = VALID_DRILL_HOURS.includes(parsed.intervalHours as DrillIntervalHours)
        ? (parsed.intervalHours as DrillIntervalHours)
        : 24;
      const last = typeof parsed.lastVerifiedAt === 'number' && parsed.lastVerifiedAt > 0
        ? parsed.lastVerifiedAt
        : Date.now();
      return {
        intervalHours: hrs,
        lastVerifiedAt: last,
        snoozedUntil: typeof parsed.snoozedUntil === 'number' ? parsed.snoozedUntil : 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { intervalHours: 24, lastVerifiedAt: Date.now(), snoozedUntil: 0 };
}

function writeDrillState(userId: string, next: StoredDrillState) {
  try {
    localStorage.setItem(`${DRILL_STORAGE_PREFIX}${userId}`, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

/**
 * Purges any legacy business-data caches from browser localStorage so all
 * records live exclusively in the backend database (keeping only auth JWT, UI privacy toggle, and E2EE drill timestamp).
 */
function purgeLegacyBrowserDataCache() {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LEGACY_SYNC_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage access errors
  }
}

export interface PersistedBundle {
  version: number;
  appName: string;
  exportedAt: number;
  settings: WorkbenchSettings;
  exchangeRates: Record<CurrencyCode, number>;
  goods: GoodsItem[];
  goodsUsage: GoodsUsageRecord[];
  goodsCategories: GoodsCategory[];
  subscriptions: SubscriptionItem[];
  subscriptionCategories: SubscriptionCategory[];
  subscriptionPayments: SubscriptionPayment[];
  subscriptionPriceHistory: SubscriptionPriceHistory[];
  reminders: ReminderRule[];
  valueRecords: ValueRecord[];
  wealthAccounts: WealthAccount[];
  wealthRepayments: WealthRepaymentRecord[];
  moodLogs: MoodLog[];
  timeSlices: TimeSlice[];
  seedItems: SeedCoolingItem[];
  wallLayouts: Record<string, WallLayoutConfig>;
  backupSnapshots: BackupSnapshotRecord[];
}

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'info' | 'error';
}

export type SyncStatus = 'connecting' | 'synced' | 'syncing' | 'offline';

export type EncryptionModalTab = 'overview' | 'enable' | 'change_password' | 'recovery_reset' | 'disable';

interface WorkbenchContextValue {
  settings: WorkbenchSettings;
  exchangeRates: Record<CurrencyCode, number>;
  goods: GoodsItem[];
  activeGoods: GoodsItem[];
  goodsUsage: GoodsUsageRecord[];
  goodsCategories: GoodsCategory[];
  subscriptions: SubscriptionItem[];
  activeSubscriptions: SubscriptionItem[];
  subscriptionCategories: SubscriptionCategory[];
  subscriptionPayments: SubscriptionPayment[];
  subscriptionPriceHistory: SubscriptionPriceHistory[];
  reminders: ReminderRule[];
  valueRecords: ValueRecord[];
  wealthAccounts: WealthAccount[];
  activeWealthAccounts: WealthAccount[];
  wealthRepayments: WealthRepaymentRecord[];
  moodLogs: MoodLog[];
  timeSlices: TimeSlice[];
  seedItems: SeedCoolingItem[];
  wallLayouts: Record<string, WallLayoutConfig>;
  backupSnapshots: BackupSnapshotRecord[];
  toasts: ToastMessage[];

  // Privacy Eye for Summary Amounts
  amountsHidden: boolean;
  toggleAmountsHidden: () => void;
  formatSummaryMoney: (amount: number, currency?: CurrencyCode) => string;

  // Direct Cloud Database Persistence & Account Auth
  isBootstrapping: boolean;
  bootstrapError: string | null;
  pendingWriteCount: number;
  lastWriteError: string | null;
  retryPendingWrites: () => Promise<void>;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  currentUser: UserAccount | null;
  isAuthenticated: boolean;
  authConfig: PublicAuthConfig;
  requireLoginGate: boolean;
  guestEditPromptOpen: boolean;
  guestBlockedRevision: number;
  dismissGuestEditPrompt: () => void;
  loginAccount: (username: string, password: string) => Promise<void>;
  loginTrialAccount: () => Promise<void>;
  sendVerificationCode: (
    email: string,
    purpose: 'register' | 'reset_password' | 'bind_email'
  ) => Promise<void>;
  registerAccount: (input: {
    username: string;
    email: string;
    emailCode: string;
    password: string;
    nickname: string;
  }) => Promise<void>;
  resetPasswordWithEmail: (
    email: string,
    emailCode: string,
    newPassword: string
  ) => Promise<void>;
  bindUserEmail: (email: string, emailCode: string) => Promise<void>;
  changeUserPassword: (oldPassword: string, newPassword: string) => Promise<void>;
  logoutAccount: () => void;
  triggerManualSync: () => Promise<void>;
  reloadSession: () => Promise<void>;

  // Dual-Scheme Encryption (Scheme 1 Server AES-256-GCM + Scheme 2 Zero-Knowledge E2EE)
  encryptionStatus: EncryptionStatus;
  e2eeLocked: boolean;
  e2eeDrillDue: boolean;
  e2eeManualDrillOpen: boolean;
  e2eeDrillIntervalHours: DrillIntervalHours;
  e2eeLastVerifiedAt: number | null;
  recoveryKitPrompt: RecoveryKitPromptData | null;
  encryptionModalOpen: boolean;
  encryptionModalTab: EncryptionModalTab;
  openEncryptionModal: (tab?: EncryptionModalTab) => void;
  closeEncryptionModal: () => void;
  acknowledgeRecoveryKit: () => void;
  unlockE2EE: (masterPassword: string) => Promise<void>;
  lockE2EE: () => void;
  enableE2EE: (masterPassword: string) => Promise<void>;
  changeE2EEPassword: (currentMasterPassword: string, newMasterPassword: string) => Promise<void>;
  resetE2EEPasswordWithRecovery: (recoveryKeyInput: string, newMasterPassword: string) => Promise<void>;
  disableE2EE: (masterPassword: string) => Promise<void>;
  verifyE2EEPassword: (masterPassword: string) => Promise<void>;
  setE2EEDrillIntervalHours: (hours: DrillIntervalHours) => void;
  triggerE2EEDrillNow: () => void;
  snoozeE2EEDrill: () => void;
  refreshEncryptionStatus: () => Promise<void>;

  notify: (text: string, type?: 'success' | 'info' | 'error') => void;
  updateSettings: (patch: Partial<WorkbenchSettings>) => void;
  updateExchangeRate: (code: CurrencyCode, rateToCny: number) => void;
  refreshLiveExchangeRates: () => Promise<boolean>;

  // Goods CRUD & Usage
  saveGoods: (
    item: Omit<GoodsItem, 'id' | 'sortOrder'> & { id?: number; sortOrder?: number },
    reminderCfg?: { enabled: boolean; daysBefore: number; reminderTime: string }
  ) => GoodsItem;
  deleteGoods: (id: number) => void;
  toggleGoodsFavorite: (id: number) => void;
  reorderGoods: (orderedIds: number[]) => void;
  addGoodsUsage: (goodsId: number, delta: number, occurredAt?: number, note?: string) => boolean;
  updateUsageTimestamp: (usageId: number, newOccurredAt: number) => void;
  undoGoodsUsage: (usageId: number) => boolean;
  deleteGoodsUsage: (usageId: number) => boolean;

  // Goods Categories
  saveGoodsCategory: (cat: { id?: number; title: string; iconName: string }) => void;
  deleteGoodsCategory: (id: number) => void;
  reorderGoodsCategories: (orderedIds: number[]) => void;

  // Subscriptions & Payments
  saveSubscription: (
    sub: Omit<SubscriptionItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: number },
    reminders?: {
      renewal?: { enabled: boolean; daysBefore: number; reminderTime: string };
      trial?: { enabled: boolean; daysBefore: number; reminderTime: string };
    }
  ) => SubscriptionItem;
  deleteSubscription: (id: number) => void;
  saveSubscriptionCategory: (title: string, id?: number) => void;
  toggleSubscriptionCategoryStatus: (id: number) => void;
  deleteSubscriptionCategory: (id: number) => void;
  addSubscriptionPayment: (payment: Omit<SubscriptionPayment, 'id' | 'createdAt'>) => void;
  updateSubscriptionPaymentStatus: (
    paymentId: number,
    status: SubscriptionPayment['paymentStatus']
  ) => void;
  deleteSubscriptionPayment: (paymentId: number) => void;

  // Wealth Accounts & Auto-Synced Repayments
  saveWealthAccount: (
    account: Omit<WealthAccount, 'id' | 'sortOrder' | 'createdAt' | 'updatedAt'> & {
      id?: number;
      sortOrder?: number;
    },
    reminderCfg?: { enabled: boolean; daysBefore: number; reminderTime: string }
  ) => WealthAccount;
  quickUpdateWealthBalance: (
    accountId: number,
    patch: { currentValue?: number; principal?: number; usedBalance?: number }
  ) => void;
  deleteWealthAccount: (id: number) => void;
  recordWealthRepayment: (input: {
    accountId: number;
    principalPart: number;
    interestPart: number;
    occurredDate: string;
    isPrepayment: boolean;
    note: string;
  }) => WealthRepaymentRecord | null;
  revokeWealthRepayment: (repaymentId: number) => void;

  // Life Flow
  saveValueRecord: (rec: Omit<ValueRecord, 'id'> & { id?: number }) => void;
  deleteValueRecord: (id: number) => void;
  saveMoodLog: (mood: Omit<MoodLog, 'id'> & { id?: number }) => void;
  shredMoodLog: (id: number) => void;
  deleteMoodLog: (id: number) => void;
  saveTimeSlice: (slice: Omit<TimeSlice, 'id'> & { id?: number }) => void;
  deleteTimeSlice: (id: number) => void;
  saveSeedCoolingItem: (item: Omit<SeedCoolingItem, 'id'> & { id?: number }) => SeedCoolingItem;
  moveSeedToCooling: (id: number, durationHours: number, triggerReason: string) => void;
  finalizeCoolingItem: (id: number, decision: 'purchased' | 'rejected' | 'back_to_seed') => void;
  syncPurchasedSeedToGoods: (seedId: number, categoryId?: number) => GoodsItem | null;
  deleteSeedItem: (id: number) => void;

  // Reminders & Wall
  updateReminderRule: (id: number, patch: Partial<ReminderRule>) => void;
  deleteReminderRule: (id: number) => void;
  cleanInvalidReminders: () => number;
  resyncReminders: () => number;
  saveWallLayout: (scopeKey: string, layout: WallLayoutConfig) => void;

  // Missions & Backup/Restore
  claimMission: (missionId: string, pointsReward: number, label: string) => void;
  createBackupDownload: (format?: 'aiji' | 'json') => Promise<string>;
  importBackupFile: (file: File) => Promise<void>;
  importFromSyncCode: (syncCode: string) => Promise<void>;
  resetToDemoData: () => void;
  clearAllData: () => void;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

function normalizeBundle(parsed: Partial<PersistedBundle>): PersistedBundle {
  return {
    version: 2,
    appName: 'Ai 记 (Aiji)',
    exportedAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
    exchangeRates: { ...DEFAULT_EXCHANGE_RATES, ...(parsed.exchangeRates || {}) },
    goods: parsed.goods || [],
    goodsUsage: parsed.goodsUsage || [],
    goodsCategories:
      parsed.goodsCategories && parsed.goodsCategories.length > 0
        ? parsed.goodsCategories
        : DEFAULT_GOODS_CATEGORIES,
    subscriptions: parsed.subscriptions || [],
    subscriptionCategories:
      parsed.subscriptionCategories && parsed.subscriptionCategories.length > 0
        ? parsed.subscriptionCategories
        : DEFAULT_SUBSCRIPTION_CATEGORIES,
    subscriptionPayments: parsed.subscriptionPayments || [],
    subscriptionPriceHistory: parsed.subscriptionPriceHistory || [],
    reminders: parsed.reminders || [],
    valueRecords: parsed.valueRecords || [],
    wealthAccounts: parsed.wealthAccounts || [],
    wealthRepayments: parsed.wealthRepayments || [],
    moodLogs: parsed.moodLogs || [],
    timeSlices: parsed.timeSlices || [],
    seedItems: parsed.seedItems || [],
    wallLayouts:
      parsed.wallLayouts && Object.keys(parsed.wallLayouts).length > 0
        ? parsed.wallLayouts
        : { all: DEFAULT_WALL_LAYOUT },
    backupSnapshots: parsed.backupSnapshots || [],
  };
}

function createEmptyMemoryState(): PersistedBundle {
  return normalizeBundle({});
}

function mergeById<T extends { id: number }>(existing: T[], incoming?: T[], deletedIds?: Set<number>): T[] {
  const map = new Map<number, T>();
  existing.forEach((item) => {
    if (!deletedIds?.has(item.id)) {
      map.set(item.id, item);
    }
  });
  (incoming || []).forEach((item) => {
    if (!deletedIds?.has(item.id)) {
      map.set(item.id, item);
    }
  });
  return Array.from(map.values());
}

export const WorkbenchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [bundle, setBundle] = useState<PersistedBundle>(() => createEmptyMemoryState());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [amountsHidden, setAmountsHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PRIVACY_HIDE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const toggleAmountsHidden = useCallback(() => {
    setAmountsHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(PRIVACY_HIDE_KEY, String(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [pendingWriteCount, setPendingWriteCount] = useState<number>(0);
  const [lastWriteError, setLastWriteError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authConfig, setAuthConfig] = useState<PublicAuthConfig>({
    siteTitle: 'Ai 记',
    allowRegistration: true,
    allowPublicWorkspace: true,
    requireEmailVerification: true,
    smtpConfigured: false,
    trialEnabled: true,
    trialUsername: 'demo',
    trialPassword: 'demo123456',
  });
  const [requireLoginGate, setRequireLoginGate] = useState(false);
  const [guestEditPromptOpen, setGuestEditPromptOpen] = useState(false);
  const [guestBlockedRevision, setGuestBlockedRevision] = useState(0);

  const [encryptionStatus, setEncryptionStatus] = useState<EncryptionStatus>({
    mode: 'server',
    serverAtRest: 'AES-256-GCM',
    canEnable: false,
  });
  const [e2eeLocked, setE2eeLocked] = useState<boolean>(false);
  const [e2eeDrillDue, setE2eeDrillDue] = useState<boolean>(false);
  const [e2eeManualDrillOpen, setE2eeManualDrillOpen] = useState<boolean>(false);
  const [e2eeDrillIntervalHours, setE2eeDrillIntervalState] = useState<DrillIntervalHours>(24);
  const [e2eeLastVerifiedAt, setE2eeLastVerifiedAt] = useState<number | null>(null);
  const [recoveryKitPrompt, setRecoveryKitPrompt] = useState<RecoveryKitPromptData | null>(null);
  const [encryptionModalOpen, setEncryptionModalOpen] = useState<boolean>(false);
  const [encryptionModalTab, setEncryptionModalTab] = useState<EncryptionModalTab>('overview');

  const bundleRef = useRef<PersistedBundle>(bundle);
  bundleRef.current = bundle;

  const e2eeMaterialRef = useRef<E2EESessionMaterial | null>(null);
  const unlockedUserIdRef = useRef<string | null>(null);
  const encryptionModeRef = useRef<'server' | 'e2ee'>('server');
  const e2eeLockedRef = useRef<boolean>(false);
  const lockedRawBootstrapRef = useRef<
    (PersistedBundle & { serverTime: number; e2eeSettings?: string }) | null
  >(null);

  const cursorRef = useRef<number>(0);
  const hasBootstrappedRef = useRef<boolean>(false);
  const pendingQueueRef = useRef<SyncPushPayload[]>([]);
  const coalescedPayloadRef = useRef<SyncPushPayload | null>(null);
  const coalesceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFlushingRef = useRef<boolean>(false);
  const hadWriteFailureRef = useRef<boolean>(false);

  const openEncryptionModal = useCallback((tab: EncryptionModalTab = 'overview') => {
    setEncryptionModalTab(tab);
    setEncryptionModalOpen(true);
  }, []);

  const closeEncryptionModal = useCallback(() => {
    setEncryptionModalOpen(false);
  }, []);

  const acknowledgeRecoveryKit = useCallback(() => {
    setRecoveryKitPrompt(null);
  }, []);

  const dismissGuestEditPrompt = useCallback(() => {
    setGuestEditPromptOpen(false);
  }, []);

  const syncPendingCountState = useCallback(() => {
    setPendingWriteCount(
      pendingQueueRef.current.length + (coalescedPayloadRef.current ? 1 : 0)
    );
  }, []);

  const clearCoalesceTimer = useCallback(() => {
    if (coalesceTimerRef.current) {
      clearTimeout(coalesceTimerRef.current);
      coalesceTimerRef.current = null;
    }
  }, []);

  const promoteCoalescedToQueue = useCallback(() => {
    clearCoalesceTimer();
    if (!coalescedPayloadRef.current) return;
    pendingQueueRef.current.push(coalescedPayloadRef.current);
    coalescedPayloadRef.current = null;
    syncPendingCountState();
  }, [clearCoalesceTimer, syncPendingCountState]);

  const markDrillVerifiedForUser = useCallback((userId: string) => {
    const cur = readDrillState(userId);
    const now = Date.now();
    const next: StoredDrillState = {
      intervalHours: cur.intervalHours,
      lastVerifiedAt: now,
      snoozedUntil: 0,
    };
    writeDrillState(userId, next);
    setE2eeDrillIntervalState(next.intervalHours);
    setE2eeLastVerifiedAt(now);
    setE2eeDrillDue(false);
    setE2eeManualDrillOpen(false);
  }, []);

  // Purge any historical localStorage business data on startup
  useEffect(() => {
    purgeLegacyBrowserDataCache();
  }, []);

  // Periodic E2EE master-password verification drill checker
  useEffect(() => {
    if (
      !isAuthenticated ||
      !currentUser ||
      encryptionStatus.mode !== 'e2ee' ||
      e2eeLocked ||
      Boolean(recoveryKitPrompt)
    ) {
      setE2eeDrillDue(false);
      return undefined;
    }
    const checkDue = () => {
      const st = readDrillState(currentUser.id);
      setE2eeDrillIntervalState(st.intervalHours);
      setE2eeLastVerifiedAt(st.lastVerifiedAt);
      const dueTime = Math.max(
        st.lastVerifiedAt + st.intervalHours * 3600_000,
        st.snoozedUntil || 0
      );
      setE2eeDrillDue(Date.now() >= dueTime);
    };
    checkDue();
    const timer = setInterval(checkDue, 30_000);
    return () => clearInterval(timer);
  }, [isAuthenticated, currentUser, encryptionStatus.mode, e2eeLocked, recoveryKitPrompt]);

  const formatSummaryMoney = useCallback(
    (amount: number, currency?: CurrencyCode) => {
      const cur = currency || bundle.settings.baseCurrency || 'CNY';
      const formatted = formatMoney(amount, cur);
      if (!amountsHidden) return formatted;
      // Preserve currency prefix symbol (e.g. ¥, $, €) while masking digits
      const match = formatted.match(/^([^\d\-+]+|[+-][^\d]+)/);
      const prefix = match ? match[0].trim() : '';
      return prefix ? `${prefix} ****` : '****';
    },
    [amountsHidden, bundle.settings.baseCurrency]
  );

  const notify = useCallback((text: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  /**
   * Blocks all write/edit mutations when not logged in or when E2EE workspace is locked.
   */
  const guardAuthenticatedWrite = useCallback((): boolean => {
    if (!isAuthenticated) {
      setGuestBlockedRevision((r) => r + 1);
      setGuestEditPromptOpen(true);
      notify(
        '目前未登录账户，修改数据无法保存，请注册账户使用，或者登录试用账号体验',
        'error'
      );
      return false;
    }
    if (
      encryptionModeRef.current === 'e2ee' &&
      (e2eeLockedRef.current || !e2eeMaterialRef.current)
    ) {
      e2eeLockedRef.current = true;
      setE2eeLocked(true);
      notify('当前处于端到端加密锁定状态，请先输入独立加密主密码解锁工作台', 'error');
      return false;
    }
    return true;
  }, [isAuthenticated, notify]);

  // Warn user before closing/refreshing browser tab if any DB write is still in-flight or awaiting 400ms coalescing / retry
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (
        pendingQueueRef.current.length > 0 ||
        Boolean(coalescedPayloadRef.current) ||
        isFlushingRef.current
      ) {
        e.preventDefault();
        e.returnValue = '仍有修改正在写入云端数据库，现在离开可能导致未入库修改丢失';
        return e.returnValue;
      }
      return undefined;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Apply theme attributes
  useEffect(() => {
    const root = document.documentElement;
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark =
      bundle.settings.themeMode === 'dark' ||
      (bundle.settings.themeMode === 'system' && prefersDark);

    root.setAttribute('data-theme', isDark ? 'dark' : 'light');
    root.setAttribute('data-accent', bundle.settings.accentTheme);
    if (bundle.settings.accentTheme === 'custom') {
      root.style.setProperty('--accent-primary', bundle.settings.customAccentHex);
    } else {
      root.style.removeProperty('--accent-primary');
    }
  }, [bundle.settings.themeMode, bundle.settings.accentTheme, bundle.settings.customAccentHex]);

  // Bootstrap directly from Go + SQL Database (no browser cache fallback)
  const loadBootstrapFromServer = useCallback(
    async (opts?: { forceDiscardPending?: boolean }) => {
      if (opts?.forceDiscardPending) {
        clearCoalesceTimer();
        coalescedPayloadRef.current = null;
        pendingQueueRef.current = [];
        setPendingWriteCount(0);
        setLastWriteError(null);
        hadWriteFailureRef.current = false;
      } else if (
        pendingQueueRef.current.length > 0 ||
        Boolean(coalescedPayloadRef.current)
      ) {
        // Never overwrite uncommitted user edits in memory with older server rows
        return;
      }

      if (!hasBootstrappedRef.current) {
        setIsBootstrapping(true);
      }
      setBootstrapError(null);
      setSyncStatus('connecting');
      try {
        const pubCfg = await aijiApi.authConfig().catch(() => null);
        if (pubCfg) {
          setAuthConfig(pubCfg);
        }

        let meRes: Awaited<ReturnType<typeof aijiApi.me>>;
        try {
          meRes = await aijiApi.me();
        } catch (err) {
          // Stale or revoked JWT token: clear and re-check once
          if (getAuthToken()) {
            setAuthToken(null);
            meRes = await aijiApi.me();
          } else {
            throw err;
          }
        }

        if (meRes.requireLogin && !meRes.authenticated) {
          setCurrentUser(null);
          setIsAuthenticated(false);
          e2eeMaterialRef.current = null;
          unlockedUserIdRef.current = null;
          lockedRawBootstrapRef.current = null;
          encryptionModeRef.current = 'server';
          e2eeLockedRef.current = false;
          setE2eeLocked(false);
          setEncryptionStatus({ mode: 'server', serverAtRest: 'AES-256-GCM', canEnable: false });
          setBundle(createEmptyMemoryState());
          setRequireLoginGate(true);
          hasBootstrappedRef.current = true;
          setIsBootstrapping(false);
          setSyncStatus('synced');
          return;
        }

        setRequireLoginGate(false);
        const [boot, encSt] = await Promise.all([
          aijiApi.bootstrap(),
          meRes.authenticated
            ? aijiApi.getEncryptionStatus().catch(() => null)
            : Promise.resolve(null),
        ]);

        setCurrentUser(meRes.user || null);
        setIsAuthenticated(meRes.authenticated);
        if (meRes.authenticated) {
          setGuestEditPromptOpen(false);
        }

        if (meRes.authenticated && meRes.user && encSt) {
          setEncryptionStatus(encSt);
          encryptionModeRef.current = encSt.mode;
          const drillSt = readDrillState(meRes.user.id);
          setE2eeDrillIntervalState(drillSt.intervalHours);
          setE2eeLastVerifiedAt(drillSt.lastVerifiedAt);

          if (encSt.mode === 'e2ee') {
            if (
              e2eeMaterialRef.current &&
              unlockedUserIdRef.current === meRes.user.id
            ) {
              try {
                const opened = await openPulledPayload(boot, e2eeMaterialRef.current.dekKey);
                lockedRawBootstrapRef.current = null;
                e2eeLockedRef.current = false;
                setE2eeLocked(false);
                setBundle(normalizeBundle(opened));
              } catch {
                e2eeMaterialRef.current = null;
                unlockedUserIdRef.current = null;
                lockedRawBootstrapRef.current = boot;
                e2eeLockedRef.current = true;
                setE2eeLocked(true);
                setBundle(createEmptyMemoryState());
              }
            } else {
              e2eeMaterialRef.current = null;
              unlockedUserIdRef.current = null;
              lockedRawBootstrapRef.current = boot;
              e2eeLockedRef.current = true;
              setE2eeLocked(true);
              setBundle(createEmptyMemoryState());
            }
          } else {
            e2eeMaterialRef.current = null;
            unlockedUserIdRef.current = null;
            lockedRawBootstrapRef.current = null;
            e2eeLockedRef.current = false;
            setE2eeLocked(false);
            setBundle(normalizeBundle(boot));
          }
        } else {
          e2eeMaterialRef.current = null;
          unlockedUserIdRef.current = null;
          lockedRawBootstrapRef.current = null;
          encryptionModeRef.current = 'server';
          e2eeLockedRef.current = false;
          setE2eeLocked(false);
          setEncryptionStatus({ mode: 'server', serverAtRest: 'AES-256-GCM', canEnable: false });
          setBundle(normalizeBundle(boot));
        }

        cursorRef.current = boot.serverTime || Date.now();
        setLastSyncedAt(cursorRef.current);
        hasBootstrappedRef.current = true;
        setIsBootstrapping(false);
        setSyncStatus('synced');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '无法连接云端数据库';
        setBootstrapError(msg);
        setIsBootstrapping(false);
        setSyncStatus('offline');
      }
    },
    [clearCoalesceTimer]
  );

  useEffect(() => {
    loadBootstrapFromServer();
  }, [loadBootstrapFromServer]);

  // Flush the ordered DB write queue sequentially to PostgreSQL / SQLite
  const flushWriteQueue = useCallback(
    async (opts?: { silent?: boolean; drainCoalesced?: boolean }): Promise<boolean> => {
      if (opts?.drainCoalesced) {
        promoteCoalescedToQueue();
      }
      if (isFlushingRef.current) return false;
      if (pendingQueueRef.current.length === 0) {
        if (!coalescedPayloadRef.current) {
          setSyncStatus('synced');
        }
        return true;
      }
      if (encryptionModeRef.current === 'e2ee' && !e2eeMaterialRef.current) {
        e2eeLockedRef.current = true;
        setE2eeLocked(true);
        setSyncStatus('offline');
        return false;
      }

      isFlushingRef.current = true;
      setSyncStatus('syncing');

      try {
        while (pendingQueueRef.current.length > 0) {
          const head = pendingQueueRef.current[0];
          try {
            const wirePayload =
              encryptionModeRef.current === 'e2ee' && e2eeMaterialRef.current
                ? await sealPushPayload(head, bundleRef.current, e2eeMaterialRef.current.dekKey)
                : head;
            const res = await aijiApi.pushDelta(wirePayload);
            pendingQueueRef.current.shift();
            syncPendingCountState();
            if (res.serverTime > cursorRef.current) {
              cursorRef.current = res.serverTime;
            }
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : '数据库连接异常';
            // Non-retryable business validation, encryption mode mismatch, or auth rejection
            if (
              errMsg.includes('只读') ||
              errMsg.includes('加密') ||
              errMsg.includes('解析增量同步载荷失败') ||
              errMsg.includes('未登录账户')
            ) {
              pendingQueueRef.current.shift();
              syncPendingCountState();
              notify(errMsg, 'error');
              isFlushingRef.current = false;
              await loadBootstrapFromServer({ forceDiscardPending: true });
              return false;
            }

            // Network / Server / DB transient error: retain in queue and schedule retry
            setLastWriteError(errMsg);
            setSyncStatus('offline');
            if (!opts?.silent || !hadWriteFailureRef.current) {
              notify(`写入数据库暂未成功（${errMsg}），已保留修改并自动重试，请勿关闭页面`, 'error');
            }
            hadWriteFailureRef.current = true;
            isFlushingRef.current = false;
            return false;
          }
        }

        const recovered = hadWriteFailureRef.current;
        hadWriteFailureRef.current = false;
        setLastWriteError(null);
        setLastSyncedAt(Date.now());
        if (!coalescedPayloadRef.current) {
          setSyncStatus('synced');
        }
        if (recovered) {
          notify('数据库连接已恢复，待保存修改已全部成功入库！');
        }
        isFlushingRef.current = false;
        return true;
      } finally {
        isFlushingRef.current = false;
      }
    },
    [loadBootstrapFromServer, notify, promoteCoalescedToQueue, syncPendingCountState]
  );

  // Enqueue a database write transaction:
  // - Core ledger/asset CRUD commits immediately (0ms delay).
  // - High-frequency preference/slider/wall adjustments coalesce over 400ms into 1 single SQL transaction.
  const dispatchDeltaPush = useCallback(
    (payload: SyncPushPayload) => {
      const hasCoreEntity =
        Boolean(payload.goods?.length) ||
        Boolean(payload.goodsUsage?.length) ||
        Boolean(payload.goodsCategories?.length) ||
        Boolean(payload.subscriptions?.length) ||
        Boolean(payload.subscriptionCategories?.length) ||
        Boolean(payload.subscriptionPayments?.length) ||
        Boolean(payload.subscriptionPriceHistory?.length) ||
        Boolean(payload.reminders?.length) ||
        Boolean(payload.valueRecords?.length) ||
        Boolean(payload.wealthAccounts?.length) ||
        Boolean(payload.wealthRepayments?.length) ||
        Boolean(payload.moodLogs?.length) ||
        Boolean(payload.timeSlices?.length) ||
        Boolean(payload.seedItems?.length) ||
        Boolean(payload.deletions?.length);

      const isPurePreferenceOrWall =
        !hasCoreEntity &&
        Boolean(payload.settings || payload.wallLayouts || payload.exchangeRates);

      if (isPurePreferenceOrWall) {
        const prev = coalescedPayloadRef.current || {};
        coalescedPayloadRef.current = {
          settings: payload.settings ?? prev.settings,
          exchangeRates: payload.exchangeRates ?? prev.exchangeRates,
          wallLayouts: payload.wallLayouts
            ? { ...(prev.wallLayouts || {}), ...payload.wallLayouts }
            : prev.wallLayouts,
        };
        syncPendingCountState();
        setSyncStatus('syncing');
        clearCoalesceTimer();
        coalesceTimerRef.current = setTimeout(() => {
          coalesceTimerRef.current = null;
          promoteCoalescedToQueue();
          void flushWriteQueue();
        }, 400);
        return;
      }

      // Immediate flush for core CRUD records (preserving order after any pending preference draft)
      promoteCoalescedToQueue();
      pendingQueueRef.current.push(payload);
      syncPendingCountState();
      setSyncStatus('syncing');
      void flushWriteQueue();
    },
    [clearCoalesceTimer, flushWriteQueue, promoteCoalescedToQueue, syncPendingCountState]
  );

  const retryPendingWrites = useCallback(async () => {
    if (bootstrapError && !hasBootstrappedRef.current) {
      await loadBootstrapFromServer();
      return;
    }
    await flushWriteQueue({ silent: false, drainCoalesced: true });
  }, [bootstrapError, flushWriteQueue, loadBootstrapFromServer]);

  // Automatic 4-second retry & instant network-recovery flush whenever queue has uncommitted writes
  useEffect(() => {
    if (pendingWriteCount === 0) return undefined;
    const timer = setInterval(() => {
      if (pendingQueueRef.current.length > 0 && !isFlushingRef.current) {
        void flushWriteQueue({ silent: true });
      }
    }, 4000);
    const onOnline = () => {
      if (
        (pendingQueueRef.current.length > 0 || Boolean(coalescedPayloadRef.current)) &&
        !isFlushingRef.current
      ) {
        void flushWriteQueue({ silent: true, drainCoalesced: true });
      }
    };
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [pendingWriteCount, flushWriteQueue]);

  // Apply incoming Delta Pull from other devices (WeChat Mini Program / Mobile App / Other Browser)
  const applyIncomingDelta = useCallback((delta: SyncPullPayload) => {
    const hasChanges =
      Boolean(delta.settings) ||
      Boolean(delta.exchangeRates) ||
      Boolean(delta.wallLayouts) ||
      Boolean(delta.goods?.length) ||
      Boolean(delta.goodsUsage?.length) ||
      Boolean(delta.goodsCategories?.length) ||
      Boolean(delta.subscriptions?.length) ||
      Boolean(delta.subscriptionCategories?.length) ||
      Boolean(delta.subscriptionPayments?.length) ||
      Boolean(delta.subscriptionPriceHistory?.length) ||
      Boolean(delta.reminders?.length) ||
      Boolean(delta.valueRecords?.length) ||
      Boolean(delta.wealthAccounts?.length) ||
      Boolean(delta.wealthRepayments?.length) ||
      Boolean(delta.moodLogs?.length) ||
      Boolean(delta.timeSlices?.length) ||
      Boolean(delta.seedItems?.length) ||
      Boolean(delta.deletions?.length);

    if (!hasChanges) return;

    const delByTable = (tbl: string) => {
      const s = new Set<number>();
      (delta.deletions || []).forEach((d) => {
        if (d.table === tbl) s.add(d.id);
      });
      return s;
    };

    setBundle((prev) => ({
      ...prev,
      settings: delta.settings ? { ...prev.settings, ...delta.settings } : prev.settings,
      exchangeRates: delta.exchangeRates
        ? { ...prev.exchangeRates, ...delta.exchangeRates }
        : prev.exchangeRates,
      wallLayouts: delta.wallLayouts
        ? { ...prev.wallLayouts, ...delta.wallLayouts }
        : prev.wallLayouts,
      goods: mergeById(prev.goods, delta.goods, delByTable('goods')),
      goodsUsage: mergeById(prev.goodsUsage, delta.goodsUsage, delByTable('goodsUsage')),
      goodsCategories: mergeById(
        prev.goodsCategories,
        delta.goodsCategories,
        delByTable('goodsCategories')
      ).sort((a, b) => a.sortOrder - b.sortOrder),
      subscriptions: mergeById(
        prev.subscriptions,
        delta.subscriptions,
        delByTable('subscriptions')
      ),
      subscriptionCategories: mergeById(
        prev.subscriptionCategories,
        delta.subscriptionCategories,
        delByTable('subscriptionCategories')
      ).sort((a, b) => a.sortOrder - b.sortOrder),
      subscriptionPayments: mergeById(
        prev.subscriptionPayments,
        delta.subscriptionPayments,
        delByTable('subscriptionPayments')
      ),
      subscriptionPriceHistory: mergeById(
        prev.subscriptionPriceHistory,
        delta.subscriptionPriceHistory,
        delByTable('subscriptionPriceHistory')
      ),
      reminders: mergeById(prev.reminders, delta.reminders, delByTable('reminders')),
      valueRecords: mergeById(
        prev.valueRecords,
        delta.valueRecords,
        delByTable('valueRecords')
      ),
      wealthAccounts: mergeById(
        prev.wealthAccounts,
        delta.wealthAccounts,
        delByTable('wealthAccounts')
      ).sort((a, b) => a.sortOrder - b.sortOrder),
      wealthRepayments: mergeById(
        prev.wealthRepayments,
        delta.wealthRepayments,
        delByTable('wealthRepayments')
      ),
      moodLogs: mergeById(prev.moodLogs, delta.moodLogs, delByTable('moodLogs')),
      timeSlices: mergeById(prev.timeSlices, delta.timeSlices, delByTable('timeSlices')),
      seedItems: mergeById(prev.seedItems, delta.seedItems, delByTable('seedItems')),
    }));
    setBundle((prev) => sortBundleCollections(prev));
  }, []);

  const triggerManualSync = useCallback(async () => {
    if (encryptionModeRef.current === 'e2ee' && (e2eeLockedRef.current || !e2eeMaterialRef.current)) {
      return;
    }
    // Always flush any pending DB writes (including 400ms coalesced drafts) first so pull never races ahead of uncommitted edits
    if (pendingQueueRef.current.length > 0 || Boolean(coalescedPayloadRef.current)) {
      const flushed = await flushWriteQueue({ silent: true, drainCoalesced: true });
      if (!flushed) return;
    }
    if (isFlushingRef.current) return;

    try {
      setSyncStatus('syncing');
      const delta = await aijiApi.pullDelta(cursorRef.current);
      if (encryptionModeRef.current === 'e2ee' || hasE2EECipherInPayload(delta as unknown as { e2eeSettings?: string; [k: string]: unknown })) {
        if (!e2eeMaterialRef.current) {
          setSyncStatus('synced');
          return;
        }
        const openedDelta = await openPulledPayload(delta, e2eeMaterialRef.current.dekKey);
        applyIncomingDelta(openedDelta);
      } else {
        applyIncomingDelta(delta);
      }
      if (delta.serverTime > cursorRef.current) {
        cursorRef.current = delta.serverTime;
      }
      setLastSyncedAt(Date.now());
      setSyncStatus('synced');
    } catch {
      setSyncStatus('offline');
    }
  }, [applyIncomingDelta, flushWriteQueue]);

  // Background incremental sync polling every 25s & on window focus
  useEffect(() => {
    const interval = setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        cursorRef.current > 0 &&
        !e2eeLockedRef.current
      ) {
        void triggerManualSync();
      }
    }, 25000);
    const onFocus = () => {
      if (cursorRef.current > 0 && !e2eeLockedRef.current) void triggerManualSync();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [triggerManualSync]);

  /* ---------------- DUAL-MODE ENCRYPTION (SCHEME 1 & SCHEME 2 E2EE) ---------------- */
  const refreshEncryptionStatus = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const st = await aijiApi.getEncryptionStatus();
      setEncryptionStatus(st);
      encryptionModeRef.current = st.mode;
    } catch {
      // ignore transient status errors
    }
  }, [isAuthenticated]);

  const unlockE2EE = useCallback(
    async (masterPassword: string) => {
      if (!currentUser) {
        throw new Error('请先登录账号');
      }
      let encSt = encryptionStatus;
      if (encSt.mode !== 'e2ee' || !encSt.kdfSalt || !encSt.wrappedDekPass) {
        encSt = await aijiApi.getEncryptionStatus();
        setEncryptionStatus(encSt);
        encryptionModeRef.current = encSt.mode;
      }
      if (encSt.mode !== 'e2ee' || !encSt.kdfSalt || !encSt.wrappedDekPass) {
        throw new Error('当前账号未处于端到端加密模式');
      }
      const kek = await deriveKEK(
        masterPassword,
        encSt.kdfSalt,
        encSt.kdfIterations || DEFAULT_KDF_ITERATIONS
      );
      const rawDek = await unwrapDEK(encSt.wrappedDekPass, kek);
      const material = await buildSessionMaterial(rawDek);

      const rawBoot = lockedRawBootstrapRef.current || (await aijiApi.bootstrap());
      const opened = await openPulledPayload(rawBoot, material.dekKey);

      e2eeMaterialRef.current = material;
      unlockedUserIdRef.current = currentUser.id;
      lockedRawBootstrapRef.current = null;
      e2eeLockedRef.current = false;
      setE2eeLocked(false);
      setBundle(normalizeBundle(opened));
      cursorRef.current = rawBoot.serverTime || Date.now();
      setLastSyncedAt(cursorRef.current);
      setSyncStatus('synced');
      markDrillVerifiedForUser(currentUser.id);
      notify('端到端加密工作台已在本地浏览器成功解锁');
    },
    [currentUser, encryptionStatus, markDrillVerifiedForUser, notify]
  );

  const lockE2EE = useCallback(() => {
    if (encryptionModeRef.current !== 'e2ee') return;
    if (
      (pendingQueueRef.current.length > 0 || Boolean(coalescedPayloadRef.current)) &&
      !window.confirm('仍有未同步入库的修改，立即锁定将清除内存解密密钥并重载云端密文，确认锁定吗？')
    ) {
      return;
    }
    e2eeMaterialRef.current = null;
    unlockedUserIdRef.current = null;
    e2eeLockedRef.current = true;
    setE2eeLocked(true);
    setEncryptionModalOpen(false);
    setBundle(createEmptyMemoryState());
    void loadBootstrapFromServer({ forceDiscardPending: true });
    notify('已清除内存解密密钥并锁定端到端加密工作台', 'info');
  }, [loadBootstrapFromServer, notify]);

  const enableE2EE = useCallback(
    async (masterPassword: string) => {
      if (!isAuthenticated || !currentUser) {
        throw new Error('请先登录个人专属账号');
      }
      if (masterPassword.length < 8) {
        throw new Error('独立加密主密码长度至少需要 8 位');
      }
      if (pendingQueueRef.current.length > 0 || Boolean(coalescedPayloadRef.current)) {
        const flushed = await flushWriteQueue({ silent: false, drainCoalesced: true });
        if (!flushed) {
          throw new Error('仍有未入库修改等待写入，请待网络同步完成后再开启方案二');
        }
      }

      const saltB64 = generateSaltBase64(16);
      const iterations = DEFAULT_KDF_ITERATIONS;
      const rawDek = generateRawDEK();
      const recoveryKey = generateRecoveryKey();
      const material = await buildSessionMaterial(rawDek);

      const [passKek, recKek] = await Promise.all([
        deriveKEK(masterPassword, saltB64, iterations),
        deriveKEK(recoveryKey, saltB64, iterations),
      ]);
      const [wrappedDekPass, wrappedDekRecovery, sealedBundle] = await Promise.all([
        wrapDEK(rawDek, passKek),
        wrapDEK(rawDek, recKek),
        sealFullBundle(bundleRef.current, material.dekKey),
      ]);

      setSyncStatus('syncing');
      const res = await aijiApi.enableE2EE({
        kdfSalt: saltB64,
        kdfIterations: iterations,
        wrappedDekPass,
        wrappedDekRecovery,
        authProof: material.authProof,
        recoveryKeyForEmail: recoveryKey,
        bundle: sealedBundle,
      });

      e2eeMaterialRef.current = material;
      unlockedUserIdRef.current = currentUser.id;
      encryptionModeRef.current = 'e2ee';
      lockedRawBootstrapRef.current = null;
      e2eeLockedRef.current = false;
      setE2eeLocked(false);
      setEncryptionStatus(res.encryption);

      const opened = await openPulledPayload(res.bundle, material.dekKey);
      setBundle(normalizeBundle(opened));
      cursorRef.current = res.bundle.serverTime || Date.now();
      setLastSyncedAt(Date.now());
      setSyncStatus('synced');
      markDrillVerifiedForUser(currentUser.id);
      setEncryptionModalOpen(false);

      setRecoveryKitPrompt({
        kind: 'initial_enable',
        masterPassword,
        recoveryKey,
        emailSent: res.emailSent,
        emailError: res.emailError,
        maskedEmail: res.maskedEmail || res.encryption.email,
      });
    },
    [currentUser, flushWriteQueue, isAuthenticated, markDrillVerifiedForUser]
  );

  const changeE2EEPassword = useCallback(
    async (currentMasterPassword: string, newMasterPassword: string) => {
      if (!isAuthenticated || !currentUser) {
        throw new Error('请先登录账号');
      }
      if (newMasterPassword.length < 8) {
        throw new Error('新独立加密主密码长度至少需要 8 位');
      }
      const encSt = await aijiApi.getEncryptionStatus();
      setEncryptionStatus(encSt);
      if (encSt.mode !== 'e2ee' || !encSt.kdfSalt || !encSt.wrappedDekPass) {
        throw new Error('当前账号尚未开启方案二端到端加密');
      }
      const iterations = encSt.kdfIterations || DEFAULT_KDF_ITERATIONS;
      const oldKek = await deriveKEK(currentMasterPassword, encSt.kdfSalt, iterations);
      let rawDek: Uint8Array;
      try {
        rawDek = await unwrapDEK(encSt.wrappedDekPass, oldKek);
      } catch {
        throw new Error('当前独立加密主密码验证未通过，请重新输入');
      }

      const material = await buildSessionMaterial(rawDek);
      const newKek = await deriveKEK(newMasterPassword, encSt.kdfSalt, iterations);
      const newWrappedPass = await wrapDEK(rawDek, newKek);

      const res = await aijiApi.updateE2EEKeys({
        authProof: material.authProof,
        wrappedDekPass: newWrappedPass,
        viaRecovery: false,
      });

      e2eeMaterialRef.current = material;
      unlockedUserIdRef.current = currentUser.id;
      setEncryptionStatus(res.encryption);
      markDrillVerifiedForUser(currentUser.id);
      setEncryptionModalOpen(false);

      setRecoveryKitPrompt({
        kind: 'password_changed',
        masterPassword: newMasterPassword,
        emailSent: res.emailSent,
        maskedEmail: res.encryption.email,
      });
    },
    [currentUser, isAuthenticated, markDrillVerifiedForUser]
  );

  const resetE2EEPasswordWithRecovery = useCallback(
    async (recoveryKeyInput: string, newMasterPassword: string) => {
      if (!isAuthenticated || !currentUser) {
        throw new Error('请先登录账号');
      }
      if (newMasterPassword.length < 8) {
        throw new Error('新独立加密主密码长度至少需要 8 位');
      }
      const normalizedRk = normalizeRecoveryKey(recoveryKeyInput);
      const encSt = await aijiApi.getEncryptionStatus();
      setEncryptionStatus(encSt);
      if (encSt.mode !== 'e2ee' || !encSt.kdfSalt || !encSt.wrappedDekRecovery) {
        throw new Error('当前账号尚未开启方案二端到端加密');
      }
      const iterations = encSt.kdfIterations || DEFAULT_KDF_ITERATIONS;
      const recKek = await deriveKEK(normalizedRk, encSt.kdfSalt, iterations);
      const rawDek = await unwrapDEK(encSt.wrappedDekRecovery, recKek);
      const material = await buildSessionMaterial(rawDek);

      const newPassKek = await deriveKEK(newMasterPassword, encSt.kdfSalt, iterations);
      const newWrappedPass = await wrapDEK(rawDek, newPassKek);

      const res = await aijiApi.updateE2EEKeys({
        authProof: material.authProof,
        wrappedDekPass: newWrappedPass,
        viaRecovery: true,
      });

      // Also unlock the workspace immediately if it was locked
      const rawBoot = lockedRawBootstrapRef.current || (await aijiApi.bootstrap());
      const opened = await openPulledPayload(rawBoot, material.dekKey);

      e2eeMaterialRef.current = material;
      unlockedUserIdRef.current = currentUser.id;
      encryptionModeRef.current = 'e2ee';
      lockedRawBootstrapRef.current = null;
      e2eeLockedRef.current = false;
      setE2eeLocked(false);
      setEncryptionStatus(res.encryption);
      setBundle(normalizeBundle(opened));
      cursorRef.current = rawBoot.serverTime || Date.now();
      setLastSyncedAt(Date.now());
      setSyncStatus('synced');
      markDrillVerifiedForUser(currentUser.id);
      setEncryptionModalOpen(false);

      setRecoveryKitPrompt({
        kind: 'recovery_reset',
        masterPassword: newMasterPassword,
        recoveryKey: normalizedRk,
        emailSent: res.emailSent,
        maskedEmail: res.encryption.email,
      });
    },
    [currentUser, isAuthenticated, markDrillVerifiedForUser]
  );

  const disableE2EE = useCallback(
    async (masterPassword: string) => {
      if (!isAuthenticated || !currentUser) {
        throw new Error('请先登录账号');
      }
      if (pendingQueueRef.current.length > 0 || Boolean(coalescedPayloadRef.current)) {
        const flushed = await flushWriteQueue({ silent: false, drainCoalesced: true });
        if (!flushed) {
          throw new Error('仍有未入库修改等待写入，请待网络同步完成后再切回方案一');
        }
      }
      const encSt = await aijiApi.getEncryptionStatus();
      if (encSt.mode !== 'e2ee' || !encSt.kdfSalt || !encSt.wrappedDekPass) {
        throw new Error('当前账号已处于方案一');
      }
      const iterations = encSt.kdfIterations || DEFAULT_KDF_ITERATIONS;
      const kek = await deriveKEK(masterPassword, encSt.kdfSalt, iterations);
      let rawDek: Uint8Array;
      try {
        rawDek = await unwrapDEK(encSt.wrappedDekPass, kek);
      } catch {
        throw new Error('独立加密主密码不正确，无法切回方案一');
      }
      const material = await buildSessionMaterial(rawDek);

      let plainBundle = bundleRef.current;
      if (e2eeLockedRef.current || !e2eeMaterialRef.current) {
        const rawBoot = lockedRawBootstrapRef.current || (await aijiApi.bootstrap());
        const opened = await openPulledPayload(rawBoot, material.dekKey);
        plainBundle = normalizeBundle(opened);
      }

      setSyncStatus('syncing');
      const res = await aijiApi.disableE2EE({
        authProof: material.authProof,
        bundle: plainBundle,
      });

      e2eeMaterialRef.current = null;
      unlockedUserIdRef.current = null;
      encryptionModeRef.current = 'server';
      lockedRawBootstrapRef.current = null;
      e2eeLockedRef.current = false;
      setE2eeLocked(false);
      setE2eeDrillDue(false);
      setE2eeManualDrillOpen(false);
      setEncryptionStatus(res.encryption);
      setBundle(normalizeBundle(res.bundle));
      cursorRef.current = res.bundle.serverTime || Date.now();
      setLastSyncedAt(Date.now());
      setSyncStatus('synced');
      setEncryptionModalOpen(false);
      notify('已切回方案一（服务端 AES-256-GCM 透明落盘加密）');
    },
    [currentUser, flushWriteQueue, isAuthenticated, notify]
  );

  const verifyE2EEPassword = useCallback(
    async (masterPassword: string) => {
      if (!currentUser) {
        throw new Error('请先登录账号');
      }
      const encSt =
        encryptionStatus.mode === 'e2ee' && encryptionStatus.kdfSalt && encryptionStatus.wrappedDekPass
          ? encryptionStatus
          : await aijiApi.getEncryptionStatus();
      if (encSt.mode !== 'e2ee' || !encSt.kdfSalt || !encSt.wrappedDekPass) {
        setE2eeDrillDue(false);
        setE2eeManualDrillOpen(false);
        return;
      }
      const kek = await deriveKEK(
        masterPassword,
        encSt.kdfSalt,
        encSt.kdfIterations || DEFAULT_KDF_ITERATIONS
      );
      try {
        await unwrapDEK(encSt.wrappedDekPass, kek);
      } catch {
        throw new Error('独立加密主密码验证未通过，请仔细回想；若确实遗忘，请立即使用应急恢复密钥重设！');
      }
      markDrillVerifiedForUser(currentUser.id);
      notify('独立加密主密码验证通过！记忆强化周期已重置');
    },
    [currentUser, encryptionStatus, markDrillVerifiedForUser, notify]
  );

  const setE2EEDrillIntervalHours = useCallback(
    (hours: DrillIntervalHours) => {
      if (!currentUser) return;
      const cur = readDrillState(currentUser.id);
      const next: StoredDrillState = {
        intervalHours: hours,
        lastVerifiedAt: cur.lastVerifiedAt || Date.now(),
        snoozedUntil: 0,
      };
      writeDrillState(currentUser.id, next);
      setE2eeDrillIntervalState(hours);
      const dueTime = next.lastVerifiedAt + hours * 3600_000;
      setE2eeDrillDue(Date.now() >= dueTime);
      notify('已更新独立密码防遗忘提醒间隔');
    },
    [currentUser, notify]
  );

  const triggerE2EEDrillNow = useCallback(() => {
    if (encryptionModeRef.current !== 'e2ee') return;
    setE2eeManualDrillOpen(true);
  }, []);

  const snoozeE2EEDrill = useCallback(() => {
    setE2eeManualDrillOpen(false);
    if (!currentUser) return;
    const cur = readDrillState(currentUser.id);
    const next: StoredDrillState = {
      ...cur,
      snoozedUntil: Date.now() + 10 * 60_000,
    };
    writeDrillState(currentUser.id, next);
    setE2eeDrillDue(false);
    notify('已推迟 10 分钟，稍后将继续提醒你验证独立加密主密码', 'info');
  }, [currentUser, notify]);

  /* ---------------- ACCOUNT AUTH ---------------- */
  const loginAccount = async (username: string, password: string) => {
    try {
      const res = await aijiApi.login(username, password);
      purgeLegacyBrowserDataCache();
      e2eeMaterialRef.current = null;
      unlockedUserIdRef.current = null;
      setAuthToken(res.token);
      setGuestEditPromptOpen(false);
      hasBootstrappedRef.current = false;
      await loadBootstrapFromServer({ forceDiscardPending: true });
      notify(`欢迎回来，${res.user.nickname}！已直连云端数据库`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '登录失败', 'error');
      throw err;
    }
  };

  const loginTrialAccount = async () => {
    const trialU = authConfig.trialUsername || 'demo';
    const trialP = authConfig.trialPassword || 'demo123456';
    try {
      const res = await aijiApi.login(trialU, trialP);
      purgeLegacyBrowserDataCache();
      e2eeMaterialRef.current = null;
      unlockedUserIdRef.current = null;
      setAuthToken(res.token);
      setGuestEditPromptOpen(false);
      hasBootstrappedRef.current = false;
      await loadBootstrapFromServer({ forceDiscardPending: true });
      notify(`已进入非管理员试用账号 (@${res.user.username})，现在可自由体验完整编辑与实时入库功能！`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '试用账号登录失败', 'error');
      throw err;
    }
  };

  const sendVerificationCode = async (
    email: string,
    purpose: 'register' | 'reset_password' | 'bind_email'
  ) => {
    try {
      const res = await aijiApi.sendEmailCode(email, purpose);
      notify(res.message || '验证码已发送至邮箱');
    } catch (err) {
      notify(err instanceof Error ? err.message : '发送验证码失败', 'error');
      throw err;
    }
  };

  const registerAccount = async (input: {
    username: string;
    email: string;
    emailCode: string;
    password: string;
    nickname: string;
  }) => {
    try {
      const res = await aijiApi.register(input);
      purgeLegacyBrowserDataCache();
      e2eeMaterialRef.current = null;
      unlockedUserIdRef.current = null;
      setAuthToken(res.token);
      setGuestEditPromptOpen(false);
      hasBootstrappedRef.current = false;
      await loadBootstrapFromServer({ forceDiscardPending: true });
      notify(`个人账号 @${res.user.username} 注册成功，数据已直连云端数据库！`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '注册失败', 'error');
      throw err;
    }
  };

  const resetPasswordWithEmail = async (
    email: string,
    emailCode: string,
    newPassword: string
  ) => {
    try {
      const res = await aijiApi.resetPassword({ email, emailCode, newPassword });
      purgeLegacyBrowserDataCache();
      e2eeMaterialRef.current = null;
      unlockedUserIdRef.current = null;
      setAuthToken(res.token);
      setGuestEditPromptOpen(false);
      hasBootstrappedRef.current = false;
      await loadBootstrapFromServer({ forceDiscardPending: true });
      notify(`密码重置成功，已为你自动登录账号 @${res.user.username}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '重置密码失败', 'error');
      throw err;
    }
  };

  const bindUserEmail = async (email: string, emailCode: string) => {
    try {
      const res = await aijiApi.bindEmail({ email, emailCode });
      setCurrentUser(res.user);
      void refreshEncryptionStatus();
      notify('安全邮箱绑定更新成功');
    } catch (err) {
      notify(err instanceof Error ? err.message : '绑定邮箱失败', 'error');
      throw err;
    }
  };

  const changeUserPassword = async (oldPassword: string, newPassword: string) => {
    try {
      await aijiApi.changePassword({ oldPassword, newPassword });
      notify('登录密码修改成功');
    } catch (err) {
      notify(err instanceof Error ? err.message : '修改密码失败', 'error');
      throw err;
    }
  };

  const logoutAccount = () => {
    if (
      (pendingQueueRef.current.length > 0 || Boolean(coalescedPayloadRef.current)) &&
      !window.confirm('当前仍有修改尚未写入云端数据库，退出账号将丢弃这些未入库修改，确定继续退出吗？')
    ) {
      return;
    }
    purgeLegacyBrowserDataCache();
    e2eeMaterialRef.current = null;
    unlockedUserIdRef.current = null;
    lockedRawBootstrapRef.current = null;
    encryptionModeRef.current = 'server';
    e2eeLockedRef.current = false;
    setE2eeLocked(false);
    setE2eeDrillDue(false);
    setE2eeManualDrillOpen(false);
    setRecoveryKitPrompt(null);
    setEncryptionModalOpen(false);
    setAuthToken(null);
    setBundle(createEmptyMemoryState());
    hasBootstrappedRef.current = false;
    void loadBootstrapFromServer({ forceDiscardPending: true });
    notify('已退出账号，当前进入未登录只读浏览模式', 'info');
  };

  const activeGoods = useMemo(
    () => bundle.goods.filter((g) => !g.deleteDate),
    [bundle.goods]
  );

  const activeSubscriptions = useMemo(
    () => bundle.subscriptions.filter((s) => !s.deleteDate),
    [bundle.subscriptions]
  );

  const activeWealthAccounts = useMemo(
    () => bundle.wealthAccounts.filter((w) => !w.deleteDate),
    [bundle.wealthAccounts]
  );

  const awardMissionIfEligible = (
    draftSettings: WorkbenchSettings,
    missionId: string,
    pts: number
  ): WorkbenchSettings => {
    if (draftSettings.completedMissions.includes(missionId)) return draftSettings;
    return {
      ...draftSettings,
      points: draftSettings.points + pts,
      completedMissions: [...draftSettings.completedMissions, missionId],
    };
  };

  const updateSettings = (patch: Partial<WorkbenchSettings>) => {
    if (!guardAuthenticatedWrite()) return;
    const nextSettings = { ...bundle.settings, ...patch };
    setBundle((prev) => ({ ...prev, settings: nextSettings }));
    dispatchDeltaPush({ settings: nextSettings });
  };

  const updateExchangeRate = (code: CurrencyCode, rateToCny: number) => {
    if (!guardAuthenticatedWrite()) return;
    if (!(rateToCny > 0)) return;
    const nextRates = { ...bundle.exchangeRates, [code]: rateToCny };
    setBundle((prev) => ({ ...prev, exchangeRates: nextRates }));
    dispatchDeltaPush({ exchangeRates: nextRates });
    notify(`${code} 参考汇率已更新为 ${rateToCny}`);
  };

  const refreshLiveExchangeRates = async (): Promise<boolean> => {
    if (!guardAuthenticatedWrite()) return false;
    try {
      const resp = await fetch('https://open.er-api.com/v6/latest/CNY');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (data && data.rates) {
        const nextRates = { ...bundle.exchangeRates, CNY: 1 };
        (Object.keys(nextRates) as CurrencyCode[]).forEach((code) => {
          if (code === 'CNY') return;
          const cnyToTarget = data.rates[code];
          if (typeof cnyToTarget === 'number' && cnyToTarget > 0) {
            nextRates[code] = Math.round((1 / cnyToTarget) * 10000) / 10000;
          }
        });
        setBundle((prev) => ({ ...prev, exchangeRates: nextRates }));
        dispatchDeltaPush({ exchangeRates: nextRates });
        notify('已从 ExchangeRate-API 更新实时参考汇率并同步入库');
        return true;
      }
      return false;
    } catch {
      notify('实时汇率获取失败，当前使用已保存汇率表', 'info');
      return false;
    }
  };

  const saveGoods: WorkbenchContextValue['saveGoods'] = (itemInput, reminderCfg) => {
    const nextId = itemInput.id ?? Math.max(100, ...bundle.goods.map((g) => g.id)) + 1;
    const maxSort = Math.max(0, ...bundle.goods.map((g) => g.sortOrder || 0));
    const savedItem: GoodsItem = {
      ...itemInput,
      id: nextId,
      sortOrder: itemInput.sortOrder ?? maxSort + 1,
    };
    if (!guardAuthenticatedWrite()) return savedItem;

    const touchedReminders: ReminderRule[] = [];
    let nextReminders = [...bundle.reminders];
    if (reminderCfg) {
      const existingIdx = nextReminders.findIndex(
        (r) => r.sourceType === 'goods' && r.sourceId === nextId && r.eventType === 'warranty'
      );
      if (savedItem.warrantyDate && reminderCfg.enabled) {
        const rule: ReminderRule = {
          id: existingIdx >= 0 ? nextReminders[existingIdx].id : Date.now(),
          sourceType: 'goods',
          sourceId: nextId,
          eventType: 'warranty',
          enabled: true,
          daysBefore: reminderCfg.daysBefore,
          reminderTime: reminderCfg.reminderTime,
          createdAt: existingIdx >= 0 ? nextReminders[existingIdx].createdAt : Date.now(),
          updatedAt: Date.now(),
        };
        if (existingIdx >= 0) nextReminders[existingIdx] = rule;
        else nextReminders.push(rule);
        touchedReminders.push(rule);
      } else if (existingIdx >= 0) {
        const disabled = {
          ...nextReminders[existingIdx],
          enabled: false,
          updatedAt: Date.now(),
        };
        nextReminders[existingIdx] = disabled;
        touchedReminders.push(disabled);
      }
    }

    const nextSettings = awardMissionIfEligible(bundle.settings, 'first_goods', 50);

    setBundle((prev) => {
      const exists = prev.goods.some((g) => g.id === nextId);
      return {
        ...prev,
        goods: exists
          ? prev.goods.map((g) => (g.id === nextId ? savedItem : g))
          : [savedItem, ...prev.goods],
        reminders: nextReminders,
        settings: nextSettings,
      };
    });

    dispatchDeltaPush({
      goods: [savedItem],
      reminders: touchedReminders.length > 0 ? touchedReminders : undefined,
      settings: nextSettings !== bundle.settings ? nextSettings : undefined,
    });
    notify(itemInput.id ? '物品修改已同步保存' : `新成员「${itemInput.name}」已同步入库`);
    return savedItem;
  };

  const deleteGoods = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    setBundle((prev) => ({
      ...prev,
      goods: prev.goods.map((g) => (g.id === id ? { ...g, deleteDate: todayISO() } : g)),
    }));
    dispatchDeltaPush({ deletions: [{ table: 'goods', id }] });
    notify('物品记录已删除', 'info');
  };

  const toggleGoodsFavorite = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.goods.find((g) => g.id === id);
    if (!target) return;
    const updated = { ...target, favorite: !target.favorite };
    setBundle((prev) => ({
      ...prev,
      goods: prev.goods.map((g) => (g.id === id ? updated : g)),
    }));
    dispatchDeltaPush({ goods: [updated] });
  };

  const reorderGoods = (orderedIds: number[]) => {
    if (!guardAuthenticatedWrite()) return;
    const rank = new Map(orderedIds.map((id, idx) => [id, idx + 1]));
    const changed: GoodsItem[] = [];
    const nextGoods = bundle.goods.map((g) => {
      if (rank.has(g.id)) {
        const u = { ...g, sortOrder: rank.get(g.id)! };
        changed.push(u);
        return u;
      }
      return g;
    });
    setBundle((prev) => ({ ...prev, goods: nextGoods }));
    if (changed.length > 0) dispatchDeltaPush({ goods: changed });
  };

  const addGoodsUsage = (
    goodsId: number,
    delta: number,
    occurredAt?: number,
    note?: string
  ): boolean => {
    if (!guardAuthenticatedWrite()) return false;
    if (delta === 0) return false;
    const target = bundle.goods.find((g) => g.id === goodsId);
    if (!target) return false;
    const currentCount = target.useCount ?? 0;
    if (currentCount + delta < 0) {
      notify('使用次数不能减为负数', 'error');
      return false;
    }
    const ts = occurredAt ?? Date.now();
    if (ts > Date.now() + 60000) {
      notify('补录时间不能晚于当前时间', 'error');
      return false;
    }
    const nextId = Math.max(0, ...bundle.goodsUsage.map((u) => u.id)) + 1;
    const rec: GoodsUsageRecord = {
      id: nextId,
      goodsId,
      delta,
      occurredAt: ts,
      createdAt: Date.now(),
      archived: false,
      note,
    };
    const updatedGoods: GoodsItem = {
      ...target,
      useCount: Math.max(0, (target.useCount ?? 0) + delta),
    };
    setBundle((prev) => ({
      ...prev,
      goods: prev.goods.map((g) => (g.id === goodsId ? updatedGoods : g)),
      goodsUsage: [rec, ...prev.goodsUsage],
    }));
    dispatchDeltaPush({ goods: [updatedGoods], goodsUsage: [rec] });
    notify(`${delta > 0 ? '+' : ''}${delta} 次使用已记录`);
    return true;
  };

  const updateUsageTimestamp = (usageId: number, newOccurredAt: number) => {
    if (!guardAuthenticatedWrite()) return;
    if (newOccurredAt > Date.now() + 60000) {
      notify('记录时间不能晚于当前时间', 'error');
      return;
    }
    const rec = bundle.goodsUsage.find((u) => u.id === usageId);
    if (!rec) return;
    const updated = { ...rec, occurredAt: newOccurredAt };
    setBundle((prev) => ({
      ...prev,
      goodsUsage: prev.goodsUsage.map((u) => (u.id === usageId ? updated : u)),
    }));
    dispatchDeltaPush({ goodsUsage: [updated] });
    notify('使用记录时间已更新（累计次数不变）');
  };

  const undoGoodsUsage = (usageId: number): boolean => {
    if (!guardAuthenticatedWrite()) return false;
    const rec = bundle.goodsUsage.find((u) => u.id === usageId);
    if (!rec || rec.undoneAt) return false;
    const item = bundle.goods.find((g) => g.id === rec.goodsId);
    if (item && (item.useCount ?? 0) - rec.delta < 0) {
      notify('撤销后累计次数将小于零，请先核对后续记录', 'error');
      return false;
    }
    const updatedUsage: GoodsUsageRecord = { ...rec, undoneAt: Date.now() };
    const updatedGoods = item
      ? { ...item, useCount: Math.max(0, (item.useCount ?? 0) - rec.delta) }
      : undefined;

    setBundle((prev) => ({
      ...prev,
      goods: updatedGoods
        ? prev.goods.map((g) => (g.id === updatedGoods.id ? updatedGoods : g))
        : prev.goods,
      goodsUsage: prev.goodsUsage.map((u) => (u.id === usageId ? updatedUsage : u)),
    }));
    dispatchDeltaPush({
      goods: updatedGoods ? [updatedGoods] : undefined,
      goodsUsage: [updatedUsage],
    });
    notify('已撤销该笔使用变动（保留撤销痕迹）', 'info');
    return true;
  };

  const deleteGoodsUsage = (usageId: number): boolean => {
    if (!guardAuthenticatedWrite()) return false;
    const rec = bundle.goodsUsage.find((u) => u.id === usageId);
    if (!rec) return false;
    const isEffective = !rec.undoneAt && !rec.archived;
    const item = bundle.goods.find((g) => g.id === rec.goodsId);
    if (isEffective && item && (item.useCount ?? 0) - rec.delta < 0) {
      notify('删除后累计次数将小于零，请先核对后续记录', 'error');
      return false;
    }
    const updatedGoods =
      isEffective && item
        ? { ...item, useCount: Math.max(0, (item.useCount ?? 0) - rec.delta) }
        : undefined;

    setBundle((prev) => ({
      ...prev,
      goods: updatedGoods
        ? prev.goods.map((g) => (g.id === updatedGoods.id ? updatedGoods : g))
        : prev.goods,
      goodsUsage: prev.goodsUsage.filter((u) => u.id !== usageId),
    }));
    dispatchDeltaPush({
      goods: updatedGoods ? [updatedGoods] : undefined,
      deletions: [{ table: 'goodsUsage', id: usageId }],
    });
    notify('使用明细记录已删除', 'info');
    return true;
  };

  const saveGoodsCategory: WorkbenchContextValue['saveGoodsCategory'] = ({
    id,
    title,
    iconName,
  }) => {
    if (!guardAuthenticatedWrite()) return;
    const clean = title.trim();
    if (!clean) return;
    if (id) {
      const target = bundle.goodsCategories.find((c) => c.id === id);
      if (!target) return;
      const updated = { ...target, title: clean, iconName };
      setBundle((prev) => ({
        ...prev,
        goodsCategories: prev.goodsCategories.map((c) => (c.id === id ? updated : c)),
      }));
      dispatchDeltaPush({ goodsCategories: [updated] });
    } else {
      const nextId = Math.max(0, ...bundle.goodsCategories.map((c) => c.id)) + 1;
      const maxOrder = Math.max(0, ...bundle.goodsCategories.map((c) => c.sortOrder));
      const created: GoodsCategory = {
        id: nextId,
        title: clean,
        sortOrder: maxOrder + 1,
        status: 1,
        iconName,
      };
      setBundle((prev) => ({
        ...prev,
        goodsCategories: [...prev.goodsCategories, created],
      }));
      dispatchDeltaPush({ goodsCategories: [created] });
    }
    notify(id ? '分类已更新' : `分类「${clean}」已创建`);
  };

  const deleteGoodsCategory = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    const affectedGoods = bundle.goods
      .filter((g) => g.categoryId === id)
      .map((g) => ({ ...g, categoryId: 0 }));
    setBundle((prev) => ({
      ...prev,
      goodsCategories: prev.goodsCategories.filter((c) => c.id !== id),
      goods: prev.goods.map((g) => (g.categoryId === id ? { ...g, categoryId: 0 } : g)),
    }));
    dispatchDeltaPush({
      goods: affectedGoods.length > 0 ? affectedGoods : undefined,
      deletions: [{ table: 'goodsCategories', id }],
    });
    notify('分类已删除，关联物品已移入「未分类」', 'info');
  };

  const reorderGoodsCategories = (orderedIds: number[]) => {
    if (!guardAuthenticatedWrite()) return;
    const rank = new Map(orderedIds.map((id, i) => [id, i + 1]));
    const updated = [...bundle.goodsCategories]
      .map((c) => (rank.has(c.id) ? { ...c, sortOrder: rank.get(c.id)! } : c))
      .sort((a, b) => a.sortOrder - b.sortOrder);
    setBundle((prev) => ({ ...prev, goodsCategories: updated }));
    dispatchDeltaPush({ goodsCategories: updated });
  };

  const saveSubscription: WorkbenchContextValue['saveSubscription'] = (subInput, reminders) => {
    const nowTs = Date.now();
    const nextId = subInput.id ?? Math.max(200, ...bundle.subscriptions.map((s) => s.id)) + 1;
    const prevSub = bundle.subscriptions.find((s) => s.id === nextId);

    const savedSub: SubscriptionItem = {
      ...subInput,
      id: nextId,
      createdAt: prevSub ? prevSub.createdAt : nowTs,
      updatedAt: nowTs,
    };
    if (!guardAuthenticatedWrite()) return savedSub;

    let newHistEntry: SubscriptionPriceHistory | undefined;
    if (
      !prevSub ||
      prevSub.billingAmount !== savedSub.billingAmount ||
      prevSub.currency !== savedSub.currency
    ) {
      newHistEntry = {
        id: Math.max(0, ...bundle.subscriptionPriceHistory.map((h) => h.id)) + 1,
        subscriptionId: nextId,
        amount: savedSub.billingAmount,
        currency: savedSub.currency,
        effectiveDate: todayISO(),
        remarks: prevSub ? '价格调整自动归档' : '初始录入价格',
        createdAt: nowTs,
      };
    }

    let nextReminders = [...bundle.reminders];
    const touchedReminders: ReminderRule[] = [];
    const upsertSubReminder = (
      eventType: 'renewal' | 'trial_end',
      dateVal: string | null | undefined,
      cfg?: { enabled: boolean; daysBefore: number; reminderTime: string }
    ) => {
      if (!cfg) return;
      const idx = nextReminders.findIndex(
        (r) =>
          r.sourceType === 'subscription' && r.sourceId === nextId && r.eventType === eventType
      );
      const shouldEnable =
        cfg.enabled &&
        Boolean(dateVal) &&
        savedSub.cycleUnit !== 'lifetime' &&
        savedSub.status === 'active';
      if (shouldEnable) {
        const rule: ReminderRule = {
          id: idx >= 0 ? nextReminders[idx].id : nowTs + Math.floor(Math.random() * 1000),
          sourceType: 'subscription',
          sourceId: nextId,
          eventType,
          enabled: true,
          daysBefore: cfg.daysBefore,
          reminderTime: cfg.reminderTime,
          createdAt: idx >= 0 ? nextReminders[idx].createdAt : nowTs,
          updatedAt: nowTs,
        };
        if (idx >= 0) nextReminders[idx] = rule;
        else nextReminders.push(rule);
        touchedReminders.push(rule);
      } else if (idx >= 0) {
        const dis = { ...nextReminders[idx], enabled: false, updatedAt: nowTs };
        nextReminders[idx] = dis;
        touchedReminders.push(dis);
      }
    };

    upsertSubReminder('renewal', savedSub.nextBillingDate, reminders?.renewal);
    upsertSubReminder('trial_end', savedSub.trialEndDate, reminders?.trial);

    if (savedSub.status === 'cancelled' || savedSub.cycleUnit === 'lifetime') {
      nextReminders = nextReminders.map((r) => {
        if (r.sourceType === 'subscription' && r.sourceId === nextId && r.enabled) {
          const dis = { ...r, enabled: false, updatedAt: nowTs };
          touchedReminders.push(dis);
          return dis;
        }
        return r;
      });
    }

    const nextSettings = awardMissionIfEligible(bundle.settings, 'first_sub', 50);

    setBundle((prev) => ({
      ...prev,
      subscriptions: prevSub
        ? prev.subscriptions.map((s) => (s.id === nextId ? savedSub : s))
        : [savedSub, ...prev.subscriptions],
      subscriptionPriceHistory: newHistEntry
        ? [newHistEntry, ...prev.subscriptionPriceHistory]
        : prev.subscriptionPriceHistory,
      reminders: nextReminders,
      settings: nextSettings,
    }));

    dispatchDeltaPush({
      subscriptions: [savedSub],
      subscriptionPriceHistory: newHistEntry ? [newHistEntry] : undefined,
      reminders: touchedReminders.length > 0 ? touchedReminders : undefined,
      settings: nextSettings !== bundle.settings ? nextSettings : undefined,
    });
    notify(subInput.id ? '订阅信息已更新' : `订阅「${subInput.name}」已同步添加`);
    return savedSub;
  };

  const deleteSubscription = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    const remIds = bundle.reminders
      .filter((r) => r.sourceType === 'subscription' && r.sourceId === id)
      .map((r) => r.id);
    setBundle((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.map((s) =>
        s.id === id ? { ...s, deleteDate: todayISO() } : s
      ),
      reminders: prev.reminders.filter(
        (r) => !(r.sourceType === 'subscription' && r.sourceId === id)
      ),
    }));
    dispatchDeltaPush({
      deletions: [
        { table: 'subscriptions', id },
        ...remIds.map((rid) => ({ table: 'reminders' as const, id: rid })),
      ],
    });
    notify('订阅已删除', 'info');
  };

  const saveSubscriptionCategory = (title: string, id?: number) => {
    if (!guardAuthenticatedWrite()) return;
    const clean = title.trim();
    if (!clean) return;
    if (id) {
      const oldCat = bundle.subscriptionCategories.find((c) => c.id === id);
      if (!oldCat) return;
      const updated = { ...oldCat, title: clean };
      const affectedSubs = bundle.subscriptions
        .filter((s) => s.category === oldCat.title)
        .map((s) => ({ ...s, category: clean, updatedAt: Date.now() }));
      setBundle((prev) => ({
        ...prev,
        subscriptionCategories: prev.subscriptionCategories.map((c) =>
          c.id === id ? updated : c
        ),
        subscriptions: prev.subscriptions.map((s) =>
          s.category === oldCat.title ? { ...s, category: clean } : s
        ),
      }));
      dispatchDeltaPush({
        subscriptionCategories: [updated],
        subscriptions: affectedSubs.length > 0 ? affectedSubs : undefined,
      });
    } else {
      if (
        bundle.subscriptionCategories.some(
          (c) => c.title.toLowerCase() === clean.toLowerCase()
        )
      )
        return;
      const nextId = Math.max(0, ...bundle.subscriptionCategories.map((c) => c.id)) + 1;
      const maxSort = Math.max(
        0,
        ...bundle.subscriptionCategories.map((c) => c.sortOrder)
      );
      const created: SubscriptionCategory = {
        id: nextId,
        title: clean,
        sortOrder: maxSort + 1,
        status: 1,
      };
      setBundle((prev) => ({
        ...prev,
        subscriptionCategories: [...prev.subscriptionCategories, created],
      }));
      dispatchDeltaPush({ subscriptionCategories: [created] });
    }
    notify(id ? '订阅分类已重命名' : `订阅分类「${clean}」已添加`);
  };

  const toggleSubscriptionCategoryStatus = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.subscriptionCategories.find((c) => c.id === id);
    if (!target) return;
    const updated = { ...target, status: target.status === 1 ? 0 : 1 };
    setBundle((prev) => ({
      ...prev,
      subscriptionCategories: prev.subscriptionCategories.map((c) =>
        c.id === id ? updated : c
      ),
    }));
    dispatchDeltaPush({ subscriptionCategories: [updated] });
  };

  const deleteSubscriptionCategory = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.subscriptionCategories.find((c) => c.id === id);
    const affectedSubs = target
      ? bundle.subscriptions
          .filter((s) => s.category === target.title)
          .map((s) => ({ ...s, category: '未分类', updatedAt: Date.now() }))
      : [];
    setBundle((prev) => ({
      ...prev,
      subscriptionCategories: prev.subscriptionCategories.filter((c) => c.id !== id),
      subscriptions: target
        ? prev.subscriptions.map((s) =>
            s.category === target.title ? { ...s, category: '未分类' } : s
          )
        : prev.subscriptions,
    }));
    dispatchDeltaPush({
      subscriptions: affectedSubs.length > 0 ? affectedSubs : undefined,
      deletions: [{ table: 'subscriptionCategories', id }],
    });
    notify('订阅分类已删除', 'info');
  };

  const addSubscriptionPayment: WorkbenchContextValue['addSubscriptionPayment'] = (pInput) => {
    if (!guardAuthenticatedWrite()) return;
    const nextId = Math.max(300, ...bundle.subscriptionPayments.map((p) => p.id)) + 1;
    const created: SubscriptionPayment = {
      ...pInput,
      id: nextId,
      createdAt: Date.now(),
    };
    setBundle((prev) => ({
      ...prev,
      subscriptionPayments: [created, ...prev.subscriptionPayments],
    }));
    dispatchDeltaPush({ subscriptionPayments: [created] });
    notify(pInput.type === 'refund' ? '退款记录已保存，已抵减累计花费' : '订阅账单已记录');
  };

  const updateSubscriptionPaymentStatus = (
    paymentId: number,
    paymentStatus: SubscriptionPayment['paymentStatus']
  ) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.subscriptionPayments.find((p) => p.id === paymentId);
    if (!target) return;
    const updated = { ...target, paymentStatus };
    setBundle((prev) => ({
      ...prev,
      subscriptionPayments: prev.subscriptionPayments.map((p) =>
        p.id === paymentId ? updated : p
      ),
    }));
    dispatchDeltaPush({ subscriptionPayments: [updated] });
    const statusMap = {
      paid: '已确认支付，计入累计花费',
      pending: '已设为待确认',
      skipped: '已跳过本期账单',
      failed: '已标记为扣费失败',
    };
    notify(statusMap[paymentStatus]);
  };

  const deleteSubscriptionPayment = (paymentId: number) => {
    if (!guardAuthenticatedWrite()) return;
    setBundle((prev) => ({
      ...prev,
      subscriptionPayments: prev.subscriptionPayments.filter((p) => p.id !== paymentId),
    }));
    dispatchDeltaPush({ deletions: [{ table: 'subscriptionPayments', id: paymentId }] });
    notify('账单记录已删除，累计金额已同步更新', 'info');
  };

  /* ---------------- WEALTH ACCOUNTS & AUTO-SYNCED REPAYMENTS ---------------- */

  const saveWealthAccount: WorkbenchContextValue['saveWealthAccount'] = (
    accInput,
    reminderCfg
  ) => {
    const nowTs = Date.now();
    const nextId = accInput.id ?? Math.max(900, ...bundle.wealthAccounts.map((w) => w.id)) + 1;
    const prevAcc = bundle.wealthAccounts.find((w) => w.id === nextId);
    const maxSort = Math.max(0, ...bundle.wealthAccounts.map((w) => w.sortOrder || 0));

    const savedAcc: WealthAccount = {
      ...accInput,
      id: nextId,
      sortOrder: accInput.sortOrder ?? prevAcc?.sortOrder ?? maxSort + 1,
      createdAt: prevAcc ? prevAcc.createdAt : nowTs,
      updatedAt: nowTs,
    };
    if (!guardAuthenticatedWrite()) return savedAcc;

    let nextReminders = [...bundle.reminders];
    const touchedReminders: ReminderRule[] = [];
    if (reminderCfg) {
      const evType: ReminderRule['eventType'] =
        savedAcc.kind === 'investment'
          ? 'wealth_maturity'
          : savedAcc.kind === 'credit'
          ? 'credit_due'
          : 'loan_due';
      const idx = nextReminders.findIndex(
        (r) => r.sourceType === 'wealth' && r.sourceId === nextId
      );
      const hasTrigger =
        savedAcc.status === 'active' &&
        (savedAcc.kind === 'investment'
          ? Boolean(savedAcc.maturityDate)
          : Boolean(savedAcc.dueDay && savedAcc.dueDay >= 1));

      if (reminderCfg.enabled && hasTrigger) {
        const rule: ReminderRule = {
          id: idx >= 0 ? nextReminders[idx].id : nowTs + Math.floor(Math.random() * 1000),
          sourceType: 'wealth',
          sourceId: nextId,
          eventType: evType,
          enabled: true,
          daysBefore: reminderCfg.daysBefore,
          reminderTime: reminderCfg.reminderTime,
          createdAt: idx >= 0 ? nextReminders[idx].createdAt : nowTs,
          updatedAt: nowTs,
        };
        if (idx >= 0) nextReminders[idx] = rule;
        else nextReminders.push(rule);
        touchedReminders.push(rule);
      } else if (idx >= 0) {
        const dis = { ...nextReminders[idx], enabled: false, updatedAt: nowTs };
        nextReminders[idx] = dis;
        touchedReminders.push(dis);
      }
    }

    const nextSettings = awardMissionIfEligible(bundle.settings, 'first_wealth', 50);

    setBundle((prev) => ({
      ...prev,
      wealthAccounts: prevAcc
        ? prev.wealthAccounts.map((w) => (w.id === nextId ? savedAcc : w))
        : [...prev.wealthAccounts, savedAcc],
      reminders: nextReminders,
      settings: nextSettings,
    }));

    dispatchDeltaPush({
      wealthAccounts: [savedAcc],
      reminders: touchedReminders.length > 0 ? touchedReminders : undefined,
      settings: nextSettings !== bundle.settings ? nextSettings : undefined,
    });
    notify(accInput.id ? '财富账户已更新并同步' : `财富账户「${savedAcc.name}」已建档同步`);
    return savedAcc;
  };

  const quickUpdateWealthBalance: WorkbenchContextValue['quickUpdateWealthBalance'] = (
    accountId,
    patch
  ) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.wealthAccounts.find((w) => w.id === accountId && !w.deleteDate);
    if (!target) return;
    const updated: WealthAccount = {
      ...target,
      currentValue:
        patch.currentValue !== undefined ? Math.max(0, patch.currentValue) : target.currentValue,
      principal: patch.principal !== undefined ? Math.max(0, patch.principal) : target.principal,
      usedBalance:
        patch.usedBalance !== undefined ? Math.max(0, patch.usedBalance) : target.usedBalance,
      updatedAt: Date.now(),
    };
    setBundle((prev) => ({
      ...prev,
      wealthAccounts: prev.wealthAccounts.map((w) => (w.id === accountId ? updated : w)),
    }));
    dispatchDeltaPush({ wealthAccounts: [updated] });
    notify(`「${target.name}」最新余额/市值已同步更新`);
  };

  const deleteWealthAccount = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    const remIds = bundle.reminders
      .filter((r) => r.sourceType === 'wealth' && r.sourceId === id)
      .map((r) => r.id);
    setBundle((prev) => ({
      ...prev,
      wealthAccounts: prev.wealthAccounts.map((w) =>
        w.id === id ? { ...w, deleteDate: todayISO(), updatedAt: Date.now() } : w
      ),
      reminders: prev.reminders.filter(
        (r) => !(r.sourceType === 'wealth' && r.sourceId === id)
      ),
    }));
    dispatchDeltaPush({
      deletions: [
        { table: 'wealthAccounts', id },
        ...remIds.map((rid) => ({ table: 'reminders' as const, id: rid })),
      ],
    });
    notify('财富账户已删除（历史已同步账本记录保留）', 'info');
  };

  const recordWealthRepayment: WorkbenchContextValue['recordWealthRepayment'] = (input) => {
    if (!guardAuthenticatedWrite()) return null;
    const acc = bundle.wealthAccounts.find((w) => w.id === input.accountId && !w.deleteDate);
    if (!acc || (acc.kind !== 'credit' && acc.kind !== 'loan')) {
      notify('仅信用账户或贷款账户支持记录还款', 'error');
      return null;
    }
    const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
    const principalPart = Math.max(0, round2(input.principalPart));
    const interestPart = Math.max(0, round2(input.interestPart));
    const totalOrigAmount = round2(principalPart + interestPart);
    if (totalOrigAmount <= 0) {
      notify('还款总金额必须大于 0', 'error');
      return null;
    }

    const nowTs = Date.now();
    const rateToCny =
      acc.currency === 'CNY'
        ? 1
        : acc.exchangeRateToCny > 0
        ? acc.exchangeRateToCny
        : bundle.exchangeRates[acc.currency] || 1;
    const cnyAmount = round2(totalOrigAmount * rateToCny);

    let updatedAcc: WealthAccount = { ...acc, updatedAt: nowTs };
    if (acc.kind === 'credit') {
      updatedAcc.usedBalance = Math.max(0, round2(acc.usedBalance - principalPart));
    } else {
      const nextRem = Math.max(0, round2(acc.remainingPrincipal - principalPart));
      const nextPaid = input.isPrepayment
        ? acc.paidPeriods
        : Math.min(
            acc.totalPeriods > 0 ? acc.totalPeriods : acc.paidPeriods + 1,
            acc.paidPeriods + 1
          );
      updatedAcc.remainingPrincipal = nextRem;
      updatedAcc.paidPeriods = nextPaid;
      if (nextRem <= 0) {
        updatedAcc.status = 'settled';
        updatedAcc.monthlyPayment = 0;
      } else if (input.isPrepayment && acc.repaymentMethod !== 'custom' && acc.totalPeriods > nextPaid) {
        updatedAcc.monthlyPayment = estimateLoanInstallment({
          remainingPrincipal: nextRem,
          annualRatePct: acc.annualRate,
          remainingPeriods: Math.max(1, acc.totalPeriods - nextPaid),
          method: acc.repaymentMethod,
        }).monthlyPayment;
      }
    }

    const nextRepayId = Math.max(950, ...bundle.wealthRepayments.map((r) => r.id)) + 1;
    const nextValId = Math.max(500, ...bundle.valueRecords.map((r) => r.id)) + 1;

    const occurredIso = input.occurredDate || todayISO();
    let occurredTs = nowTs;
    if (occurredIso !== todayISO()) {
      const d = parseLocalDate(occurredIso);
      d.setHours(12, 0, 0, 0);
      occurredTs = d.getTime();
    }

    const breakdownText =
      interestPart > 0
        ? `本金 ${formatMoney(principalPart, acc.currency)} + 利息/费 ${formatMoney(
            interestPart,
            acc.currency
          )}`
        : `还款额 ${formatMoney(principalPart, acc.currency)}`;

    const syncedNoteParts = [
      `[财富账户自动同步] ${acc.name}`,
      input.isPrepayment ? '提前还本' : acc.kind === 'credit' ? '信用卡还款' : '按揭/分期还款',
      breakdownText,
      input.note.trim(),
    ].filter(Boolean);

    const syncedValRec: ValueRecord = {
      id: nextValId,
      billType: '支出',
      amount: cnyAmount,
      type: 'repay',
      category: REPAYMENT_SYNC_CATEGORY,
      tags: [
        acc.subtype || (acc.kind === 'credit' ? '信用还款' : '贷款还款'),
        input.isPrepayment ? '提前还本' : '自动同步',
      ],
      note: syncedNoteParts.join(' · '),
      isAutoSync: true,
      syncSourceType: acc.kind === 'credit' ? 'credit_repayment' : 'loan_repayment',
      syncAccountId: acc.id,
      syncRepaymentId: nextRepayId,
      createdAt: occurredTs,
    };

    const repayRec: WealthRepaymentRecord = {
      id: nextRepayId,
      accountId: acc.id,
      accountKind: acc.kind,
      accountName: acc.name,
      amount: totalOrigAmount,
      principalPart,
      interestPart,
      currency: acc.currency,
      exchangeRateToCny: rateToCny,
      occurredDate: occurredIso,
      isPrepayment: input.isPrepayment,
      linkedValueRecordId: nextValId,
      note: input.note.trim() || breakdownText,
      createdAt: nowTs,
    };

    setBundle((prev) => ({
      ...prev,
      wealthAccounts: prev.wealthAccounts.map((w) => (w.id === acc.id ? updatedAcc : w)),
      wealthRepayments: [repayRec, ...prev.wealthRepayments],
      valueRecords: [syncedValRec, ...prev.valueRecords],
    }));

    dispatchDeltaPush({
      wealthAccounts: [updatedAcc],
      wealthRepayments: [repayRec],
      valueRecords: [syncedValRec],
    });

    notify(
      `已打卡还款 ${formatMoney(totalOrigAmount, acc.currency)}，并自动同步至价值账本「${REPAYMENT_SYNC_CATEGORY}」`
    );
    return repayRec;
  };

  const revokeWealthRepayment = (repaymentId: number) => {
    if (!guardAuthenticatedWrite()) return;
    const rep = bundle.wealthRepayments.find((r) => r.id === repaymentId);
    if (!rep) return;
    const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
    const acc = bundle.wealthAccounts.find((w) => w.id === rep.accountId && !w.deleteDate);
    let updatedAcc: WealthAccount | undefined;

    if (acc) {
      const nowTs = Date.now();
      if (acc.kind === 'credit') {
        updatedAcc = {
          ...acc,
          usedBalance: round2(acc.usedBalance + rep.principalPart),
          status: 'active',
          updatedAt: nowTs,
        };
      } else if (acc.kind === 'loan') {
        const restoredRem = round2(acc.remainingPrincipal + rep.principalPart);
        const restoredPaid = rep.isPrepayment
          ? acc.paidPeriods
          : Math.max(0, acc.paidPeriods - 1);
        let nextMonthly = acc.monthlyPayment;
        if ((acc.status === 'settled' || rep.isPrepayment) && acc.repaymentMethod !== 'custom' && acc.totalPeriods > restoredPaid) {
          nextMonthly = estimateLoanInstallment({
            remainingPrincipal: restoredRem,
            annualRatePct: acc.annualRate,
            remainingPeriods: Math.max(1, acc.totalPeriods - restoredPaid),
            method: acc.repaymentMethod,
          }).monthlyPayment;
        }
        updatedAcc = {
          ...acc,
          remainingPrincipal: restoredRem,
          paidPeriods: restoredPaid,
          monthlyPayment: nextMonthly,
          status: restoredRem > 0 ? 'active' : acc.status,
          updatedAt: nowTs,
        };
      }
    }

    const deletions: { table: 'wealthRepayments' | 'valueRecords'; id: number }[] = [
      { table: 'wealthRepayments', id: repaymentId },
    ];
    if (rep.linkedValueRecordId > 0) {
      deletions.push({ table: 'valueRecords', id: rep.linkedValueRecordId });
    }

    setBundle((prev) => ({
      ...prev,
      wealthAccounts: updatedAcc
        ? prev.wealthAccounts.map((w) => (w.id === updatedAcc!.id ? updatedAcc! : w))
        : prev.wealthAccounts,
      wealthRepayments: prev.wealthRepayments.filter((r) => r.id !== repaymentId),
      valueRecords:
        rep.linkedValueRecordId > 0
          ? prev.valueRecords.filter((v) => v.id !== rep.linkedValueRecordId)
          : prev.valueRecords,
    }));

    dispatchDeltaPush({
      wealthAccounts: updatedAcc ? [updatedAcc] : undefined,
      deletions,
    });

    notify('已撤销该笔还款：待还余额已回退，价值账本同步记录已联动移除', 'info');
  };

  /* ---------------- VALUE LEDGER (WITH LOCKED REPAYMENT CATEGORY GUARD) ---------------- */

  const saveValueRecord: WorkbenchContextValue['saveValueRecord'] = (rec) => {
    if (!guardAuthenticatedWrite()) return;
    if (
      rec.isAutoSync ||
      rec.type === 'repay' ||
      (rec.category && rec.category.trim() === REPAYMENT_SYNC_CATEGORY)
    ) {
      notify(
        `「${REPAYMENT_SYNC_CATEGORY}」为只读自动同步类目，不可手动录入或编辑，请前往「财富账户」记录还款自动生成`,
        'error'
      );
      return;
    }
    if (rec.id) {
      const existing = bundle.valueRecords.find((r) => r.id === rec.id);
      if (existing && isRepaymentValueRecord(existing)) {
        notify('自动同步的还款支出记录为只读锁定状态，不可手动编辑', 'error');
        return;
      }
    }
    const cleanCat =
      (rec.category || '').trim() || (rec.billType === '支出' ? '日常消费' : '其他收入');
    const nextId = rec.id ?? Math.max(500, ...bundle.valueRecords.map((r) => r.id)) + 1;
    const item: ValueRecord = { ...rec, category: cleanCat, id: nextId };
    let nextSettings = awardMissionIfEligible(bundle.settings, 'first_value', 30);

    // Automatically persist user-defined custom category into the user's own encrypted settings
    const presetList =
      rec.billType === '支出' ? PRESET_EXPENSE_CATEGORIES : PRESET_INCOME_CATEGORIES;
    const dismissKey = `${rec.billType}:${cleanCat}`;
    if (cleanCat && !presetList.includes(cleanCat) && cleanCat !== REPAYMENT_SYNC_CATEGORY) {
      const prevDismissed = nextSettings.dismissedLedgerCategories || [];
      if (rec.billType === '支出') {
        const prevCustom = nextSettings.customExpenseCategories || [];
        if (!prevCustom.includes(cleanCat) || prevDismissed.includes(dismissKey)) {
          nextSettings = {
            ...nextSettings,
            customExpenseCategories: [
              cleanCat,
              ...prevCustom.filter((c) => c !== cleanCat),
            ].slice(0, 60),
            dismissedLedgerCategories: prevDismissed.filter((k) => k !== dismissKey),
          };
        }
      } else {
        const prevCustom = nextSettings.customIncomeCategories || [];
        if (!prevCustom.includes(cleanCat) || prevDismissed.includes(dismissKey)) {
          nextSettings = {
            ...nextSettings,
            customIncomeCategories: [
              cleanCat,
              ...prevCustom.filter((c) => c !== cleanCat),
            ].slice(0, 60),
            dismissedLedgerCategories: prevDismissed.filter((k) => k !== dismissKey),
          };
        }
      }
    }

    setBundle((prev) => {
      const exists = prev.valueRecords.some((r) => r.id === nextId);
      return {
        ...prev,
        valueRecords: exists
          ? prev.valueRecords.map((r) => (r.id === nextId ? item : r))
          : [item, ...prev.valueRecords],
        settings: nextSettings,
      };
    });
    dispatchDeltaPush({
      valueRecords: [item],
      settings: nextSettings !== bundle.settings ? nextSettings : undefined,
    });
    notify(rec.id ? '价值账本记录已更新' : `已记一笔${rec.billType} · ¥${rec.amount}`);
  };

  const deleteValueRecord = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.valueRecords.find((r) => r.id === id);
    if (target && isRepaymentValueRecord(target)) {
      notify(
        '该支出由财富账户还款自动同步锁定，如需撤销请前往「财富账户 → 还款同步流水」联动回退',
        'info'
      );
      return;
    }
    setBundle((prev) => ({
      ...prev,
      valueRecords: prev.valueRecords.filter((r) => r.id !== id),
    }));
    dispatchDeltaPush({ deletions: [{ table: 'valueRecords', id }] });
    notify('账本记录已移除', 'info');
  };

  const saveMoodLog: WorkbenchContextValue['saveMoodLog'] = (mood) => {
    if (!guardAuthenticatedWrite()) return;
    const nextId = mood.id ?? Math.max(600, ...bundle.moodLogs.map((m) => m.id)) + 1;
    const item: MoodLog = { ...mood, id: nextId };
    const nextSettings = awardMissionIfEligible(bundle.settings, 'first_mood', 20);
    setBundle((prev) => {
      const exists = prev.moodLogs.some((m) => m.id === nextId);
      return {
        ...prev,
        moodLogs: exists
          ? prev.moodLogs.map((m) => (m.id === nextId ? item : m))
          : [item, ...prev.moodLogs],
        settings: nextSettings,
      };
    });
    dispatchDeltaPush({
      moodLogs: [item],
      settings: nextSettings !== bundle.settings ? nextSettings : undefined,
    });
    notify(mood.isShredded ? '烦恼已粉碎封存，向前看 🍃' : '此刻感悟已珍藏心底 ❤️');
  };

  const shredMoodLog = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.moodLogs.find((m) => m.id === id);
    if (!target) return;
    const updated: MoodLog = { ...target, type: 'shred', isShredded: true };
    setBundle((prev) => ({
      ...prev,
      moodLogs: prev.moodLogs.map((m) => (m.id === id ? updated : m)),
    }));
    dispatchDeltaPush({ moodLogs: [updated] });
    notify('情绪已粉碎，具体文字已在时间线上模糊隐藏 🍃');
  };

  const deleteMoodLog = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    setBundle((prev) => ({
      ...prev,
      moodLogs: prev.moodLogs.filter((m) => m.id !== id),
    }));
    dispatchDeltaPush({ deletions: [{ table: 'moodLogs', id }] });
    notify('情绪记录已彻底抹除', 'info');
  };

  const saveTimeSlice: WorkbenchContextValue['saveTimeSlice'] = (slice) => {
    if (!guardAuthenticatedWrite()) return;
    const nextId = slice.id ?? Math.max(700, ...bundle.timeSlices.map((t) => t.id)) + 1;
    const item: TimeSlice = { ...slice, id: nextId };
    const nextSettings = awardMissionIfEligible(bundle.settings, 'first_time', 20);
    setBundle((prev) => {
      const exists = prev.timeSlices.some((t) => t.id === nextId);
      return {
        ...prev,
        timeSlices: exists
          ? prev.timeSlices.map((t) => (t.id === nextId ? item : t))
          : [item, ...prev.timeSlices],
        settings: nextSettings,
      };
    });
    dispatchDeltaPush({
      timeSlices: [item],
      settings: nextSettings !== bundle.settings ? nextSettings : undefined,
    });
    notify(`时间切片 (${slice.durationMinutes} 分钟) 已记录`);
  };

  const deleteTimeSlice = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    setBundle((prev) => ({
      ...prev,
      timeSlices: prev.timeSlices.filter((t) => t.id !== id),
    }));
    dispatchDeltaPush({ deletions: [{ table: 'timeSlices', id }] });
    notify('时间切片已删除', 'info');
  };

  const saveSeedCoolingItem: WorkbenchContextValue['saveSeedCoolingItem'] = (itemInput) => {
    const nextId = itemInput.id ?? Math.max(800, ...bundle.seedItems.map((s) => s.id)) + 1;
    const saved: SeedCoolingItem = { ...itemInput, id: nextId };
    if (!guardAuthenticatedWrite()) return saved;
    const nextSettings =
      saved.status === 'cooling'
        ? awardMissionIfEligible(bundle.settings, 'first_cooling', 40)
        : bundle.settings;
    setBundle((prev) => {
      const exists = prev.seedItems.some((s) => s.id === nextId);
      return {
        ...prev,
        seedItems: exists
          ? prev.seedItems.map((s) => (s.id === nextId ? saved : s))
          : [saved, ...prev.seedItems],
        settings: nextSettings,
      };
    });
    dispatchDeltaPush({
      seedItems: [saved],
      settings: nextSettings !== bundle.settings ? nextSettings : undefined,
    });
    notify(
      itemInput.status === 'cooling'
        ? `已冻结消费 🧊 开始 ${itemInput.durationHours || 24} 小时冷静倒计时`
        : '已存入种草清单 🌱'
    );
    return saved;
  };

  const moveSeedToCooling = (id: number, durationHours: number, triggerReason: string) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.seedItems.find((s) => s.id === id);
    if (!target) return;
    const updated: SeedCoolingItem = {
      ...target,
      status: 'cooling',
      coolingAt: Date.now(),
      durationHours,
      triggerReason,
    };
    const nextSettings = awardMissionIfEligible(bundle.settings, 'first_cooling', 40);
    setBundle((prev) => ({
      ...prev,
      seedItems: prev.seedItems.map((s) => (s.id === id ? updated : s)),
      settings: nextSettings,
    }));
    dispatchDeltaPush({
      seedItems: [updated],
      settings: nextSettings !== bundle.settings ? nextSettings : undefined,
    });
    notify('已移入购物冷静池，开始倒计时 ❄️');
  };

  const finalizeCoolingItem = (
    id: number,
    decision: 'purchased' | 'rejected' | 'back_to_seed'
  ) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.seedItems.find((s) => s.id === id);
    if (!target) return;
    const updatedSeed: SeedCoolingItem =
      decision === 'back_to_seed'
        ? { ...target, status: 'active', coolingAt: null, finalizedAt: null }
        : { ...target, status: decision, finalizedAt: Date.now() };

    let createdValRec: ValueRecord | undefined;
    if (decision === 'purchased' && target.price > 0) {
      const nextVid = Math.max(500, ...bundle.valueRecords.map((r) => r.id)) + 1;
      createdValRec = {
        id: nextVid,
        billType: '支出',
        amount: target.price,
        type: 'gui',
        category: '冷静期购入',
        tags: ['冷静决策'],
        note: `经冷静期确认购入：${target.title}`,
        createdAt: Date.now(),
      };
    }

    setBundle((prev) => ({
      ...prev,
      seedItems: prev.seedItems.map((s) => (s.id === id ? updatedSeed : s)),
      valueRecords: createdValRec
        ? [createdValRec, ...prev.valueRecords]
        : prev.valueRecords,
    }));

    dispatchDeltaPush({
      seedItems: [updatedSeed],
      valueRecords: createdValRec ? [createdValRec] : undefined,
    });

    if (decision === 'rejected') {
      notify(`成功拔草！避免冲动支出 ¥${target.price} ✂️`);
    } else if (decision === 'purchased') {
      notify('已确认购买并记入价值账本（可一键同步到物品资产）');
    } else {
      notify('已退回种草清单继续观察 🌱');
    }
  };

  const syncPurchasedSeedToGoods = (seedId: number, categoryId = 1): GoodsItem | null => {
    if (!guardAuthenticatedWrite()) return null;
    const seed = bundle.seedItems.find((s) => s.id === seedId);
    if (!seed) return null;
    if (seed.syncedGoodsId) {
      notify('该记录已同步过物品资产，无需重复同步', 'info');
      return null;
    }
    const created = saveGoods({
      name: seed.title,
      price: seed.price || 0,
      currency: 'CNY',
      exchangeRateToCny: 1,
      purchaseDate: todayISO(),
      iconName: seed.imagePath || 'basic_1.png',
      categoryId,
      tags: ['冷静购入'],
      surcharges: [],
      incomes: [],
      favorite: false,
      remarks: [seed.channel ? `渠道：${seed.channel}` : '', seed.note]
        .filter(Boolean)
        .join(' · '),
    });
    const updatedSeed: SeedCoolingItem = { ...seed, syncedGoodsId: created.id };
    setBundle((prev) => ({
      ...prev,
      seedItems: prev.seedItems.map((s) => (s.id === seedId ? updatedSeed : s)),
    }));
    dispatchDeltaPush({ seedItems: [updatedSeed] });
    notify(`「${seed.title}」已同步至首页物品资产库！`);
    return created;
  };

  const deleteSeedItem = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    setBundle((prev) => ({
      ...prev,
      seedItems: prev.seedItems.filter((s) => s.id !== id),
    }));
    dispatchDeltaPush({ deletions: [{ table: 'seedItems', id }] });
    notify('心愿/冷静记录已移除', 'info');
  };

  const updateReminderRule = (id: number, patch: Partial<ReminderRule>) => {
    if (!guardAuthenticatedWrite()) return;
    const target = bundle.reminders.find((r) => r.id === id);
    if (!target) return;
    const updated = { ...target, ...patch, updatedAt: Date.now() };
    setBundle((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) => (r.id === id ? updated : r)),
    }));
    dispatchDeltaPush({ reminders: [updated] });
    notify('提醒规则已更新');
  };

  const deleteReminderRule = (id: number) => {
    if (!guardAuthenticatedWrite()) return;
    setBundle((prev) => ({
      ...prev,
      reminders: prev.reminders.filter((r) => r.id !== id),
    }));
    dispatchDeltaPush({ deletions: [{ table: 'reminders', id }] });
    notify('提醒规则已删除（关联物品/订阅不受影响）', 'info');
  };

  const cleanInvalidReminders = (): number => {
    if (!guardAuthenticatedWrite()) return 0;
    const invalidIds: number[] = [];
    const valid = bundle.reminders.filter((r) => {
      let ok = false;
      if (r.sourceType === 'goods') {
        const g = bundle.goods.find((x) => x.id === r.sourceId && !x.deleteDate);
        ok = Boolean(g && g.warrantyDate);
      } else if (r.sourceType === 'wealth') {
        const w = bundle.wealthAccounts.find((x) => x.id === r.sourceId && !x.deleteDate);
        if (w && w.status === 'active') {
          ok =
            w.kind === 'investment'
              ? Boolean(w.maturityDate)
              : Boolean(w.dueDay && w.dueDay >= 1);
        }
      } else {
        const s = bundle.subscriptions.find((x) => x.id === r.sourceId && !x.deleteDate);
        if (s && s.cycleUnit !== 'lifetime' && s.status !== 'cancelled') {
          ok =
            r.eventType === 'trial_end'
              ? Boolean(s.trialEndDate)
              : Boolean(s.nextBillingDate);
        }
      }
      if (!ok) invalidIds.push(r.id);
      return ok;
    });
    if (invalidIds.length > 0) {
      setBundle((prev) => ({ ...prev, reminders: valid }));
      dispatchDeltaPush({
        deletions: invalidIds.map((id) => ({ table: 'reminders' as const, id })),
      });
    }
    notify(
      invalidIds.length > 0
        ? `已清理 ${invalidIds.length} 条失效提醒规则`
        : '当前提醒规则均有效'
    );
    return invalidIds.length;
  };

  const resyncReminders = (): number => {
    if (!guardAuthenticatedWrite()) return 0;
    const nowTs = Date.now();
    let activeCount = 0;
    const next = bundle.reminders.map((r) => {
      if (r.enabled && bundle.settings.globalReminderEnabled) activeCount += 1;
      return { ...r, lastScheduledAt: nowTs, updatedAt: nowTs };
    });
    setBundle((prev) => ({ ...prev, reminders: next }));
    if (next.length > 0) dispatchDeltaPush({ reminders: next });
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => undefined);
    }
    notify(`已重新同步 ${activeCount} 条启用中的提醒计划`);
    return activeCount;
  };

  const saveWallLayout = (scopeKey: string, layout: WallLayoutConfig) => {
    if (!guardAuthenticatedWrite()) return;
    const nextWalls = { ...bundle.wallLayouts, [scopeKey]: layout };
    setBundle((prev) => ({ ...prev, wallLayouts: nextWalls }));
    dispatchDeltaPush({ wallLayouts: nextWalls });
  };

  const claimMission = (missionId: string, pointsReward: number, label: string) => {
    if (!guardAuthenticatedWrite()) return;
    if (bundle.settings.completedMissions.includes(missionId)) {
      notify('该任务奖励已领取', 'info');
      return;
    }
    const nextSettings: WorkbenchSettings = {
      ...bundle.settings,
      points: bundle.settings.points + pointsReward,
      completedMissions: [...bundle.settings.completedMissions, missionId],
    };
    setBundle((prev) => ({ ...prev, settings: nextSettings }));
    dispatchDeltaPush({ settings: nextSettings });
    notify(`${label} 完成，+${pointsReward} 积分！`);
  };

  const createBackupDownload = async (format: 'aiji' | 'json' = 'aiji'): Promise<string> => {
    if (!guardAuthenticatedWrite()) return '';
    const nowTs = Date.now();
    const totalCount =
      activeGoods.length +
      activeSubscriptions.length +
      activeWealthAccounts.length +
      bundle.wealthRepayments.length +
      bundle.valueRecords.length +
      bundle.moodLogs.length +
      bundle.timeSlices.length +
      bundle.seedItems.length;

    const nextSettings = awardMissionIfEligible(
      { ...bundle.settings, lastBackupAt: nowTs },
      'first_backup',
      70
    );

    const payload: PersistedBundle = {
      ...bundle,
      exportedAt: nowTs,
      settings: nextSettings,
    };

    const jsonStr = JSON.stringify(payload, null, 2);
    const dateTag = todayISO().replace(/-/g, '');
    const fileName = `aiji_backup_${dateTag}_${String(nowTs).slice(-4)}.${format}`;

    let blob: Blob;
    if (format === 'json') {
      blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    } else {
      const zip = new JSZip();
      zip.file('aiji_backup.json', jsonStr);
      zip.file(
        'manifest.json',
        JSON.stringify(
          {
            app: 'Ai 记 (Aiji)',
            schema: 'aiji-bundle-v2',
            version: 2,
            exportedAt: new Date(nowTs).toISOString(),
            totalRecords: totalCount,
          },
          null,
          2
        )
      );
      blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    const syncCode =
      encryptionModeRef.current === 'e2ee'
        ? 'LOCAL-ONLY'
        : `AIJI-${dateTag}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    // Persist Sync Code directly in the Go database only in Scheme 1 (Scheme 2 zero-knowledge keeps backups strictly local)
    let syncCodeSaved = false;
    if (encryptionModeRef.current !== 'e2ee') {
      try {
        await aijiApi.saveSyncCode({
          syncCode,
          name: fileName,
          bundleJson: jsonStr,
          itemCount: totalCount,
          sizeBytes: blob.size,
        });
        syncCodeSaved = true;
      } catch {
        syncCodeSaved = false;
      }
    }

    const snap: BackupSnapshotRecord = {
      id: String(nowTs),
      name: fileName,
      createdAt: nowTs,
      itemCount: totalCount,
      sizeBytes: blob.size,
      syncCode,
    };

    const nextSnapshots = [snap, ...bundle.backupSnapshots.slice(0, 9)];
    setBundle((prev) => ({
      ...prev,
      settings: nextSettings,
      backupSnapshots: nextSnapshots,
    }));
    bundleRef.current = {
      ...bundleRef.current,
      settings: nextSettings,
      backupSnapshots: nextSnapshots,
    };
    dispatchDeltaPush({ settings: nextSettings });

    if (encryptionModeRef.current === 'e2ee') {
      notify(`已下载本地离线备份文件 ${fileName}（端到端加密模式下不上传云端同步码，请妥善保管备份文件）`);
      return '';
    }
    if (syncCodeSaved) {
      notify(`备份成功！已下载 ${fileName} 并生成数据库云端同步码：${syncCode}`);
    } else {
      notify(`已下载离线备份文件 ${fileName}（云端同步码写入失败，请检查数据库连接）`, 'info');
    }
    return syncCode;
  };

  const applyRestoredPayload = async (parsed: Partial<PersistedBundle>) => {
    if (!guardAuthenticatedWrite()) return;
    if (
      !parsed ||
      (!Array.isArray(parsed.goods) &&
        !Array.isArray(parsed.subscriptions) &&
        !Array.isArray(parsed.wealthAccounts))
    ) {
      throw new Error('备份文件缺少有效的资产、财富账户或订阅数据结构');
    }
    if (pendingQueueRef.current.length > 0 || Boolean(coalescedPayloadRef.current)) {
      await flushWriteQueue({ silent: true, drainCoalesced: true });
    }
    const next = normalizeBundle({
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}), lastBackupAt: Date.now() },
    });
    setSyncStatus('syncing');
    try {
      let wirePayload: unknown = next;
      if (encryptionModeRef.current === 'e2ee') {
        if (!e2eeMaterialRef.current) {
          throw new Error('端到端加密工作台尚未解锁');
        }
        wirePayload = await sealFullBundle(next, e2eeMaterialRef.current.dekKey);
      }
      const saved = await aijiApi.replaceBundle(wirePayload);
      const opened =
        encryptionModeRef.current === 'e2ee' && e2eeMaterialRef.current
          ? await openPulledPayload(saved, e2eeMaterialRef.current.dekKey)
          : saved;
      clearCoalesceTimer();
      coalescedPayloadRef.current = null;
      pendingQueueRef.current = [];
      setPendingWriteCount(0);
      setLastWriteError(null);
      setBundle(normalizeBundle(opened));
      cursorRef.current = saved.serverTime || Date.now();
      setLastSyncedAt(Date.now());
      setSyncStatus('synced');
    } catch (err) {
      setSyncStatus('offline');
      throw new Error(
        err instanceof Error ? `写入云端数据库失败：${err.message}` : '写入云端数据库失败'
      );
    }
  };

  const importBackupFile = async (file: File): Promise<void> => {
    if (!guardAuthenticatedWrite()) return;
    try {
      let jsonText = '';
      try {
        const zip = await JSZip.loadAsync(file);
        const jsonEntry =
          zip.file('aiji_backup.json') ||
          Object.values(zip.files).find((f) => !f.dir && f.name.endsWith('.json'));
        if (jsonEntry) {
          jsonText = await jsonEntry.async('string');
        }
      } catch {
        // fallback to plain json
      }
      if (!jsonText) {
        jsonText = await file.text();
      }
      const parsed = JSON.parse(jsonText);
      await applyRestoredPayload(parsed);
      notify(`数据恢复已直接写入云端数据库（来源：${file.name}）`);
    } catch (err) {
      notify(`恢复失败：${err instanceof Error ? err.message : '文件格式不正确'}`, 'error');
      throw err;
    }
  };

  const importFromSyncCode = async (syncCodeInput: string): Promise<void> => {
    if (!guardAuthenticatedWrite()) return;
    const clean = syncCodeInput.trim();
    if (!clean) {
      notify('请输入同步码或备份 JSON 口令', 'error');
      return;
    }
    if (clean.startsWith('AIJI-')) {
      try {
        const remoteBundle = await aijiApi.getSyncCodeBundle(clean);
        await applyRestoredPayload(remoteBundle);
        notify(`已从云端数据库拉取同步码 ${clean} 完成入库恢复！`);
        return;
      } catch (err) {
        notify(
          err instanceof Error ? err.message : `未在数据库中找到同步码 ${clean}`,
          'error'
        );
        return;
      }
    }
    try {
      const decoded = clean.startsWith('{') ? clean : decodeURIComponent(escape(atob(clean)));
      const parsed = JSON.parse(decoded);
      await applyRestoredPayload(parsed);
      notify('已从跨设备同步口令完成数据库写入恢复');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : '未找到匹配的云端同步码或口令格式无效',
        'error'
      );
    }
  };

  const resetToDemoData = async () => {
    if (!guardAuthenticatedWrite()) return;
    if (encryptionModeRef.current === 'e2ee') {
      notify('当前处于方案二（端到端加密），如需重置为示例数据请先在「加密安全中心」切回方案一', 'info');
      return;
    }
    try {
      setSyncStatus('syncing');
      const fresh = await aijiApi.resetDemo();
      clearCoalesceTimer();
      coalescedPayloadRef.current = null;
      pendingQueueRef.current = [];
      setPendingWriteCount(0);
      setLastWriteError(null);
      setBundle(normalizeBundle(fresh));
      cursorRef.current = fresh.serverTime || Date.now();
      setLastSyncedAt(Date.now());
      setSyncStatus('synced');
      notify('已在云端数据库中重置为完整演示样本数据');
    } catch (err) {
      setSyncStatus('offline');
      notify(
        `重置失败，无法写入云端数据库：${err instanceof Error ? err.message : '网络异常'}`,
        'error'
      );
    }
  };

  const clearAllData = async () => {
    if (!guardAuthenticatedWrite()) return;
    const emptyBundle: PersistedBundle = {
      ...bundle,
      goods: [],
      goodsUsage: [],
      subscriptions: [],
      subscriptionPayments: [],
      subscriptionPriceHistory: [],
      reminders: [],
      valueRecords: [],
      wealthAccounts: [],
      wealthRepayments: [],
      moodLogs: [],
      timeSlices: [],
      seedItems: [],
      wallLayouts: {
        all: {
          title: '我的收藏置物墙',
          bgStyle: 'warm-paper',
          showNames: true,
          showPrices: true,
          placements: {},
        },
      },
    };
    try {
      setSyncStatus('syncing');
      let wirePayload: unknown = emptyBundle;
      if (encryptionModeRef.current === 'e2ee') {
        if (!e2eeMaterialRef.current) {
          throw new Error('端到端加密工作台尚未解锁');
        }
        wirePayload = await sealFullBundle(emptyBundle, e2eeMaterialRef.current.dekKey);
      }
      const res = await aijiApi.replaceBundle(wirePayload);
      const opened =
        encryptionModeRef.current === 'e2ee' && e2eeMaterialRef.current
          ? await openPulledPayload(res, e2eeMaterialRef.current.dekKey)
          : res;
      clearCoalesceTimer();
      coalescedPayloadRef.current = null;
      pendingQueueRef.current = [];
      setPendingWriteCount(0);
      setLastWriteError(null);
      setBundle(normalizeBundle(opened));
      cursorRef.current = res.serverTime || Date.now();
      setLastSyncedAt(Date.now());
      setSyncStatus('synced');
      notify('已在云端数据库中清空全部记录，可开始录入属于你的第一件物品', 'info');
    } catch (err) {
      setSyncStatus('offline');
      notify(
        `清空失败，数据库未能执行操作：${err instanceof Error ? err.message : '网络异常'}`,
        'error'
      );
    }
  };

  return (
    <WorkbenchContext.Provider
      value={{
        settings: bundle.settings,
        exchangeRates: bundle.exchangeRates,
        goods: bundle.goods,
        activeGoods,
        goodsUsage: bundle.goodsUsage,
        goodsCategories: bundle.goodsCategories,
        subscriptions: bundle.subscriptions,
        activeSubscriptions,
        subscriptionCategories: bundle.subscriptionCategories,
        subscriptionPayments: bundle.subscriptionPayments,
        subscriptionPriceHistory: bundle.subscriptionPriceHistory,
        reminders: bundle.reminders,
        valueRecords: bundle.valueRecords,
        wealthAccounts: bundle.wealthAccounts,
        activeWealthAccounts,
        wealthRepayments: bundle.wealthRepayments,
        moodLogs: bundle.moodLogs,
        timeSlices: bundle.timeSlices,
        seedItems: bundle.seedItems,
        wallLayouts: bundle.wallLayouts,
        backupSnapshots: bundle.backupSnapshots,
        toasts,
        amountsHidden,
        toggleAmountsHidden,
        formatSummaryMoney,
        isBootstrapping,
        bootstrapError,
        pendingWriteCount,
        lastWriteError,
        retryPendingWrites,
        syncStatus,
        lastSyncedAt,
        currentUser,
        isAuthenticated,
        authConfig,
        requireLoginGate,
        guestEditPromptOpen,
        guestBlockedRevision,
        dismissGuestEditPrompt,
        loginAccount,
        loginTrialAccount,
        sendVerificationCode,
        registerAccount,
        resetPasswordWithEmail,
        bindUserEmail,
        changeUserPassword,
        logoutAccount,
        triggerManualSync,
        reloadSession: () => loadBootstrapFromServer(),
        encryptionStatus,
        e2eeLocked,
        e2eeDrillDue,
        e2eeManualDrillOpen,
        e2eeDrillIntervalHours,
        e2eeLastVerifiedAt,
        recoveryKitPrompt,
        encryptionModalOpen,
        encryptionModalTab,
        openEncryptionModal,
        closeEncryptionModal,
        acknowledgeRecoveryKit,
        unlockE2EE,
        lockE2EE,
        enableE2EE,
        changeE2EEPassword,
        resetE2EEPasswordWithRecovery,
        disableE2EE,
        verifyE2EEPassword,
        setE2EEDrillIntervalHours,
        triggerE2EEDrillNow,
        snoozeE2EEDrill,
        refreshEncryptionStatus,
        notify,
        updateSettings,
        updateExchangeRate,
        refreshLiveExchangeRates,
        saveGoods,
        deleteGoods,
        toggleGoodsFavorite,
        reorderGoods,
        addGoodsUsage,
        updateUsageTimestamp,
        undoGoodsUsage,
        deleteGoodsUsage,
        saveGoodsCategory,
        deleteGoodsCategory,
        reorderGoodsCategories,
        saveSubscription,
        deleteSubscription,
        saveSubscriptionCategory,
        toggleSubscriptionCategoryStatus,
        deleteSubscriptionCategory,
        addSubscriptionPayment,
        updateSubscriptionPaymentStatus,
        deleteSubscriptionPayment,
        saveWealthAccount,
        quickUpdateWealthBalance,
        deleteWealthAccount,
        recordWealthRepayment,
        revokeWealthRepayment,
        saveValueRecord,
        deleteValueRecord,
        saveMoodLog,
        shredMoodLog,
        deleteMoodLog,
        saveTimeSlice,
        deleteTimeSlice,
        saveSeedCoolingItem,
        moveSeedToCooling,
        finalizeCoolingItem,
        syncPurchasedSeedToGoods,
        deleteSeedItem,
        updateReminderRule,
        deleteReminderRule,
        cleanInvalidReminders,
        resyncReminders,
        saveWallLayout,
        claimMission,
        createBackupDownload,
        importBackupFile,
        importFromSyncCode,
        resetToDemoData,
        clearAllData,
      }}
    >
      {children}
    </WorkbenchContext.Provider>
  );
};

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return ctx;
}
