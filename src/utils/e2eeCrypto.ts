import type { PersistedBundle } from '../store/WorkbenchContext';
import type { SyncPullPayload, SyncPushPayload } from '../services/apiClient';
import type {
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
  WealthAccount,
  WealthRepaymentRecord,
  WorkbenchSettings,
} from '../types/models';

export const E2EE_PREFIX = 'e2ee:v1:';
export const WRAP_PREFIX = 'w1:';
export const DEFAULT_KDF_ITERATIONS = 310000;

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const AAD_DATA = new TextEncoder().encode('aiji-e2ee-v1');
const AAD_WRAP = new TextEncoder().encode('aiji-dek-wrap-v1');
const AUTH_PROOF_MSG = new TextEncoder().encode('aiji-e2ee-auth-v1');

export interface E2EESessionMaterial {
  rawDek: Uint8Array;
  dekKey: CryptoKey;
  authProof: string;
}

interface E2EESettingsEnvelope {
  settings: WorkbenchSettings;
  exchangeRates: Record<CurrencyCode, number>;
  wallLayouts: Record<string, WallLayoutConfig>;
  backupSnapshots?: BackupSnapshotRecord[];
}

export function assertWebCryptoAvailable(): SubtleCrypto {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error('当前浏览器环境不支持 WebCrypto 安全加密接口（请使用 HTTPS 或 localhost 访问）');
  }
  return globalThis.crypto.subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64.trim());
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function asBufferSource(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

export function generateSaltBase64(byteLen = 16): string {
  assertWebCryptoAvailable();
  const salt = new Uint8Array(byteLen);
  globalThis.crypto.getRandomValues(salt);
  return bytesToBase64(salt);
}

export function generateRawDEK(): Uint8Array {
  assertWebCryptoAvailable();
  const dek = new Uint8Array(32);
  globalThis.crypto.getRandomValues(dek);
  return dek;
}

/**
 * Generates a 160-bit recovery key formatted as AIJI-RK-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX.
 */
export function generateRecoveryKey(): string {
  assertWebCryptoAvailable();
  const randomBytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(randomBytes);

  let bits = 0;
  let value = 0;
  const chars: string[] = [];
  for (let i = 0; i < randomBytes.length; i += 1) {
    value = (value << 8) | randomBytes[i];
    bits += 8;
    while (bits >= 5) {
      chars.push(RECOVERY_ALPHABET[(value >>> (bits - 5)) & 31]);
      bits -= 5;
    }
  }
  const groups: string[] = [];
  for (let i = 0; i < 32; i += 4) {
    groups.push(chars.slice(i, i + 4).join(''));
  }
  return `AIJI-RK-${groups.join('-')}`;
}

export function normalizeRecoveryKey(input: string): string {
  let clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.startsWith('AIJIRK')) {
    clean = clean.slice(6);
  }
  if (clean.length !== 32) {
    throw new Error('应急恢复密钥格式不正确，请核对完整的 32 位恢复密钥（含 AIJI-RK- 前缀）');
  }
  for (let i = 0; i < clean.length; i += 1) {
    if (!RECOVERY_ALPHABET.includes(clean[i])) {
      throw new Error(`应急恢复密钥包含无效字符「${clean[i]}」，请仔细核对（不含 0、1、I、O）`);
    }
  }
  const groups: string[] = [];
  for (let i = 0; i < 32; i += 4) {
    groups.push(clean.slice(i, i + 4));
  }
  return `AIJI-RK-${groups.join('-')}`;
}

export async function importDEK(rawDek: Uint8Array): Promise<CryptoKey> {
  const subtle = assertWebCryptoAvailable();
  return subtle.importKey('raw', asBufferSource(rawDek), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function computeAuthProof(rawDek: Uint8Array): Promise<string> {
  const subtle = assertWebCryptoAvailable();
  const hmacKey = await subtle.importKey(
    'raw',
    asBufferSource(rawDek),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await subtle.sign('HMAC', hmacKey, asBufferSource(AUTH_PROOF_MSG));
  return bytesToHex(new Uint8Array(sig));
}

export async function buildSessionMaterial(rawDek: Uint8Array): Promise<E2EESessionMaterial> {
  const [dekKey, authProof] = await Promise.all([importDEK(rawDek), computeAuthProof(rawDek)]);
  return { rawDek, dekKey, authProof };
}

export async function deriveKEK(
  secret: string,
  saltB64: string,
  iterations = DEFAULT_KDF_ITERATIONS
): Promise<CryptoKey> {
  const subtle = assertWebCryptoAvailable();
  const saltBytes = base64ToBytes(saltB64);
  const baseKey = await subtle.importKey(
    'raw',
    asBufferSource(new TextEncoder().encode(secret)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: asBufferSource(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function wrapDEK(rawDek: Uint8Array, kek: CryptoKey): Promise<string> {
  const subtle = assertWebCryptoAvailable();
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const ct = await subtle.encrypt(
    { name: 'AES-GCM', iv: asBufferSource(iv), additionalData: asBufferSource(AAD_WRAP) },
    kek,
    asBufferSource(rawDek)
  );
  return WRAP_PREFIX + bytesToBase64(concatBytes(iv, new Uint8Array(ct)));
}

export async function unwrapDEK(wrapped: string, kek: CryptoKey): Promise<Uint8Array> {
  const subtle = assertWebCryptoAvailable();
  if (!wrapped || !wrapped.startsWith(WRAP_PREFIX)) {
    throw new Error('密钥信封数据缺失或格式损坏');
  }
  const raw = base64ToBytes(wrapped.slice(WRAP_PREFIX.length));
  if (raw.length < 12 + 32 + 16) {
    throw new Error('密钥信封长度异常');
  }
  const iv = raw.slice(0, 12);
  const ct = raw.slice(12);
  try {
    const plain = await subtle.decrypt(
      { name: 'AES-GCM', iv: asBufferSource(iv), additionalData: asBufferSource(AAD_WRAP) },
      kek,
      asBufferSource(ct)
    );
    return new Uint8Array(plain);
  } catch {
    throw new Error('独立加密主密码或应急恢复密钥不正确，无法解开端到端密钥');
  }
}

export async function encryptJSON(value: unknown, dekKey: CryptoKey): Promise<string> {
  const subtle = assertWebCryptoAvailable();
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  const ct = await subtle.encrypt(
    { name: 'AES-GCM', iv: asBufferSource(iv), additionalData: asBufferSource(AAD_DATA) },
    dekKey,
    asBufferSource(encoded)
  );
  return E2EE_PREFIX + bytesToBase64(concatBytes(iv, new Uint8Array(ct)));
}

export async function decryptJSON<T>(cipherText: string, dekKey: CryptoKey): Promise<T> {
  const subtle = assertWebCryptoAvailable();
  if (!isE2EECipher(cipherText)) {
    throw new Error('端到端密文格式无效');
  }
  const raw = base64ToBytes(cipherText.slice(E2EE_PREFIX.length));
  if (raw.length < 28) {
    throw new Error('端到端密文长度不足');
  }
  const iv = raw.slice(0, 12);
  const ct = raw.slice(12);
  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: asBufferSource(iv), additionalData: asBufferSource(AAD_DATA) },
      dekKey,
      asBufferSource(ct)
    );
  } catch {
    throw new Error('端到端密文解密失败（密钥不匹配或密文损坏）');
  }
  const jsonText = new TextDecoder().decode(plainBuf);
  return JSON.parse(jsonText) as T;
}

export function isE2EECipher(v?: unknown): v is string {
  return typeof v === 'string' && v.startsWith(E2EE_PREFIX) && v.length > E2EE_PREFIX.length + 16;
}

type EntityCollectionKey =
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

const ENTITY_KEYS: EntityCollectionKey[] = [
  'goods',
  'goodsUsage',
  'goodsCategories',
  'subscriptions',
  'subscriptionCategories',
  'subscriptionPayments',
  'subscriptionPriceHistory',
  'reminders',
  'valueRecords',
  'wealthAccounts',
  'wealthRepayments',
  'moodLogs',
  'timeSlices',
  'seedItems',
];

export function hasE2EECipherInPayload(payload: {
  e2eeSettings?: string;
  [key: string]: unknown;
}): boolean {
  if (isE2EECipher(payload.e2eeSettings)) return true;
  for (const key of ENTITY_KEYS) {
    const arr = payload[key];
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (item && typeof item === 'object' && isE2EECipher((item as { e2ee?: unknown }).e2ee)) {
          return true;
        }
      }
    }
  }
  return false;
}

async function sealEntityItem<T extends { id: number }>(
  key: EntityCollectionKey,
  item: T,
  dekKey: CryptoKey
): Promise<T> {
  const cleanCopy: Record<string, unknown> = { ...(item as unknown as Record<string, unknown>) };
  delete cleanCopy.e2ee;
  const cipher = await encryptJSON(cleanCopy, dekKey);

  const stub: Record<string, unknown> = {
    id: item.id,
    e2ee: cipher,
  };
  if (typeof cleanCopy.syncId === 'string' && cleanCopy.syncId) {
    stub.syncId = cleanCopy.syncId;
  }
  if (typeof cleanCopy.updatedAt === 'number' && cleanCopy.updatedAt > 0) {
    stub.updatedAt = cleanCopy.updatedAt;
  }
  if (cleanCopy.deleteDate !== undefined && cleanCopy.deleteDate !== null) {
    stub.deleteDate = cleanCopy.deleteDate;
  }
  if (
    (key === 'goods' || key === 'wealthAccounts') &&
    typeof cleanCopy.sortOrder === 'number'
  ) {
    stub.sortOrder = cleanCopy.sortOrder;
  }
  // Keep uploaded server media path references visible for orphan file garbage collection,
  // while concealing inline base64 data: images inside the encrypted payload.
  if (
    typeof cleanCopy.iconName === 'string' &&
    cleanCopy.iconName &&
    !cleanCopy.iconName.startsWith('data:')
  ) {
    stub.iconName = cleanCopy.iconName;
  }
  if (
    typeof cleanCopy.imagePath === 'string' &&
    cleanCopy.imagePath &&
    !cleanCopy.imagePath.startsWith('data:')
  ) {
    stub.imagePath = cleanCopy.imagePath;
  }
  if (typeof cleanCopy.isAutoSync === 'boolean') {
    stub.isAutoSync = cleanCopy.isAutoSync;
  }

  return stub as unknown as T;
}

async function openEntityItem<T extends { id: number }>(
  key: EntityCollectionKey,
  item: T,
  dekKey: CryptoKey
): Promise<T> {
  const rawRec = item as unknown as Record<string, unknown>;
  if (!isE2EECipher(rawRec.e2ee)) {
    return item;
  }
  const opened = await decryptJSON<Record<string, unknown>>(rawRec.e2ee, dekKey);
  delete opened.e2ee;
  opened.id = item.id;
  if (typeof rawRec.updatedAt === 'number' && rawRec.updatedAt > 0 && 'updatedAt' in rawRec) {
    if (typeof opened.updatedAt !== 'number' || opened.updatedAt <= 0) {
      opened.updatedAt = rawRec.updatedAt;
    }
  }
  if (key === 'goods') {
    if (!Array.isArray(opened.tags)) opened.tags = [];
    if (!Array.isArray(opened.surcharges)) opened.surcharges = [];
    if (!Array.isArray(opened.incomes)) opened.incomes = [];
  } else if (key === 'valueRecords' || key === 'timeSlices') {
    if (!Array.isArray(opened.tags)) opened.tags = [];
  } else if (key === 'seedItems') {
    if (!Array.isArray(opened.reasonTags)) opened.reasonTags = [];
  }
  return opened as unknown as T;
}

export async function sealPushPayload(
  payload: SyncPushPayload,
  latestBundle: PersistedBundle,
  dekKey: CryptoKey
): Promise<SyncPushPayload> {
  const out: SyncPushPayload = {
    clientId: payload.clientId,
    deletions: payload.deletions,
  };

  if (payload.settings || payload.exchangeRates || payload.wallLayouts) {
    const env: E2EESettingsEnvelope = {
      settings: payload.settings
        ? { ...latestBundle.settings, ...payload.settings }
        : latestBundle.settings,
      exchangeRates: payload.exchangeRates
        ? { ...latestBundle.exchangeRates, ...payload.exchangeRates }
        : latestBundle.exchangeRates,
      wallLayouts: payload.wallLayouts
        ? { ...latestBundle.wallLayouts, ...payload.wallLayouts }
        : latestBundle.wallLayouts,
      backupSnapshots: latestBundle.backupSnapshots || [],
    };
    out.e2eeSettings = await encryptJSON(env, dekKey);
  }

  for (const key of ENTITY_KEYS) {
    const list = payload[key] as Array<{ id: number }> | undefined;
    if (list && list.length > 0) {
      const sealedList = await Promise.all(list.map((it) => sealEntityItem(key, it, dekKey)));
      (out as Record<string, unknown>)[key] = sealedList;
    }
  }
  return out;
}

export async function sealFullBundle(
  bundle: PersistedBundle,
  dekKey: CryptoKey
): Promise<Record<string, unknown>> {
  const env: E2EESettingsEnvelope = {
    settings: bundle.settings,
    exchangeRates: bundle.exchangeRates,
    wallLayouts: bundle.wallLayouts,
    backupSnapshots: bundle.backupSnapshots || [],
  };
  const e2eeSettings = await encryptJSON(env, dekKey);

  const wire: Record<string, unknown> = {
    version: bundle.version || 2,
    appName: bundle.appName || 'Ai 记 (Aiji)',
    exportedAt: Date.now(),
    e2eeSettings,
  };

  for (const key of ENTITY_KEYS) {
    const list = (bundle[key] as Array<{ id: number }>) || [];
    wire[key] = await Promise.all(list.map((it) => sealEntityItem(key, it, dekKey)));
  }
  return wire;
}

export function sortBundleCollections<
  T extends {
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
  },
>(data: T): T {
  const copy = { ...data };
  if (copy.goods) {
    copy.goods = [...copy.goods].sort((a, b) =>
      a.sortOrder !== b.sortOrder ? a.sortOrder - b.sortOrder : b.id - a.id
    );
  }
  if (copy.goodsUsage) {
    copy.goodsUsage = [...copy.goodsUsage].sort((a, b) =>
      a.occurredAt !== b.occurredAt ? b.occurredAt - a.occurredAt : b.id - a.id
    );
  }
  if (copy.goodsCategories) {
    copy.goodsCategories = [...copy.goodsCategories].sort((a, b) =>
      a.sortOrder !== b.sortOrder ? a.sortOrder - b.sortOrder : a.id - b.id
    );
  }
  if (copy.subscriptions) {
    copy.subscriptions = [...copy.subscriptions].sort((a, b) => b.id - a.id);
  }
  if (copy.subscriptionCategories) {
    copy.subscriptionCategories = [...copy.subscriptionCategories].sort((a, b) =>
      a.sortOrder !== b.sortOrder ? a.sortOrder - b.sortOrder : a.id - b.id
    );
  }
  if (copy.subscriptionPayments) {
    copy.subscriptionPayments = [...copy.subscriptionPayments].sort((a, b) =>
      a.billingDate !== b.billingDate
        ? b.billingDate.localeCompare(a.billingDate)
        : b.id - a.id
    );
  }
  if (copy.subscriptionPriceHistory) {
    copy.subscriptionPriceHistory = [...copy.subscriptionPriceHistory].sort((a, b) =>
      a.effectiveDate !== b.effectiveDate
        ? b.effectiveDate.localeCompare(a.effectiveDate)
        : b.id - a.id
    );
  }
  if (copy.reminders) {
    copy.reminders = [...copy.reminders].sort((a, b) => b.id - a.id);
  }
  if (copy.valueRecords) {
    copy.valueRecords = [...copy.valueRecords].sort((a, b) =>
      a.createdAt !== b.createdAt ? b.createdAt - a.createdAt : b.id - a.id
    );
  }
  if (copy.wealthAccounts) {
    copy.wealthAccounts = [...copy.wealthAccounts].sort((a, b) =>
      a.sortOrder !== b.sortOrder ? a.sortOrder - b.sortOrder : a.id - b.id
    );
  }
  if (copy.wealthRepayments) {
    copy.wealthRepayments = [...copy.wealthRepayments].sort((a, b) =>
      a.occurredDate !== b.occurredDate
        ? b.occurredDate.localeCompare(a.occurredDate)
        : b.id - a.id
    );
  }
  if (copy.moodLogs) {
    copy.moodLogs = [...copy.moodLogs].sort((a, b) =>
      a.createdAt !== b.createdAt ? b.createdAt - a.createdAt : b.id - a.id
    );
  }
  if (copy.timeSlices) {
    copy.timeSlices = [...copy.timeSlices].sort((a, b) =>
      a.createdAt !== b.createdAt ? b.createdAt - a.createdAt : b.id - a.id
    );
  }
  if (copy.seedItems) {
    copy.seedItems = [...copy.seedItems].sort((a, b) =>
      a.createdAt !== b.createdAt ? b.createdAt - a.createdAt : b.id - a.id
    );
  }
  return copy;
}

export async function openPulledPayload<
  T extends Partial<PersistedBundle> & {
    e2eeSettings?: string;
    serverTime?: number;
    since?: number;
    deletions?: SyncPullPayload['deletions'];
  },
>(raw: T, dekKey: CryptoKey): Promise<T> {
  const out: Record<string, unknown> = { ...raw };

  if (isE2EECipher(raw.e2eeSettings)) {
    const env = await decryptJSON<E2EESettingsEnvelope>(raw.e2eeSettings, dekKey);
    out.settings = env.settings;
    out.exchangeRates = env.exchangeRates;
    out.wallLayouts = env.wallLayouts;
    if (Array.isArray(env.backupSnapshots)) {
      out.backupSnapshots = env.backupSnapshots;
    }
    delete out.e2eeSettings;
  }

  for (const key of ENTITY_KEYS) {
    const list = raw[key] as Array<{ id: number }> | undefined;
    if (Array.isArray(list) && list.length > 0) {
      out[key] = await Promise.all(list.map((it) => openEntityItem(key, it, dekKey)));
    }
  }

  return sortBundleCollections(out as T);
}
