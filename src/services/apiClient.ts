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
  email?: string;
  emailVerified?: boolean;
  role?: 'user' | 'super_admin';
  status?: 'active' | 'disabled';
  wxOpenId?: string;
  createdAt: number;
}

export interface PublicAuthConfig {
  siteTitle: string;
  allowRegistration: boolean;
  allowPublicWorkspace: boolean;
  requireEmailVerification: boolean;
  smtpConfigured: boolean;
  trialEnabled?: boolean;
  trialUsername?: string;
  trialPassword?: string;
}

export interface AdminUserSummary extends UserAccount {
  updatedAt: number;
  goodsCount: number;
  wealthCount: number;
  subsCount: number;
  ledgerCount: number;
}

export interface SystemConfig {
  siteTitle: string;
  allowRegistration: boolean;
  allowPublicWorkspace: boolean;
  requireEmailVerification: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass?: string;
  smtpPassSet: boolean;
  smtpFrom: string;
  smtpFromName: string;
  smtpReplyTo: string;
  smtpSslMode: 'ssl' | 'starttls' | 'none';
  wxAppId: string;
  wxSecret?: string;
  wxSecretSet: boolean;
}

export interface EncryptionStatus {
  mode: 'server' | 'e2ee';
  serverAtRest: string;
  kdfSalt?: string;
  kdfIterations?: number;
  wrappedDekPass?: string;
  wrappedDekRecovery?: string;
  enabledAt?: number;
  keyUpdatedAt?: number;
  emailBound?: boolean;
  email?: string;
  canEnable?: boolean;
  canEnableReason?: string;
  smtpConfigured?: boolean;
}

export interface AdminOverviewPayload {
  runtime: {
    version: string;
    goVersion: string;
    goroutines: number;
    allocBytes: number;
    sysBytes: number;
    uptimeSeconds: number;
    dbEngine: string;
    smtpReady: boolean;
    wechatReady: boolean;
    encryptionAtRest?: string;
  };
  users: {
    total: number;
    active: number;
    disabled: number;
    emailVerified: number;
    superAdmins: number;
    e2eeUsers?: number;
  };
  media: {
    fileCount: number;
    totalBytes: number;
    orphanCount: number;
    orphanBytes: number;
  };
  tables: Array<{ table: string; label: string; rows: number }>;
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
  e2eeSettings?: string;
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
    apiFetch<{ status: string; version: string; serverTime: number }>('/api/v1/health'),

  authConfig: () => apiFetch<PublicAuthConfig>('/api/v1/auth/config'),

  me: () =>
    apiFetch<{
      authenticated: boolean;
      requireLogin?: boolean;
      allowRegister?: boolean;
      emailVerify?: boolean;
      user?: UserAccount;
    }>('/api/v1/auth/me'),

  sendEmailCode: (email: string, purpose: 'register' | 'reset_password' | 'bind_email') =>
    apiFetch<{ ok: boolean; message: string }>('/api/v1/auth/send-code', {
      method: 'POST',
      body: JSON.stringify({ email, purpose }),
    }),

  login: (username: string, password: string) =>
    apiFetch<{ token: string; user: UserAccount }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  register: (payload: {
    username: string;
    email: string;
    emailCode: string;
    password: string;
    nickname: string;
  }) =>
    apiFetch<{ token: string; user: UserAccount }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetPassword: (payload: { email: string; emailCode: string; newPassword: string }) =>
    apiFetch<{ ok: boolean; token: string; user: UserAccount }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bindEmail: (payload: { email: string; emailCode: string }) =>
    apiFetch<{ ok: boolean; user: UserAccount }>('/api/v1/auth/bind-email', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  changePassword: (payload: { oldPassword: string; newPassword: string }) =>
    apiFetch<{ ok: boolean }>('/api/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEncryptionStatus: () => apiFetch<EncryptionStatus>('/api/v1/auth/encryption'),

  enableE2EE: (payload: {
    kdfSalt: string;
    kdfIterations: number;
    wrappedDekPass: string;
    wrappedDekRecovery: string;
    authProof: string;
    recoveryKeyForEmail?: string;
    bundle: unknown;
  }) =>
    apiFetch<{
      ok: boolean;
      emailSent: boolean;
      emailError?: string;
      maskedEmail?: string;
      encryption: EncryptionStatus;
      bundle: PersistedBundle & { serverTime: number; e2eeSettings?: string };
    }>('/api/v1/auth/encryption/enable-e2ee', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateE2EEKeys: (payload: {
    authProof: string;
    wrappedDekPass: string;
    viaRecovery?: boolean;
  }) =>
    apiFetch<{
      ok: boolean;
      emailSent: boolean;
      encryption: EncryptionStatus;
    }>('/api/v1/auth/encryption/update-e2ee-keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  disableE2EE: (payload: { authProof: string; bundle: PersistedBundle }) =>
    apiFetch<{
      ok: boolean;
      encryption: EncryptionStatus;
      bundle: PersistedBundle & { serverTime: number };
    }>('/api/v1/auth/encryption/disable-e2ee', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bootstrap: () =>
    apiFetch<PersistedBundle & { serverTime: number; e2eeSettings?: string }>('/api/v1/bootstrap'),

  replaceBundle: (bundle: unknown) =>
    apiFetch<PersistedBundle & { serverTime: number; e2eeSettings?: string }>('/api/v1/bundle', {
      method: 'PUT',
      body: JSON.stringify(bundle),
    }),

  resetDemo: () =>
    apiFetch<PersistedBundle & { serverTime: number }>('/api/v1/bundle/reset-demo', {
      method: 'POST',
    }),

  pushDelta: (payload: SyncPushPayload) =>
    apiFetch<{ ok: boolean; serverTime: number }>('/api/v1/sync/push', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  pullDelta: (sinceMs: number) =>
    apiFetch<SyncPullPayload>(`/api/v1/sync/pull?since=${sinceMs}`),

  saveSyncCode: (payload: {
    syncCode: string;
    name: string;
    bundleJson: string;
    itemCount: number;
    sizeBytes: number;
  }) =>
    apiFetch<{ ok: boolean; syncCode: string }>('/api/v1/sync-codes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSyncCodeBundle: (code: string) =>
    apiFetch<PersistedBundle>(`/api/v1/sync-codes/${encodeURIComponent(code)}`),

  uploadImageDataUrl: (dataUrl: string) =>
    apiFetch<{ url: string; path: string; hash: string; size: number }>('/api/v1/media/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),

  aiChatProxy: (payload: {
    endpoint: string;
    apiKey: string;
    model: string;
    messages: Array<{ role: string; content: string }>;
  }) =>
    apiFetch<{
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string } | string;
    }>('/api/v1/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Super Admin Console endpoints
  admin: {
    status: () =>
      apiFetch<{
        initialized: boolean;
        authenticated: boolean;
        isSuperAdmin: boolean;
        user?: UserAccount;
      }>('/api/v1/admin/status'),

    bootstrap: (payload: {
      setupToken: string;
      username: string;
      nickname: string;
      email: string;
      password: string;
    }) =>
      apiFetch<{ ok: boolean; token: string; user: UserAccount }>('/api/v1/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    overview: () => apiFetch<AdminOverviewPayload>('/api/v1/admin/overview'),

    listUsers: () => apiFetch<{ items: AdminUserSummary[] }>('/api/v1/admin/users'),

    createUser: (payload: {
      username: string;
      nickname: string;
      email: string;
      emailVerified: boolean;
      password: string;
      role: 'user' | 'super_admin';
    }) =>
      apiFetch<{ ok: boolean; user: UserAccount }>('/api/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    updateUser: (
      id: string,
      payload: {
        nickname?: string;
        email?: string;
        emailVerified?: boolean;
        role?: 'user' | 'super_admin';
        status?: 'active' | 'disabled';
        newPassword?: string;
      }
    ) =>
      apiFetch<{ ok: boolean; user: UserAccount }>(
        `/api/v1/admin/users/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      ),

    deleteUser: (id: string) =>
      apiFetch<{ ok: boolean }>(`/api/v1/admin/users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),

    getConfig: () => apiFetch<SystemConfig>('/api/v1/admin/config'),

    updateConfig: (cfg: SystemConfig) =>
      apiFetch<{ ok: boolean; config: SystemConfig }>('/api/v1/admin/config', {
        method: 'PUT',
        body: JSON.stringify(cfg),
      }),

    testSmtp: (toEmail: string, config?: SystemConfig) =>
      apiFetch<{ ok: boolean; message: string }>('/api/v1/admin/smtp/test', {
        method: 'POST',
        body: JSON.stringify({ toEmail, config }),
      }),

    cleanupMedia: () =>
      apiFetch<{ ok: boolean; deletedCount: number; freedBytes: number }>(
        '/api/v1/admin/media/cleanup',
        { method: 'POST' }
      ),

    resetPublicWorkspace: () =>
      apiFetch<{ ok: boolean }>('/api/v1/admin/public-workspace/reset', {
        method: 'POST',
      }),

    resetTrialWorkspace: () =>
      apiFetch<{ ok: boolean }>('/api/v1/admin/trial-workspace/reset', {
        method: 'POST',
      }),
  },
};
