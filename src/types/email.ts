export type EmailProvider = 'gmail' | 'outlook' | 'imap';

export type AccountStatus =
  | 'connected'
  | 'syncing'
  | 'error'
  | 'token_expired'
  | 'disconnected';

export type SecurityAlertCategory =
  | 'google_signin_alert'
  | 'microsoft_security'
  | 'new_device'
  | 'password_change'
  | 'general_security';

export interface ImapPublicConfig {
  host: string;
  port: number;
  secure: boolean;
  authType: 'app_token' | 'xoauth2';
}

export interface EmailAccount {
  id: string;
  provider: EmailProvider;
  email: string;
  displayName: string;
  avatarUrl?: string;
  status: AccountStatus;
  unreadCount: number;
  totalSynced: number;
  lastSyncAt: string | null;
  lastError: string | null;
  notificationsEnabled: boolean;
  notificationSound: boolean;
  notificationPreview: boolean;
  imapConfig?: ImapPublicConfig;
  tokenExpiresAt?: string | null;
  scopes?: string[];
  createdAt: string;
}

export interface EmailAttachment {
  filename: string;
  contentType: string;
  size: number;
}

export interface EmailMessage {
  id: string;
  accountId: string;
  accountEmail: string;
  accountDisplayName: string;
  provider: EmailProvider;
  remoteId: string;
  threadId?: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  preview: string;
  textBody: string;
  htmlBody?: string;
  receivedAt: string;
  isRead: boolean;
  hasAttachments: boolean;
  attachments: EmailAttachment[];
  verificationCode: string | null;
  isSecurityAlert: boolean;
  securityCategory: SecurityAlertCategory | null;
}

export interface NotificationRecord {
  id: string;
  accountId: string;
  accountEmail: string;
  provider: EmailProvider;
  emailId: string;
  senderName: string;
  subject: string;
  preview: string;
  receivedAt: string;
  deliveredAt: string;
  isRead: boolean;
  isVerification: boolean;
  isSecurityAlert: boolean;
}

export interface SyncLogEntry {
  id: string;
  accountId: string;
  accountEmail: string;
  provider: EmailProvider;
  status: 'success' | 'error';
  newMessages: number;
  durationMs: number;
  error?: string;
  timestamp: string;
}

export interface AdMobConfig {
  enabled: boolean;
  testMode: boolean;
  appId: string;
  bannerUnitId: string;
  rewardedUnitId: string;
  consentGranted: boolean;
}

export interface AppSettings {
  language: 'bn' | 'en';
  theme: 'light' | 'dark';
  globalNotificationsEnabled: boolean;
  privacyMode: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  syncIntervalSeconds: number;
  adConfig: AdMobConfig;
}

export interface BootstrapPayload {
  accounts: EmailAccount[];
  messages: EmailMessage[];
  notifications: NotificationRecord[];
  syncLogs: SyncLogEntry[];
  settings: AppSettings;
  capabilities: {
    microsoftConfigured: boolean;
    gmailEnabled: boolean;
    imapEnabled: boolean;
    microsoftRedirectUri: string;
  };
}
