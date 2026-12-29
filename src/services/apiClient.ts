import { PersistedBundle } from '../store/WorkbenchContext';
import {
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
  WealthAccount,
  WealthRepaymentRecord,
  WorkbenchSettings,
} from '../types/models';

const TOKEN_STORAGE_KEY = 'aiji_jwt_token';

export interface UserAccount {
  id: string;
  username: string;
  nickname: string;
  wxOpenId?: string;
  createdAt: number;
}

export interface DeletedRecord {
  table:
    | 'goods'
    | 'goodsUsage'
    | 'goodsCategories'
    | 'subscriptions'
    | 'subscriptionCategories'
    | 'subscriptionPayments'
    | 'subscriptionPriceHistory'
    | 'reminders'
    | 'valueRecords'
    | 'wealthAccounts'
    | 'wealthRepayments'
    | 'moodLogs'
    | 'timeSlices'
    | 'seedItems';
  id: number;
}

export interface SyncPushPayload {
  clientId?: string;
  settings?: WorkbenchSettings;
  exchangeRates?: Record<CurrencyCode, number>;
  wallLayouts?: Record<string, WallLayoutConfig>;
  goods?: GoodsItem[];
  goodsUsage?: GoodsUsageRecord[];
  goodsCategories?: GoodsCategory[];
  subscriptions?: SubscriptionItem[];
  subscriptionCategories?: SubscriptionCategory[];
  subscriptionPayments?: SubscriptionPayment[];
  subscriptionPriceHistory?: SubscriptionPriceHistory[];
  reminders?: ReminderRule[];
  valueRecords?: ValueRecord[];
  wealthAccounts?: WealthAccount[];
  wealthRepayments?: WealthRepaymentRecord[];
  moodLogs?: MoodLog[];
  timeSlices?: TimeSlice[];
  seedItems?: SeedCoolingItem[];
  deletions?: DeletedRecord[];
}

export interface SyncPullPayload extends SyncPushPayload {
  serverTime: number;
  since: number;
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'X-Client-Platform': 'web',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (!(init.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const resp = await fetch(path, { ...init, headers });
  const text = await resp.text();
  const data = text ? JSON.parse(text) : {};
  if (!resp.ok) {
    throw new Error(data?.error || `HTTP ${resp.status}`);
  }
  return data as T;
}

export const aijiApi = {
  health: () =>
    apiFetch<{ status: string; engine: string; version: string; serverTime: number }>(
      './api/v1/health'
    ),

  me: () =>
    apiFetch<{ authenticated: boolean; user: UserAccount; engine: string }>('./api/v1/auth/me'),

  login: (username: string, password: string) =>
    apiFetch<{ token: string; user: UserAccount }>('./api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  register: (username: string, password: string, nickname: string) =>
    apiFetch<{ token: string; user: UserAccount }>('./api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, nickname }),
    }),

  bootstrap: () =>
    apiFetch<PersistedBundle & { serverTime: number; engine: string }>('./api/v1/bootstrap'),

  replaceBundle: (bundle: PersistedBundle) =>
    apiFetch<PersistedBundle & { serverTime: number; engine: string }>('./api/v1/bundle', {
      method: 'PUT',
      body: JSON.stringify(bundle),
    }),

  resetDemo: () =>
    apiFetch<PersistedBundle & { serverTime: number; engine: string }>(
      './api/v1/bundle/reset-demo',
      { method: 'POST' }
    ),

  pushDelta: (payload: SyncPushPayload) =>
    apiFetch<{ ok: boolean; serverTime: number; engine: string }>('./api/v1/sync/push', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  pullDelta: (sinceMs: number) =>
    apiFetch<SyncPullPayload>(`./api/v1/sync/pull?since=${sinceMs}`),

  saveSyncCode: (payload: {
    syncCode: string;
    name: string;
    bundleJson: string;
    itemCount: number;
    sizeBytes: number;
  }) =>
    apiFetch<{ ok: boolean; syncCode: string }>('./api/v1/sync-codes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSyncCodeBundle: (code: string) =>
    apiFetch<PersistedBundle>(`./api/v1/sync-codes/${encodeURIComponent(code)}`),

  uploadImageDataUrl: (dataUrl: string) =>
    apiFetch<{ url: string; path: string; hash: string; size: number }>('./api/v1/media/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),
};
