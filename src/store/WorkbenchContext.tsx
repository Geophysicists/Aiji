import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  BackupSnapshotRecord,
  CurrencyCode,
  GoodsCategory,
  GoodsItem,
  GoodsUsageRecord,
  MoodLog,
  ReminderRule,
  SeedCoolingItem,
  SubscriptionCategory,
  SubscriptionItem,
  SubscriptionPayment,
  SubscriptionPriceHistory,
  TimeSlice,
  ValueRecord,
  WallLayoutConfig,
  WorkbenchSettings,
} from '../types/models';
import {
  DEFAULT_EXCHANGE_RATES,
  DEFAULT_GOODS_CATEGORIES,
  DEFAULT_SETTINGS,
  DEFAULT_SUBSCRIPTION_CATEGORIES,
  DEFAULT_WALL_LAYOUT,
  SAMPLE_GOODS,
  SAMPLE_GOODS_USAGE,
  SAMPLE_MOOD_LOGS,
  SAMPLE_PRICE_HISTORY,
  SAMPLE_REMINDERS,
  SAMPLE_SEED_ITEMS,
  SAMPLE_SUBSCRIPTION_PAYMENTS,
  SAMPLE_SUBSCRIPTIONS,
  SAMPLE_TIME_SLICES,
  SAMPLE_VALUE_RECORDS,
} from '../data/seedData';
import { todayISO } from '../utils/calculators';

const STORAGE_KEY = 'aiji_workbench_v1';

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
  moodLogs: MoodLog[];
  timeSlices: TimeSlice[];
  seedItems: SeedCoolingItem[];
  wallLayouts: Record<string, WallLayoutConfig>;
  backupSnapshots: BackupSnapshotRecord[];
  toasts: ToastMessage[];

  notify: (text: string, type?: 'success' | 'info' | 'error') => void;
  updateSettings: (patch: Partial<WorkbenchSettings>) => void;
  updateExchangeRate: (code: CurrencyCode, rateToCny: number) => void;
  refreshLiveExchangeRates: () => Promise<boolean>;

  // Goods CRUD & Usage
  saveGoods: (item: Omit<GoodsItem, 'id' | 'sortOrder'> & { id?: number; sortOrder?: number }, reminderCfg?: { enabled: boolean; daysBefore: number; reminderTime: string }) => GoodsItem;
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
  updateSubscriptionPaymentStatus: (paymentId: number, status: SubscriptionPayment['paymentStatus']) => void;
  deleteSubscriptionPayment: (paymentId: number) => void;

  // Life Flow (Value Ledger, Mood, Time, Seed/Cooling)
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
  createBackupDownload: (format?: 'aiji' | 'guifou') => Promise<string>;
  importBackupFile: (file: File) => Promise<void>;
  importFromSyncCode: (syncCode: string) => Promise<void>;
  resetToDemoData: () => void;
  clearAllData: () => void;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

function createInitialState(): PersistedBundle {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedBundle>;
      if (parsed && Array.isArray(parsed.goods)) {
        return {
          version: 1,
          appName: 'Ai 记 (Aiji)',
          exportedAt: Date.now(),
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
          exchangeRates: { ...DEFAULT_EXCHANGE_RATES, ...(parsed.exchangeRates || {}) },
          goods: parsed.goods || [],
          goodsUsage: parsed.goodsUsage || [],
          goodsCategories: parsed.goodsCategories || DEFAULT_GOODS_CATEGORIES,
          subscriptions: parsed.subscriptions || [],
          subscriptionCategories: parsed.subscriptionCategories || DEFAULT_SUBSCRIPTION_CATEGORIES,
          subscriptionPayments: parsed.subscriptionPayments || [],
          subscriptionPriceHistory: parsed.subscriptionPriceHistory || [],
          reminders: parsed.reminders || [],
          valueRecords: parsed.valueRecords || [],
          moodLogs: parsed.moodLogs || [],
          timeSlices: parsed.timeSlices || [],
          seedItems: parsed.seedItems || [],
          wallLayouts: parsed.wallLayouts || { all: DEFAULT_WALL_LAYOUT },
          backupSnapshots: parsed.backupSnapshots || [],
        };
      }
    }
  } catch (e) {
    console.warn('Failed to parse local workbench data, using initial demo state:', e);
  }

  return {
    version: 1,
    appName: 'Ai 记 (Aiji)',
    exportedAt: Date.now(),
    settings: DEFAULT_SETTINGS,
    exchangeRates: DEFAULT_EXCHANGE_RATES,
    goods: SAMPLE_GOODS,
    goodsUsage: SAMPLE_GOODS_USAGE,
    goodsCategories: DEFAULT_GOODS_CATEGORIES,
    subscriptions: SAMPLE_SUBSCRIPTIONS,
    subscriptionCategories: DEFAULT_SUBSCRIPTION_CATEGORIES,
    subscriptionPayments: SAMPLE_SUBSCRIPTION_PAYMENTS,
    subscriptionPriceHistory: SAMPLE_PRICE_HISTORY,
    reminders: SAMPLE_REMINDERS,
    valueRecords: SAMPLE_VALUE_RECORDS,
    moodLogs: SAMPLE_MOOD_LOGS,
    timeSlices: SAMPLE_TIME_SLICES,
    seedItems: SAMPLE_SEED_ITEMS,
    wallLayouts: { all: DEFAULT_WALL_LAYOUT },
    backupSnapshots: [],
  };
}

export const WorkbenchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [bundle, setBundle] = useState<PersistedBundle>(() => createInitialState());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bundle));
    } catch (e) {
      console.warn('LocalStorage quota warning:', e);
    }
  }, [bundle]);

  // Apply theme attributes to documentElement
  useEffect(() => {
    const root = document.documentElement;
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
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

  const activeGoods = useMemo(
    () => bundle.goods.filter((g) => !g.deleteDate),
    [bundle.goods]
  );

  const activeSubscriptions = useMemo(
    () => bundle.subscriptions.filter((s) => !s.deleteDate),
    [bundle.subscriptions]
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
    setBundle((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const updateExchangeRate = (code: CurrencyCode, rateToCny: number) => {
    if (!(rateToCny > 0)) return;
    setBundle((prev) => ({
      ...prev,
      exchangeRates: { ...prev.exchangeRates, [code]: rateToCny },
    }));
    notify(`${code} 参考汇率已更新为 ${rateToCny}`);
  };

  const refreshLiveExchangeRates = async (): Promise<boolean> => {
    try {
      const resp = await fetch('https://open.er-api.com/v6/latest/CNY');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (data && data.rates) {
        setBundle((prev) => {
          const nextRates = { ...prev.exchangeRates, CNY: 1 };
          (Object.keys(nextRates) as CurrencyCode[]).forEach((code) => {
            if (code === 'CNY') return;
            const cnyToTarget = data.rates[code];
            if (typeof cnyToTarget === 'number' && cnyToTarget > 0) {
              // 1 target currency = (1 / cnyToTarget) CNY
              nextRates[code] = Math.round((1 / cnyToTarget) * 10000) / 10000;
            }
          });
          return { ...prev, exchangeRates: nextRates };
        });
        notify('已从 ExchangeRate-API 更新实时参考汇率');
        return true;
      }
      return false;
    } catch {
      notify('实时汇率获取失败，当前使用本地汇率表（支持手动校准）', 'info');
      return false;
    }
  };

  const saveGoods: WorkbenchContextValue['saveGoods'] = (itemInput, reminderCfg) => {
    let savedItem!: GoodsItem;
    setBundle((prev) => {
      const nextId = itemInput.id ?? Math.max(100, ...prev.goods.map((g) => g.id)) + 1;
      const maxSort = Math.max(0, ...prev.goods.map((g) => g.sortOrder || 0));
      savedItem = {
        ...itemInput,
        id: nextId,
        sortOrder: itemInput.sortOrder ?? maxSort + 1,
      };
      const exists = prev.goods.some((g) => g.id === nextId);
      const nextGoods = exists
        ? prev.goods.map((g) => (g.id === nextId ? savedItem : g))
        : [savedItem, ...prev.goods];

      let nextReminders = [...prev.reminders];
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
        } else if (existingIdx >= 0) {
          nextReminders[existingIdx] = { ...nextReminders[existingIdx], enabled: false, updatedAt: Date.now() };
        }
      }

      const nextSettings = awardMissionIfEligible(prev.settings, 'first_goods', 50);
      return {
        ...prev,
        goods: nextGoods,
        reminders: nextReminders,
        settings: nextSettings,
      };
    });
    notify(itemInput.id ? '物品修改已保存' : `新成员「${itemInput.name}」已入库`);
    return savedItem;
  };

  const deleteGoods = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      goods: prev.goods.map((g) => (g.id === id ? { ...g, deleteDate: todayISO() } : g)),
    }));
    notify('物品记录已删除', 'info');
  };

  const toggleGoodsFavorite = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      goods: prev.goods.map((g) => (g.id === id ? { ...g, favorite: !g.favorite } : g)),
    }));
  };

  const reorderGoods = (orderedIds: number[]) => {
    const rank = new Map(orderedIds.map((id, idx) => [id, idx + 1]));
    setBundle((prev) => ({
      ...prev,
      goods: prev.goods.map((g) => (rank.has(g.id) ? { ...g, sortOrder: rank.get(g.id)! } : g)),
    }));
  };

  const addGoodsUsage = (goodsId: number, delta: number, occurredAt?: number, note?: string): boolean => {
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
    setBundle((prev) => {
      const nextId = Math.max(0, ...prev.goodsUsage.map((u) => u.id)) + 1;
      const rec: GoodsUsageRecord = {
        id: nextId,
        goodsId,
        delta,
        occurredAt: ts,
        createdAt: Date.now(),
        archived: false,
        note,
      };
      return {
        ...prev,
        goods: prev.goods.map((g) =>
          g.id === goodsId ? { ...g, useCount: Math.max(0, (g.useCount ?? 0) + delta) } : g
        ),
        goodsUsage: [rec, ...prev.goodsUsage],
      };
    });
    notify(`${delta > 0 ? '+' : ''}${delta} 次使用已记录`);
    return true;
  };

  const updateUsageTimestamp = (usageId: number, newOccurredAt: number) => {
    if (newOccurredAt > Date.now() + 60000) {
      notify('记录时间不能晚于当前时间', 'error');
      return;
    }
    setBundle((prev) => ({
      ...prev,
      goodsUsage: prev.goodsUsage.map((u) =>
        u.id === usageId ? { ...u, occurredAt: newOccurredAt } : u
      ),
    }));
    notify('使用记录时间已更新（累计次数不变）');
  };

  const undoGoodsUsage = (usageId: number): boolean => {
    const rec = bundle.goodsUsage.find((u) => u.id === usageId);
    if (!rec || rec.undoneAt) return false;
    const item = bundle.goods.find((g) => g.id === rec.goodsId);
    if (item && (item.useCount ?? 0) - rec.delta < 0) {
      notify('撤销后累计次数将小于零，请先核对后续记录', 'error');
      return false;
    }
    setBundle((prev) => ({
      ...prev,
      goods: prev.goods.map((g) =>
        g.id === rec.goodsId ? { ...g, useCount: Math.max(0, (g.useCount ?? 0) - rec.delta) } : g
      ),
      goodsUsage: prev.goodsUsage.map((u) =>
        u.id === usageId ? { ...u, undoneAt: Date.now() } : u
      ),
    }));
    notify('已撤销该笔使用变动（保留撤销痕迹）', 'info');
    return true;
  };

  const deleteGoodsUsage = (usageId: number): boolean => {
    const rec = bundle.goodsUsage.find((u) => u.id === usageId);
    if (!rec) return false;
    const isEffective = !rec.undoneAt && !rec.archived;
    const item = bundle.goods.find((g) => g.id === rec.goodsId);
    if (isEffective && item && (item.useCount ?? 0) - rec.delta < 0) {
      notify('删除后累计次数将小于零，请先核对后续记录', 'error');
      return false;
    }
    setBundle((prev) => ({
      ...prev,
      goods: isEffective
        ? prev.goods.map((g) =>
            g.id === rec.goodsId ? { ...g, useCount: Math.max(0, (g.useCount ?? 0) - rec.delta) } : g
          )
        : prev.goods,
      goodsUsage: prev.goodsUsage.filter((u) => u.id !== usageId),
    }));
    notify('使用明细记录已删除', 'info');
    return true;
  };

  const saveGoodsCategory: WorkbenchContextValue['saveGoodsCategory'] = ({ id, title, iconName }) => {
    const clean = title.trim();
    if (!clean) return;
    setBundle((prev) => {
      if (id) {
        return {
          ...prev,
          goodsCategories: prev.goodsCategories.map((c) =>
            c.id === id ? { ...c, title: clean, iconName } : c
          ),
        };
      }
      const nextId = Math.max(0, ...prev.goodsCategories.map((c) => c.id)) + 1;
      const maxOrder = Math.max(0, ...prev.goodsCategories.map((c) => c.sortOrder));
      return {
        ...prev,
        goodsCategories: [
          ...prev.goodsCategories,
          { id: nextId, title: clean, sortOrder: maxOrder + 1, status: 1, iconName },
        ],
      };
    });
    notify(id ? '分类已更新' : `分类「${clean}」已创建`);
  };

  const deleteGoodsCategory = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      goodsCategories: prev.goodsCategories.filter((c) => c.id !== id),
      goods: prev.goods.map((g) => (g.categoryId === id ? { ...g, categoryId: 0 } : g)),
    }));
    notify('分类已删除，关联物品已移入「未分类」', 'info');
  };

  const reorderGoodsCategories = (orderedIds: number[]) => {
    const rank = new Map(orderedIds.map((id, i) => [id, i + 1]));
    setBundle((prev) => ({
      ...prev,
      goodsCategories: [...prev.goodsCategories]
        .map((c) => (rank.has(c.id) ? { ...c, sortOrder: rank.get(c.id)! } : c))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    }));
  };

  const saveSubscription: WorkbenchContextValue['saveSubscription'] = (subInput, reminders) => {
    let savedSub!: SubscriptionItem;
    setBundle((prev) => {
      const nowTs = Date.now();
      const nextId = subInput.id ?? Math.max(200, ...prev.subscriptions.map((s) => s.id)) + 1;
      const prevSub = prev.subscriptions.find((s) => s.id === nextId);

      savedSub = {
        ...subInput,
        id: nextId,
        createdAt: prevSub ? prevSub.createdAt : nowTs,
        updatedAt: nowTs,
      };

      const nextSubs = prevSub
        ? prev.subscriptions.map((s) => (s.id === nextId ? savedSub : s))
        : [savedSub, ...prev.subscriptions];

      let nextHistory = [...prev.subscriptionPriceHistory];
      if (!prevSub || prevSub.billingAmount !== savedSub.billingAmount || prevSub.currency !== savedSub.currency) {
        nextHistory = [
          {
            id: Math.max(0, ...nextHistory.map((h) => h.id)) + 1,
            subscriptionId: nextId,
            amount: savedSub.billingAmount,
            currency: savedSub.currency,
            effectiveDate: todayISO(),
            remarks: prevSub ? '价格调整自动归档' : '初始录入价格',
            createdAt: nowTs,
          },
          ...nextHistory,
        ];
      }

      let nextReminders = [...prev.reminders];
      const upsertSubReminder = (
        eventType: 'renewal' | 'trial_end',
        dateVal: string | null | undefined,
        cfg?: { enabled: boolean; daysBefore: number; reminderTime: string }
      ) => {
        if (!cfg) return;
        const idx = nextReminders.findIndex(
          (r) => r.sourceType === 'subscription' && r.sourceId === nextId && r.eventType === eventType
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
        } else if (idx >= 0) {
          nextReminders[idx] = { ...nextReminders[idx], enabled: false, updatedAt: nowTs };
        }
      };

      upsertSubReminder('renewal', savedSub.nextBillingDate, reminders?.renewal);
      upsertSubReminder('trial_end', savedSub.trialEndDate, reminders?.trial);

      if (savedSub.status === 'cancelled' || savedSub.cycleUnit === 'lifetime') {
        nextReminders = nextReminders.map((r) =>
          r.sourceType === 'subscription' && r.sourceId === nextId ? { ...r, enabled: false } : r
        );
      }

      const nextSettings = awardMissionIfEligible(prev.settings, 'first_sub', 50);
      return {
        ...prev,
        subscriptions: nextSubs,
        subscriptionPriceHistory: nextHistory,
        reminders: nextReminders,
        settings: nextSettings,
      };
    });
    notify(subInput.id ? '订阅信息已更新' : `订阅「${subInput.name}」已添加`);
    return savedSub;
  };

  const deleteSubscription = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.map((s) =>
        s.id === id ? { ...s, deleteDate: todayISO() } : s
      ),
      reminders: prev.reminders.filter((r) => !(r.sourceType === 'subscription' && r.sourceId === id)),
    }));
    notify('订阅已删除', 'info');
  };

  const saveSubscriptionCategory = (title: string, id?: number) => {
    const clean = title.trim();
    if (!clean) return;
    setBundle((prev) => {
      if (id) {
        const oldCat = prev.subscriptionCategories.find((c) => c.id === id);
        return {
          ...prev,
          subscriptionCategories: prev.subscriptionCategories.map((c) =>
            c.id === id ? { ...c, title: clean } : c
          ),
          subscriptions: oldCat
            ? prev.subscriptions.map((s) => (s.category === oldCat.title ? { ...s, category: clean } : s))
            : prev.subscriptions,
        };
      }
      if (prev.subscriptionCategories.some((c) => c.title.toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      const nextId = Math.max(0, ...prev.subscriptionCategories.map((c) => c.id)) + 1;
      const maxSort = Math.max(0, ...prev.subscriptionCategories.map((c) => c.sortOrder));
      return {
        ...prev,
        subscriptionCategories: [
          ...prev.subscriptionCategories,
          { id: nextId, title: clean, sortOrder: maxSort + 1, status: 1 },
        ],
      };
    });
    notify(id ? '订阅分类已重命名' : `订阅分类「${clean}」已添加`);
  };

  const toggleSubscriptionCategoryStatus = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      subscriptionCategories: prev.subscriptionCategories.map((c) =>
        c.id === id ? { ...c, status: c.status === 1 ? 0 : 1 } : c
      ),
    }));
  };

  const deleteSubscriptionCategory = (id: number) => {
    setBundle((prev) => {
      const target = prev.subscriptionCategories.find((c) => c.id === id);
      return {
        ...prev,
        subscriptionCategories: prev.subscriptionCategories.filter((c) => c.id !== id),
        subscriptions: target
          ? prev.subscriptions.map((s) => (s.category === target.title ? { ...s, category: '未分类' } : s))
          : prev.subscriptions,
      };
    });
    notify('订阅分类已删除', 'info');
  };

  const addSubscriptionPayment: WorkbenchContextValue['addSubscriptionPayment'] = (pInput) => {
    setBundle((prev) => {
      const nextId = Math.max(300, ...prev.subscriptionPayments.map((p) => p.id)) + 1;
      return {
        ...prev,
        subscriptionPayments: [
          { ...pInput, id: nextId, createdAt: Date.now() },
          ...prev.subscriptionPayments,
        ],
      };
    });
    notify(pInput.type === 'refund' ? '退款记录已保存，已抵减累计花费' : '订阅账单已记录');
  };

  const updateSubscriptionPaymentStatus = (
    paymentId: number,
    paymentStatus: SubscriptionPayment['paymentStatus']
  ) => {
    setBundle((prev) => ({
      ...prev,
      subscriptionPayments: prev.subscriptionPayments.map((p) =>
        p.id === paymentId ? { ...p, paymentStatus } : p
      ),
    }));
    const statusMap = {
      paid: '已确认支付，计入累计花费',
      pending: '已设为待确认',
      skipped: '已跳过本期账单',
      failed: '已标记为扣费失败',
    };
    notify(statusMap[paymentStatus]);
  };

  const deleteSubscriptionPayment = (paymentId: number) => {
    setBundle((prev) => ({
      ...prev,
      subscriptionPayments: prev.subscriptionPayments.filter((p) => p.id !== paymentId),
    }));
    notify('账单记录已删除，累计金额已同步更新', 'info');
  };

  const saveValueRecord: WorkbenchContextValue['saveValueRecord'] = (rec) => {
    setBundle((prev) => {
      const nextId = rec.id ?? Math.max(500, ...prev.valueRecords.map((r) => r.id)) + 1;
      const item: ValueRecord = { ...rec, id: nextId };
      const exists = prev.valueRecords.some((r) => r.id === nextId);
      return {
        ...prev,
        valueRecords: exists
          ? prev.valueRecords.map((r) => (r.id === nextId ? item : r))
          : [item, ...prev.valueRecords],
        settings: awardMissionIfEligible(prev.settings, 'first_value', 30),
      };
    });
    notify(rec.id ? '价值账本记录已更新' : `已记一笔${rec.billType} · ¥${rec.amount}`);
  };

  const deleteValueRecord = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      valueRecords: prev.valueRecords.filter((r) => r.id !== id),
    }));
    notify('账本记录已移除', 'info');
  };

  const saveMoodLog: WorkbenchContextValue['saveMoodLog'] = (mood) => {
    setBundle((prev) => {
      const nextId = mood.id ?? Math.max(600, ...prev.moodLogs.map((m) => m.id)) + 1;
      const item: MoodLog = { ...mood, id: nextId };
      const exists = prev.moodLogs.some((m) => m.id === nextId);
      return {
        ...prev,
        moodLogs: exists
          ? prev.moodLogs.map((m) => (m.id === nextId ? item : m))
          : [item, ...prev.moodLogs],
        settings: awardMissionIfEligible(prev.settings, 'first_mood', 20),
      };
    });
    notify(mood.isShredded ? '烦恼已粉碎封存，向前看 🍃' : '此刻感悟已归入心底 ❤️');
  };

  const shredMoodLog = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      moodLogs: prev.moodLogs.map((m) =>
        m.id === id ? { ...m, type: 'shred', isShredded: true } : m
      ),
    }));
    notify('情绪已粉碎，具体文字已在时间线上模糊隐藏 🍃');
  };

  const deleteMoodLog = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      moodLogs: prev.moodLogs.filter((m) => m.id !== id),
    }));
    notify('情绪记录已彻底抹除', 'info');
  };

  const saveTimeSlice: WorkbenchContextValue['saveTimeSlice'] = (slice) => {
    setBundle((prev) => {
      const nextId = slice.id ?? Math.max(700, ...prev.timeSlices.map((t) => t.id)) + 1;
      const item: TimeSlice = { ...slice, id: nextId };
      const exists = prev.timeSlices.some((t) => t.id === nextId);
      return {
        ...prev,
        timeSlices: exists
          ? prev.timeSlices.map((t) => (t.id === nextId ? item : t))
          : [item, ...prev.timeSlices],
        settings: awardMissionIfEligible(prev.settings, 'first_time', 20),
      };
    });
    notify(`时间切片 (${slice.durationMinutes} 分钟) 已记录`);
  };

  const deleteTimeSlice = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      timeSlices: prev.timeSlices.filter((t) => t.id !== id),
    }));
    notify('时间切片已删除', 'info');
  };

  const saveSeedCoolingItem: WorkbenchContextValue['saveSeedCoolingItem'] = (itemInput) => {
    let saved!: SeedCoolingItem;
    setBundle((prev) => {
      const nextId = itemInput.id ?? Math.max(800, ...prev.seedItems.map((s) => s.id)) + 1;
      saved = { ...itemInput, id: nextId };
      const exists = prev.seedItems.some((s) => s.id === nextId);
      const nextSettings =
        saved.status === 'cooling'
          ? awardMissionIfEligible(prev.settings, 'first_cooling', 40)
          : prev.settings;
      return {
        ...prev,
        seedItems: exists
          ? prev.seedItems.map((s) => (s.id === nextId ? saved : s))
          : [saved, ...prev.seedItems],
        settings: nextSettings,
      };
    });
    notify(
      itemInput.status === 'cooling'
        ? `已冻结消费 🧊 开始 ${itemInput.durationHours || 24} 小时冷静倒计时`
        : '已存入种草清单 🌱'
    );
    return saved;
  };

  const moveSeedToCooling = (id: number, durationHours: number, triggerReason: string) => {
    setBundle((prev) => ({
      ...prev,
      seedItems: prev.seedItems.map((s) =>
        s.id === id
          ? {
              ...s,
              status: 'cooling',
              coolingAt: Date.now(),
              durationHours,
              triggerReason,
            }
          : s
      ),
      settings: awardMissionIfEligible(prev.settings, 'first_cooling', 40),
    }));
    notify('已移入购物冷静池，开始倒计时 ❄️');
  };

  const finalizeCoolingItem = (
    id: number,
    decision: 'purchased' | 'rejected' | 'back_to_seed'
  ) => {
    const target = bundle.seedItems.find((s) => s.id === id);
    if (!target) return;
    setBundle((prev) => {
      const nextSeeds = prev.seedItems.map((s) => {
        if (s.id !== id) return s;
        if (decision === 'back_to_seed') {
          return { ...s, status: 'active' as const, coolingAt: null, finalizedAt: null };
        }
        return {
          ...s,
          status: decision,
          finalizedAt: Date.now(),
        };
      });

      // Automatically record an expense in Value Ledger when confirmed purchased
      let nextValueRecords = prev.valueRecords;
      if (decision === 'purchased' && target.price > 0) {
        const nextVid = Math.max(500, ...prev.valueRecords.map((r) => r.id)) + 1;
        nextValueRecords = [
          {
            id: nextVid,
            billType: '支出',
            amount: target.price,
            type: 'gui',
            category: '冷静期购入',
            tags: ['冷静决策'],
            note: `经冷静期确认购入：${target.title}`,
            createdAt: Date.now(),
          },
          ...prev.valueRecords,
        ];
      }

      return {
        ...prev,
        seedItems: nextSeeds,
        valueRecords: nextValueRecords,
      };
    });

    if (decision === 'rejected') {
      notify(`成功拔草！避免冲动支出 ¥${target.price} ✂️`);
    } else if (decision === 'purchased') {
      notify(`已确认购买并记入价值账本（可一键同步到物品资产）`);
    } else {
      notify('已退回种草清单继续观察 🌱');
    }
  };

  const syncPurchasedSeedToGoods = (seedId: number, categoryId = 1): GoodsItem | null => {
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
      remarks: [seed.channel ? `渠道：${seed.channel}` : '', seed.note].filter(Boolean).join(' · '),
    });
    setBundle((prev) => ({
      ...prev,
      seedItems: prev.seedItems.map((s) =>
        s.id === seedId ? { ...s, syncedGoodsId: created.id } : s
      ),
    }));
    notify(`「${seed.title}」已同步至首页物品资产库！`);
    return created;
  };

  const deleteSeedItem = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      seedItems: prev.seedItems.filter((s) => s.id !== id),
    }));
    notify('心愿/冷静记录已移除', 'info');
  };

  const updateReminderRule = (id: number, patch: Partial<ReminderRule>) => {
    setBundle((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) =>
        r.id === id ? { ...r, ...patch, updatedAt: Date.now() } : r
      ),
    }));
    notify('提醒规则已更新');
  };

  const deleteReminderRule = (id: number) => {
    setBundle((prev) => ({
      ...prev,
      reminders: prev.reminders.filter((r) => r.id !== id),
    }));
    notify('提醒规则已删除（关联物品/订阅不受影响）', 'info');
  };

  const cleanInvalidReminders = (): number => {
    let removed = 0;
    setBundle((prev) => {
      const valid = prev.reminders.filter((r) => {
        if (r.sourceType === 'goods') {
          const g = prev.goods.find((x) => x.id === r.sourceId && !x.deleteDate);
          return Boolean(g && g.warrantyDate);
        }
        const s = prev.subscriptions.find((x) => x.id === r.sourceId && !x.deleteDate);
        if (!s || s.cycleUnit === 'lifetime' || s.status === 'cancelled') return false;
        if (r.eventType === 'trial_end') return Boolean(s.trialEndDate);
        return Boolean(s.nextBillingDate);
      });
      removed = prev.reminders.length - valid.length;
      return { ...prev, reminders: valid };
    });
    notify(removed > 0 ? `已清理 ${removed} 条失效提醒规则` : '当前提醒规则均有效');
    return removed;
  };

  const resyncReminders = (): number => {
    const nowTs = Date.now();
    let activeCount = 0;
    setBundle((prev) => {
      const next = prev.reminders.map((r) => {
        if (r.enabled && prev.settings.globalReminderEnabled) activeCount += 1;
        return { ...r, lastScheduledAt: nowTs, updatedAt: nowTs };
      });
      return { ...prev, reminders: next };
    });
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => undefined);
    }
    notify(`已重新同步 ${activeCount} 条启用中的提醒计划`);
    return activeCount;
  };

  const saveWallLayout = (scopeKey: string, layout: WallLayoutConfig) => {
    setBundle((prev) => ({
      ...prev,
      wallLayouts: { ...prev.wallLayouts, [scopeKey]: layout },
    }));
  };

  const claimMission = (missionId: string, pointsReward: number, label: string) => {
    if (bundle.settings.completedMissions.includes(missionId)) {
      notify('该任务奖励已领取', 'info');
      return;
    }
    setBundle((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        points: prev.settings.points + pointsReward,
        completedMissions: [...prev.settings.completedMissions, missionId],
      },
    }));
    notify(`${label} 完成，+${pointsReward} 积分！`);
  };

  const createBackupDownload = async (format: 'aiji' | 'guifou' = 'aiji'): Promise<string> => {
    const nowTs = Date.now();
    const totalCount =
      activeGoods.length +
      activeSubscriptions.length +
      bundle.valueRecords.length +
      bundle.moodLogs.length +
      bundle.timeSlices.length +
      bundle.seedItems.length;

    const payload: PersistedBundle = {
      ...bundle,
      exportedAt: nowTs,
      settings: { ...bundle.settings, lastBackupAt: nowTs },
    };

    const jsonStr = JSON.stringify(payload, null, 2);
    const zip = new JSZip();
    zip.file('aiji_backup.json', jsonStr);
    zip.file(
      'manifest.json',
      JSON.stringify(
        {
          app: 'Ai 记 (Aiji)',
          compatibleWith: ['aiji', 'guifou'],
          version: 1,
          exportedAt: new Date(nowTs).toISOString(),
          totalRecords: totalCount,
        },
        null,
        2
      )
    );

    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const dateTag = todayISO().replace(/-/g, '');
    const fileName = `aiji_backup_${dateTag}_${String(nowTs).slice(-4)}.${format}`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    // Compact sync code encoded in UTF-8 Base64 stored in local snapshot list
    const syncCode = `AIJI-${dateTag}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    try {
      localStorage.setItem(`aiji_sync_${syncCode}`, jsonStr);
    } catch {
      // ignore quota overflow for secondary sync slot
    }

    const snap: BackupSnapshotRecord = {
      id: String(nowTs),
      name: fileName,
      createdAt: nowTs,
      itemCount: totalCount,
      sizeBytes: blob.size,
      syncCode,
    };

    setBundle((prev) => ({
      ...prev,
      settings: awardMissionIfEligible({ ...prev.settings, lastBackupAt: nowTs }, 'first_backup', 70),
      backupSnapshots: [snap, ...prev.backupSnapshots.slice(0, 9)],
    }));

    notify(`备份成功！已下载 ${fileName}（同步码：${syncCode}）`);
    return syncCode;
  };

  const applyRestoredPayload = (parsed: Partial<PersistedBundle>) => {
    if (!parsed || (!Array.isArray(parsed.goods) && !Array.isArray(parsed.subscriptions))) {
      throw new Error('备份文件缺少有效的资产或订阅数据结构');
    }
    setBundle((prev) => ({
      version: 1,
      appName: 'Ai 记 (Aiji)',
      exportedAt: Date.now(),
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}), lastBackupAt: Date.now() },
      exchangeRates: { ...DEFAULT_EXCHANGE_RATES, ...(parsed.exchangeRates || {}) },
      goods: parsed.goods || [],
      goodsUsage: parsed.goodsUsage || [],
      goodsCategories: parsed.goodsCategories || DEFAULT_GOODS_CATEGORIES,
      subscriptions: parsed.subscriptions || [],
      subscriptionCategories: parsed.subscriptionCategories || DEFAULT_SUBSCRIPTION_CATEGORIES,
      subscriptionPayments: parsed.subscriptionPayments || [],
      subscriptionPriceHistory: parsed.subscriptionPriceHistory || [],
      reminders: parsed.reminders || [],
      valueRecords: parsed.valueRecords || [],
      moodLogs: parsed.moodLogs || [],
      timeSlices: parsed.timeSlices || [],
      seedItems: parsed.seedItems || [],
      wallLayouts: parsed.wallLayouts || prev.wallLayouts,
      backupSnapshots: prev.backupSnapshots,
    }));
  };

  const importBackupFile = async (file: File): Promise<void> => {
    try {
      // Try reading as ZIP (.aiji / .guifou / .zip) first, fallback to plain JSON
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
        // Not a zip file, try plain UTF-8 JSON
      }
      if (!jsonText) {
        jsonText = await file.text();
      }
      const parsed = JSON.parse(jsonText);
      applyRestoredPayload(parsed);
      notify(`数据恢复已完成（来源：${file.name}）`);
    } catch (err) {
      notify(`恢复失败：${err instanceof Error ? err.message : '文件格式不正确'}`, 'error');
      throw err;
    }
  };

  const importFromSyncCode = async (syncCodeInput: string): Promise<void> => {
    const clean = syncCodeInput.trim();
    if (!clean) {
      notify('请输入同步码或备份 JSON 口令', 'error');
      return;
    }
    const stored = localStorage.getItem(`aiji_sync_${clean}`);
    if (stored) {
      applyRestoredPayload(JSON.parse(stored));
      notify(`已通过同步码 ${clean} 完成覆盖恢复`);
      return;
    }
    // Also support pasting raw JSON / base64 sync payload across browsers
    try {
      const decoded = clean.startsWith('{') ? clean : decodeURIComponent(escape(atob(clean)));
      const parsed = JSON.parse(decoded);
      applyRestoredPayload(parsed);
      notify('已从跨设备同步口令完成数据恢复');
    } catch {
      notify('未找到匹配的同步码或口令格式无效', 'error');
    }
  };

  const resetToDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setBundle({
      version: 1,
      appName: 'Ai 记 (Aiji)',
      exportedAt: Date.now(),
      settings: DEFAULT_SETTINGS,
      exchangeRates: DEFAULT_EXCHANGE_RATES,
      goods: SAMPLE_GOODS,
      goodsUsage: SAMPLE_GOODS_USAGE,
      goodsCategories: DEFAULT_GOODS_CATEGORIES,
      subscriptions: SAMPLE_SUBSCRIPTIONS,
      subscriptionCategories: DEFAULT_SUBSCRIPTION_CATEGORIES,
      subscriptionPayments: SAMPLE_SUBSCRIPTION_PAYMENTS,
      subscriptionPriceHistory: SAMPLE_PRICE_HISTORY,
      reminders: SAMPLE_REMINDERS,
      valueRecords: SAMPLE_VALUE_RECORDS,
      moodLogs: SAMPLE_MOOD_LOGS,
      timeSlices: SAMPLE_TIME_SLICES,
      seedItems: SAMPLE_SEED_ITEMS,
      wallLayouts: { all: DEFAULT_WALL_LAYOUT },
      backupSnapshots: [],
    });
    notify('已恢复完整的演示样本数据');
  };

  const clearAllData = () => {
    setBundle((prev) => ({
      ...prev,
      goods: [],
      goodsUsage: [],
      subscriptions: [],
      subscriptionPayments: [],
      subscriptionPriceHistory: [],
      reminders: [],
      valueRecords: [],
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
    }));
    notify('已清空全部记录，可开始录入属于你的第一件物品', 'info');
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
        moodLogs: bundle.moodLogs,
        timeSlices: bundle.timeSlices,
        seedItems: bundle.seedItems,
        wallLayouts: bundle.wallLayouts,
        backupSnapshots: bundle.backupSnapshots,
        toasts,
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
