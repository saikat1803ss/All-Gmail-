import React, { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import type {
  AppSettings,
  EmailAccount,
  NotificationRecord,
} from '../types/email';

interface NotificationsViewProps {
  language: Language;
  accounts: EmailAccount[];
  notifications: NotificationRecord[];
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateAccount: (
    accountId: string,
    patch: Partial<{
      notificationsEnabled: boolean;
      notificationSound: boolean;
      notificationPreview: boolean;
    }>,
  ) => void;
  onMarkAllRead: () => void;
  onOpenEmail: (emailId: string, accountId: string) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  language,
  accounts,
  notifications,
  settings,
  onUpdateSettings,
  onUpdateAccount,
  onMarkAllRead,
  onOpenEmail,
}) => {
  const t = translations[language].notifications;
  const actions = translations[language].actions;
  const [permissionState, setPermissionState] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  const requestPushPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setPermissionState(result);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {permissionState !== 'granted' && permissionState !== 'unsupported' && (
            <button
              type="button"
              onClick={requestPushPermission}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700"
            >
              <Bell className="h-4 w-4" />
              {actions.enableBrowserPush}
            </button>
          )}
          {notifications.some((n) => !n.isRead) && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <CheckCheck className="h-4 w-4" />
              {actions.markAllRead}
            </button>
          )}
        </div>
      </div>

      {/* Global Notification Controls */}
      <section className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            [
              t.globalToggle,
              settings.globalNotificationsEnabled,
              (val: boolean) =>
                onUpdateSettings({ globalNotificationsEnabled: val }),
            ],
            [
              t.privacyMode,
              settings.privacyMode,
              (val: boolean) => onUpdateSettings({ privacyMode: val }),
            ],
            [
              t.soundToggle,
              settings.soundEnabled,
              (val: boolean) => onUpdateSettings({ soundEnabled: val }),
            ],
            [
              t.vibrationToggle,
              settings.vibrationEnabled,
              (val: boolean) => onUpdateSettings({ vibrationEnabled: val }),
            ],
          ] as const
        ).map(([label, checked, onChange]) => (
          <label
            key={label}
            className="flex cursor-pointer items-center justify-between gap-4 px-5 py-3.5"
          >
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {label}
            </span>
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => onChange(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
          </label>
        ))}
      </section>

      {/* Per-Account Notification Rules */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.perAccountTitle}
          </h2>
        </div>
        {accounts.length === 0 ? (
          <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
            {translations[language].dashboard.noAccountsTitle}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {acc.displayName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {acc.email} · {acc.provider.toUpperCase()}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700 dark:text-slate-300">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={acc.notificationsEnabled}
                      onChange={(e) =>
                        onUpdateAccount(acc.id, {
                          notificationsEnabled: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    {language === 'bn' ? 'নোটিফিকেশন' : 'Alerts'}
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={acc.notificationPreview}
                      onChange={(e) =>
                        onUpdateAccount(acc.id, {
                          notificationPreview: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    {language === 'bn' ? 'প্রিভিউ' : 'Preview'}
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={acc.notificationSound}
                      onChange={(e) =>
                        onUpdateAccount(acc.id, {
                          notificationSound: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    {language === 'bn' ? 'সাউন্ড' : 'Sound'}
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Notification Delivery History */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.historyTitle}
          </h2>
        </div>
        {notifications.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
            {t.emptyHistory}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onOpenEmail(n.emailId, n.accountId)}
                className="block w-full px-5 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`truncate text-sm ${
                      n.isRead
                        ? 'font-normal text-slate-700 dark:text-slate-300'
                        : 'font-semibold text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {settings.privacyMode ? n.accountEmail : n.subject}
                  </span>
                  <span className="font-mono-tabular shrink-0 text-xs text-slate-500 dark:text-slate-400">
                    {new Date(n.deliveredAt).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                  {settings.privacyMode
                    ? t.previewHidden
                    : `${n.senderName} · ${n.accountEmail} · ${n.preview}`}
                </p>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
