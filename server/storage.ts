import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  EmailAccount,
  EmailMessage,
  ImapPublicConfig,
  NotificationRecord,
  SyncLogEntry,
} from '../src/types/email.ts';

export interface StoredAccount extends EmailAccount {
  // Encrypted secrets stored server-side only; never serialized to API responses
  encryptedAccessToken?: string;
  encryptedRefreshToken?: string;
  encryptedImapSecret?: string;
  imapConfig?: ImapPublicConfig;
}

export interface UserVault {
  accounts: StoredAccount[];
  messages: EmailMessage[];
  notifications: NotificationRecord[];
  syncLogs: SyncLogEntry[];
  settings: AppSettings;
}

const DATA_DIR = path.resolve('.data');
const VAULT_FILE = path.join(DATA_DIR, 'vault.enc.json');
const MASTER_KEY_FILE = path.join(DATA_DIR, '.master.key');

const MAX_MESSAGES_PER_ACCOUNT = 60;
const MAX_NOTIFICATIONS = 300;
const MAX_SYNC_LOGS = 200;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function getMasterKey(): Buffer {
  const envKey = process.env['TOKEN_ENCRYPTION_KEY'];
  if (envKey && envKey.trim().length >= 32) {
    return crypto.createHash('sha256').update(envKey.trim()).digest();
  }
  ensureDataDir();
  if (fs.existsSync(MASTER_KEY_FILE)) {
    const hex = fs.readFileSync(MASTER_KEY_FILE, 'utf8').trim();
    if (hex.length === 64) {
      return Buffer.from(hex, 'hex');
    }
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(MASTER_KEY_FILE, key.toString('hex'), { mode: 0o600 });
  return key;
}

const MASTER_KEY = getMasterKey();

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string | undefined): string | null {
  if (!payload) return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;
  const [ivB64, tagB64, dataB64] = parts;
  try {
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    return null;
  }
}

export function defaultSettings(): AppSettings {
  return {
    language: 'bn',
    theme: 'light',
    globalNotificationsEnabled: true,
    privacyMode: false,
    soundEnabled: true,
    vibrationEnabled: true,
    syncIntervalSeconds: 60,
    adConfig: {
      enabled: true,
      testMode: true,
      appId: 'ca-app-pub-3940256099942544~3347511713',
      bannerUnitId: 'ca-app-pub-3940256099942544/6300978111',
      rewardedUnitId: 'ca-app-pub-3940256099942544/5224354917',
      consentGranted: false,
    },
  };
}

const globalVault = globalThis as typeof globalThis & {
  __aemVaultMap?: Map<string, UserVault>;
  __aemVaultLoaded?: boolean;
};

const vaultMap = (globalVault.__aemVaultMap ??= new Map<string, UserVault>());

function loadVaultFromDisk() {
  if (globalVault.__aemVaultLoaded) return;
  globalVault.__aemVaultLoaded = true;
  ensureDataDir();
  if (!fs.existsSync(VAULT_FILE)) return;
  try {
    const encryptedRaw = fs.readFileSync(VAULT_FILE, 'utf8');
    const decrypted = decryptSecret(encryptedRaw);
    if (!decrypted) return;
    const parsed = JSON.parse(decrypted) as Record<string, UserVault>;
    for (const [sid, vault] of Object.entries(parsed)) {
      vaultMap.set(sid, vault);
    }
  } catch (err) {
    console.error('Failed to load encrypted vault:', err);
  }
}

export function persistVaultToDisk() {
  ensureDataDir();
  try {
    const obj: Record<string, UserVault> = {};
    for (const [sid, vault] of vaultMap.entries()) {
      obj[sid] = vault;
    }
    const encrypted = encryptSecret(JSON.stringify(obj));
    fs.writeFileSync(VAULT_FILE, encrypted, { mode: 0o600 });
  } catch (err) {
    console.error('Failed to persist encrypted vault:', err);
  }
}

export function getOrCreateVault(sessionId: string): UserVault {
  loadVaultFromDisk();
  let vault = vaultMap.get(sessionId);
  if (!vault) {
    vault = {
      accounts: [],
      messages: [],
      notifications: [],
      syncLogs: [],
      settings: defaultSettings(),
    };
    vaultMap.set(sessionId, vault);
    persistVaultToDisk();
  }
  return vault;
}

export function getAllSessionIds(): string[] {
  loadVaultFromDisk();
  return Array.from(vaultMap.keys());
}

export function toPublicAccount(account: StoredAccount): EmailAccount {
  const {
    encryptedAccessToken: _a,
    encryptedRefreshToken: _r,
    encryptedImapSecret: _i,
    ...publicFields
  } = account;
  return publicFields;
}

export function pruneVault(vault: UserVault) {
  // Keep up to MAX_MESSAGES_PER_ACCOUNT per account, sorted newest first
  const grouped = new Map<string, EmailMessage[]>();
  for (const msg of vault.messages) {
    const arr = grouped.get(msg.accountId) ?? [];
    arr.push(msg);
    grouped.set(msg.accountId, arr);
  }
  const prunedMessages: EmailMessage[] = [];
  for (const msgs of grouped.values()) {
    msgs.sort(
      (a, b) =>
        new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
    );
    prunedMessages.push(...msgs.slice(0, MAX_MESSAGES_PER_ACCOUNT));
  }
  prunedMessages.sort(
    (a, b) =>
      new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
  );
  vault.messages = prunedMessages;
  vault.notifications = vault.notifications
    .sort(
      (a, b) =>
        new Date(b.deliveredAt).getTime() - new Date(a.deliveredAt).getTime(),
    )
    .slice(0, MAX_NOTIFICATIONS);
  vault.syncLogs = vault.syncLogs
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    )
    .slice(0, MAX_SYNC_LOGS);
}
