import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Download,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Mail,
  Menu,
  Moon,
  Plus,
  Server,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { AddAccountModal } from './components/AddAccountModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DashboardView } from './components/DashboardView';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { InboxView } from './components/InboxView';
import { NotificationsView } from './components/NotificationsView';
import { SecurityView } from './components/SecurityView';
import { SettingsView } from './components/SettingsView';
import { SyncStatusView } from './components/SyncStatusView';
import { VerificationCenterView } from './components/VerificationCenterView';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { translations } from './i18n/translations';
import {
  connectPersonalGmailAccount,
  getAccessToken,
  initGoogleAuth,
  logoutGoogle,
} from './lib/googleAuth';
import { deliverBrowserNotification } from './lib/notifications';
import type {
  AppSettings,
  BootstrapPayload,
  EmailAccount,
  EmailMessage,
  NotificationRecord,
  SyncLogEntry,
} from './types/email';

type MenuKey =
  | 'dashboard'
  | 'all_inbox'
  | 'gmail'
  | 'outlook'
  | 'imap'
  | 'verification'
  | 'notifications'
  | 'security'
  | 'sync_status'
  | 'settings';

const DEFAULT_SETTINGS: AppSettings = {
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

export default function App() {
  const [loading, setLoading] = useState(true);
  const [activeMenu, setActiveMenu] = useState<MenuKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [messages, setMessages] = useState<EmailMessage[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [capabilities, setCapabilities] = useState({
    microsoftConfigured: false,
    gmailEnabled: false,
    imapEnabled: true,
    microsoftRedirectUri: '',
  });

  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [accountToDelete, setAccountToDelete] = useState<EmailAccount | null>(
    null,
  );
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [bypassGoogleGate, setBypassGoogleGate] = useState(false);
  const [googleSignedIn, setGoogleSignedIn] = useState(false);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const lang = settings.language;
  const t = translations[lang];
  const isDark = settings.theme === 'dark';

  // Sync dark class onto <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = lang;
  }, [isDark, lang]);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/bootstrap', { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as BootstrapPayload;
      setAccounts(data.accounts);
      setMessages(data.messages);
      setNotifications(data.notifications);
      setSyncLogs(data.syncLogs);
      setSettings(data.settings);
      setCapabilities(data.capabilities);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      () => {
        setGoogleSignedIn(true);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setGoogleSignedIn(false);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  const handleInitialGoogleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const authResult = await connectPersonalGmailAccount();
      const res = await fetch('/api/accounts/gmail', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${authResult.accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || 'Failed to sync Gmail inbox');
      }
      setGoogleSignedIn(true);
      setNeedsAuth(false);
      await loadBootstrap();
    } catch (err) {
      console.error('Google Sign-in error:', err);
      setAuthNotice(
        err instanceof Error
          ? err.message
          : 'Sign-in was cancelled or blocked. Please allow popups and try again.',
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const openEmailInInbox = useCallback((emailId: string, accountId: string) => {
    setSelectedAccountId(accountId);
    setSelectedEmailId(emailId);
    setActiveMenu('all_inbox');
  }, []);

  // Real-time Server-Sent Events for instant incoming email alerts & sync updates
  useEffect(() => {
    const source = new EventSource('/api/events', { withCredentials: true });

    source.addEventListener('new_notifications', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as {
          notifications?: NotificationRecord[];
        };
        const incoming = parsed.notifications ?? [];
        if (incoming.length > 0) {
          for (const notif of incoming) {
            deliverBrowserNotification(notif, settings, openEmailInInbox);
          }
          loadBootstrap();
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });

    source.addEventListener('sync_update', () => {
      loadBootstrap();
    });

    return () => {
      source.close();
    };
  }, [loadBootstrap, openEmailInInbox, settings]);

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const optimistic = { ...settings, ...patch };
    setSettings(optimistic);
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { settings: AppSettings };
      setSettings(data.settings);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      const res = await fetch('/api/accounts/sync-all', {
        method: 'POST',
        credentials: 'include',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          accounts: EmailAccount[];
          messages: EmailMessage[];
          notifications: NotificationRecord[];
          syncLogs: SyncLogEntry[];
        };
        setAccounts(data.accounts);
        setMessages(data.messages);
        setNotifications(data.notifications);
        setSyncLogs(data.syncLogs);
      }
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSyncAccount = async (accountId: string) => {
    const target = accounts.find((a) => a.id === accountId);
    if (target?.provider === 'gmail') {
      let token = await getAccessToken(target.email);
      if (
        !token ||
        target.status === 'token_expired' ||
        target.status === 'error'
      ) {
        try {
          const refreshed = await connectPersonalGmailAccount(target.email);
          token = refreshed.accessToken;
        } catch {
          return;
        }
      }

      const res = await fetch(
        `/api/accounts/${encodeURIComponent(accountId)}/sync`,
        {
          method: 'POST',
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          messages: EmailMessage[];
          notifications: NotificationRecord[];
          syncLogs: SyncLogEntry[];
        };
        setMessages(data.messages);
        setNotifications(data.notifications);
        setSyncLogs(data.syncLogs);
        loadBootstrap();
      }
      return;
    }

    const res = await fetch(`/api/accounts/${encodeURIComponent(accountId)}/sync`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) {
      const data = (await res.json()) as {
        messages: EmailMessage[];
        notifications: NotificationRecord[];
        syncLogs: SyncLogEntry[];
      };
      setMessages(data.messages);
      setNotifications(data.notifications);
      setSyncLogs(data.syncLogs);
      loadBootstrap();
    }
  };

  const handleUpdateAccount = async (
    accountId: string,
    patch: Partial<{
      notificationsEnabled: boolean;
      notificationSound: boolean;
      notificationPreview: boolean;
    }>,
  ) => {
    const res = await fetch(`/api/accounts/${encodeURIComponent(accountId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { account: EmailAccount };
      setAccounts((prev) =>
        prev.map((a) => (a.id === accountId ? data.account : a)),
      );
    }
  };

  const confirmRemoveAccount = async () => {
    if (!accountToDelete) return;
    const targetId = accountToDelete.id;
    setAccountToDelete(null);
    const res = await fetch(`/api/accounts/${encodeURIComponent(targetId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setAccounts((prev) => prev.filter((a) => a.id !== targetId));
      setMessages((prev) => prev.filter((m) => m.accountId !== targetId));
      setNotifications((prev) => prev.filter((n) => n.accountId !== targetId));
      if (selectedAccountId === targetId) setSelectedAccountId('all');
    }
  };

  const handleToggleRead = async (msg: EmailMessage) => {
    const nextRead = !msg.isRead;
    const res = await fetch(`/api/messages/${encodeURIComponent(msg.id)}/read`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isRead: nextRead }),
    });
    if (res.ok) {
      loadBootstrap();
    }
  };

  const handleSelectEmail = (emailId: string) => {
    setSelectedEmailId(emailId);
    const msg = messages.find((m) => m.id === emailId);
    if (msg && !msg.isRead) {
      handleToggleRead(msg);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    const res = await fetch('/api/notifications/mark-read', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        notifications: NotificationRecord[];
      };
      setNotifications(data.notifications);
    }
  };

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const totalUnreadEmails = accounts.reduce((s, a) => s + a.unreadCount, 0);

  const navItems: Array<{
    key: MenuKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { key: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    {
      key: 'all_inbox',
      label: t.nav.all_inbox,
      icon: Inbox,
      count: totalUnreadEmails || undefined,
    },
    { key: 'gmail', label: t.nav.gmail, icon: Mail },
    { key: 'outlook', label: t.nav.outlook, icon: Mail },
    { key: 'imap', label: t.nav.imap, icon: Server },
    { key: 'verification', label: t.nav.verification, icon: KeyRound },
    {
      key: 'notifications',
      label: t.nav.notifications,
      icon: Bell,
      count: unreadNotifCount || undefined,
    },
    { key: 'security', label: t.nav.security, icon: ShieldCheck },
    { key: 'sync_status', label: t.nav.sync_status, icon: Activity },
    { key: 'settings', label: t.nav.settings, icon: SettingsIcon },
  ];

  const handleNavClick = (key: MenuKey) => {
    setActiveMenu(key);
    if (key === 'all_inbox' || key === 'gmail' || key === 'outlook' || key === 'imap') {
      setSelectedAccountId('all');
    }
    setMobileMenuOpen(false);
  };

  if (loading || isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <div className="w-full max-w-md space-y-4">
          <div className="h-7 w-48 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-44 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>
    );
  }

  if (needsAuth && accounts.length === 0 && !bypassGoogleGate) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.appName}
            </h1>
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  language: lang === 'bn' ? 'en' : 'bn',
                })
              }
              className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {lang === 'bn' ? 'English' : 'বাংলা'}
            </button>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {lang === 'bn'
              ? 'আপনার ব্যক্তিগত Gmail, Outlook, Hotmail এবং Secure IMAP অ্যাকাউন্ট এক জায়গায় নিরাপদে পরিচালনা করতে Google দিয়ে সাইন ইন করুন। অনুমতির মাধ্যমে অ্যাপটি আপনার Gmail ইনবক্স, ভেরিফিকেশন কোড এবং নিরাপত্তা বিজ্ঞপ্তি দেখাবে।'
              : 'Sign in with Google to connect your personal Gmail inbox with All Email Manager. With your permission, the app reads incoming emails, verification codes, and security alerts in one unified workspace.'}
          </p>

          {authNotice && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              {authNotice}
            </div>
          )}

          <div className="mt-6 flex flex-col items-start gap-4">
            <GoogleSignInButton
              label={
                isLoggingIn
                  ? t.addModal.connecting
                  : 'Sign in with Google'
              }
              disabled={isLoggingIn}
              onClick={handleInitialGoogleSignIn}
            />

            <button
              type="button"
              onClick={() => setBypassGoogleGate(true)}
              className="text-xs font-medium text-sky-600 underline-offset-4 hover:underline dark:text-sky-400"
            >
              {lang === 'bn'
                ? 'অথবা Outlook / Hotmail বা Secure IMAP অ্যাকাউন্ট যুক্ত করুন'
                : 'Or connect Outlook / Hotmail or Secure IMAP instead'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (260px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
          <span className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.appName}
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 lg:hidden dark:text-slate-400"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleNavClick(item.key)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="font-mono-tabular ml-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer Controls: Language, Theme, PWA Install */}
        <div className="space-y-2 border-t border-slate-200 p-4 dark:border-slate-800">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700"
            >
              <Download className="h-3.5 w-3.5" />
              {t.actions.installApp}
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Install on iOS
            </button>
          )}
          {!isInstalled && !isInstallable && !isIOS && (
            <button
              type="button"
              onClick={() => setShowInstallGuide(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700"
            >
              <Download className="h-3.5 w-3.5" />
              {t.actions.installApp}
            </button>
          )}

          {googleSignedIn && (
            <button
              type="button"
              onClick={async () => {
                await logoutGoogle();
                setGoogleSignedIn(false);
              }}
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {lang === 'bn' ? 'Google সেশন লগআউট' : 'Sign out Google'}
            </button>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  language: lang === 'bn' ? 'en' : 'bn',
                })
              }
              className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {lang === 'bn' ? 'English' : 'বাংলা'}
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({ theme: isDark ? 'light' : 'dark' })
              }
              aria-label="Toggle theme"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean 3-zone Top Bar */}
        <header className="flex h-16 items-center justify-between gap-8 border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-sm font-semibold text-slate-800 whitespace-nowrap shrink-0 dark:text-slate-200">
              {navItems.find((i) => i.key === activeMenu)?.label}
            </span>
          </div>

          <div className="hidden text-xs text-slate-500 whitespace-nowrap md:block dark:text-slate-400">
            <span className="font-mono-tabular">{accounts.length}</span>{' '}
            {lang === 'bn' ? 'অ্যাকাউন্ট' : 'accounts'} ·{' '}
            <span className="font-mono-tabular">{totalUnreadEmails}</span>{' '}
            {lang === 'bn' ? 'অপঠিত' : 'unread'}
          </div>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" />
            {t.actions.addAccount}
          </button>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-24 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800"
                  />
                ))}
              </div>
              <div className="h-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
            </div>
          ) : (
            <>
              {activeMenu === 'dashboard' && (
                <DashboardView
                  language={lang}
                  accounts={accounts}
                  messages={messages}
                  notifications={notifications}
                  adConfig={settings.adConfig}
                  syncingAll={syncingAll}
                  onAddAccount={() => setAddModalOpen(true)}
                  onSyncAll={handleSyncAll}
                  onSyncAccount={handleSyncAccount}
                  onToggleAccountNotif={(acc) =>
                    handleUpdateAccount(acc.id, {
                      notificationsEnabled: !acc.notificationsEnabled,
                    })
                  }
                  onRemoveAccount={(acc) => setAccountToDelete(acc)}
                  onOpenAccountInbox={(accountId) => {
                    setSelectedAccountId(accountId);
                    setActiveMenu('all_inbox');
                  }}
                  onOpenEmail={openEmailInInbox}
                />
              )}

              {(activeMenu === 'all_inbox' ||
                activeMenu === 'gmail' ||
                activeMenu === 'outlook' ||
                activeMenu === 'imap') && (
                <InboxView
                  title={
                    activeMenu === 'all_inbox'
                      ? t.inbox.allTitle
                      : activeMenu === 'gmail'
                        ? t.nav.gmail
                        : activeMenu === 'outlook'
                          ? t.nav.outlook
                          : t.nav.imap
                  }
                  language={lang}
                  isDark={isDark}
                  accounts={accounts}
                  messages={messages}
                  providerFilter={
                    activeMenu === 'all_inbox' ? undefined : activeMenu
                  }
                  selectedAccountId={selectedAccountId}
                  selectedEmailId={selectedEmailId}
                  onSelectAccount={setSelectedAccountId}
                  onSelectEmail={handleSelectEmail}
                  onToggleRead={handleToggleRead}
                  onAddAccount={() => setAddModalOpen(true)}
                />
              )}

              {activeMenu === 'verification' && (
                <VerificationCenterView
                  language={lang}
                  messages={messages}
                  onOpenOriginalEmail={openEmailInInbox}
                />
              )}

              {activeMenu === 'notifications' && (
                <NotificationsView
                  language={lang}
                  accounts={accounts}
                  notifications={notifications}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onUpdateAccount={handleUpdateAccount}
                  onMarkAllRead={handleMarkAllNotificationsRead}
                  onOpenEmail={openEmailInInbox}
                />
              )}

              {activeMenu === 'security' && (
                <SecurityView
                  language={lang}
                  accounts={accounts}
                  messages={messages}
                  onOpenEmail={openEmailInInbox}
                  onSyncAccount={handleSyncAccount}
                  onRemoveAccount={(acc) => setAccountToDelete(acc)}
                />
              )}

              {activeMenu === 'sync_status' && (
                <SyncStatusView
                  language={lang}
                  accounts={accounts}
                  syncLogs={syncLogs}
                  syncingAll={syncingAll}
                  onSyncAll={handleSyncAll}
                  onSyncAccount={handleSyncAccount}
                />
              )}

              {activeMenu === 'settings' && (
                <SettingsView
                  language={lang}
                  settings={settings}
                  microsoftRedirectUri={capabilities.microsoftRedirectUri}
                  onUpdateSettings={handleUpdateSettings}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Offline Connectivity Indicator */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 rounded-lg border border-amber-300 bg-amber-500 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          {lang === 'bn'
            ? 'অফলাইন মোড — সংরক্ষিত ডেটা প্রদর্শিত হচ্ছে'
            : 'Offline Mode — Showing cached data'}
        </div>
      )}

      {/* Add Account Modal */}
      <AddAccountModal
        open={addModalOpen}
        language={lang}
        microsoftConfigured={capabilities.microsoftConfigured}
        microsoftRedirectUri={capabilities.microsoftRedirectUri}
        onClose={() => setAddModalOpen(false)}
        onConnected={loadBootstrap}
      />

      {/* Explicit Confirmation Dialog for Removing Account */}
      <ConfirmDialog
        open={Boolean(accountToDelete)}
        title={
          lang === 'bn'
            ? `${accountToDelete?.email} মুছে ফেলবেন?`
            : `Remove ${accountToDelete?.email}?`
        }
        description={
          lang === 'bn'
            ? 'এই অ্যাকাউন্টটি মুছে ফেললে এর সব সংরক্ষিত এনক্রিপ্টেড টোকেন এবং সিঙ্ক করা ইমেইল ক্যাশ স্থায়ীভাবে মুছে যাবে।'
            : 'Removing this account will permanently delete its encrypted tokens and cached synced messages from this workspace.'
        }
        confirmLabel={t.actions.remove}
        cancelLabel={t.actions.cancel}
        destructive
        onConfirm={confirmRemoveAccount}
        onCancel={() => setAccountToDelete(null)}
      />

      {/* iOS PWA Install Guide Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Install All Email Manager on iOS
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              1. Tap the <strong>Share</strong> icon in Safari.
              <br />
              2. Scroll and tap <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-lg bg-slate-100 py-2 text-sm font-medium text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
            >
              {t.actions.close}
            </button>
          </div>
        </div>
      )}

      {/* Android / Desktop Direct Install Guide Modal */}
      {showInstallGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'bn'
                ? 'ফোনে সরাসরি অ্যাপ ইনস্টল করুন'
                : 'Install All Email Manager'}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {lang === 'bn'
                ? '১. নিচের বাটনে ট্যাপ করে অ্যাপটি আপনার ফোনের Chrome ব্রাউজারে সরাসরি খুলুন।\n২. Chrome-এ খোলার পর ডান উপরের ⋮ মেনু থেকে "Install app" বা "অ্যাপ ইনস্টল করুন" চাপলেই ফোনে ইনস্টল হয়ে যাবে।'
                : '1. Tap below to open the app directly in Chrome.\n2. Tap "Install app" from the Chrome menu (⋮) or the sidebar button to install it on your device.'}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <a
                href={window.location.origin}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-sky-700"
              >
                {lang === 'bn'
                  ? 'Chrome-এ সরাসরি খুলুন'
                  : 'Open Directly in Browser'}
              </a>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="w-full rounded-lg bg-slate-100 py-2 text-sm font-medium text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
              >
                {t.actions.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
