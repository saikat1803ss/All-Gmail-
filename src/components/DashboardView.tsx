import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import type {
  AdMobConfig,
  EmailAccount,
  EmailMessage,
  NotificationRecord,
} from '../types/email';
import { AdBannerSlot } from './AdBannerSlot';

interface DashboardViewProps {
  language: Language;
  accounts: EmailAccount[];
  messages: EmailMessage[];
  notifications: NotificationRecord[];
  adConfig: AdMobConfig;
  syncingAll: boolean;
  onAddAccount: () => void;
  onSyncAll: () => void;
  onSyncAccount: (accountId: string) => void;
  onToggleAccountNotif: (account: EmailAccount) => void;
  onRemoveAccount: (account: EmailAccount) => void;
  onOpenAccountInbox: (accountId: string) => void;
  onOpenEmail: (emailId: string, accountId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  language,
  accounts,
  messages,
  notifications,
  adConfig,
  syncingAll,
  onAddAccount,
  onSyncAll,
  onSyncAccount,
  onToggleAccountNotif,
  onRemoveAccount,
  onOpenAccountInbox,
  onOpenEmail,
}) => {
  const t = translations[language].dashboard;
  const actions = translations[language].actions;
  const statusLabels = translations[language].status;
  const [accountQuery, setAccountQuery] = useState('');

  const gmailCount = accounts.filter((a) => a.provider === 'gmail').length;
  const outlookCount = accounts.filter((a) => a.provider === 'outlook').length;
  const imapCount = accounts.filter((a) => a.provider === 'imap').length;
  const totalUnread = accounts.reduce((sum, a) => sum + a.unreadCount, 0);

  const filteredAccounts = useMemo(() => {
    const q = accountQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.email.toLowerCase().includes(q) ||
        a.displayName.toLowerCase().includes(q) ||
        a.provider.toLowerCase().includes(q),
    );
  }, [accounts, accountQuery]);

  const recentMessages = messages.slice(0, 6);
  const recentNotifications = notifications.slice(0, 6);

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
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={syncingAll || accounts.length === 0}
            onClick={onSyncAll}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${syncingAll ? 'animate-spin' : ''}`} />
            {actions.syncAll}
          </button>
          <button
            type="button"
            onClick={onAddAccount}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" />
            {actions.addAccount}
          </button>
        </div>
      </div>

      {/* 5-metric clean KPI grid */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.totalAccounts}
          </div>
          <div className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {accounts.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.gmailCount}
          </div>
          <div className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {gmailCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.outlookCount}
          </div>
          <div className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {outlookCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.otherCount}
          </div>
          <div className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {imapCount}
          </div>
        </div>
        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 sm:col-span-1 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.unreadTotal}
          </div>
          <div className="font-mono-tabular mt-2 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {totalUnread}
          </div>
        </div>
      </div>

      {/* Account Manager Section */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.accountManager}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.capacityNote}
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={accountQuery}
              onChange={(e) => setAccountQuery(e.target.value)}
              placeholder={t.searchAccounts}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        {accounts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <Mail className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.noAccountsTitle}
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
              {t.noAccountsDesc}
            </p>
            <button
              type="button"
              onClick={onAddAccount}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700"
            >
              <Plus className="h-4 w-4" />
              {actions.addAccount}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredAccounts.map((acc) => {
              const initials = acc.displayName
                .split(/\s+/)
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              return (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <button
                    type="button"
                    onClick={() => onOpenAccountInbox(acc.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {acc.avatarUrl ? (
                        <img
                          src={acc.avatarUrl}
                          alt={acc.displayName}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        initials || 'EM'
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {acc.displayName}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="truncate">{acc.email}</span>
                        <span aria-hidden="true">·</span>
                        <span>{acc.provider.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            acc.status === 'connected'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : acc.status === 'error' || acc.status === 'token_expired'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {statusLabels[acc.status]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {acc.unreadCount} unread
                        </span>
                        {acc.lastSyncAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {new Date(acc.lastSyncAt).toLocaleTimeString()}
                            </span>
                          </>
                        )}
                      </div>
                      {acc.lastError && (
                        <p className="mt-1 truncate text-xs text-red-600 dark:text-red-400">
                          {acc.lastError}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSyncAccount(acc.id)}
                      title={actions.syncNow}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {acc.status === 'error' || acc.status === 'token_expired'
                        ? actions.reconnect
                        : actions.syncNow}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleAccountNotif(acc)}
                      aria-label={
                        acc.notificationsEnabled
                          ? 'Disable notifications'
                          : 'Enable notifications'
                      }
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {acc.notificationsEnabled ? (
                        <Bell className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                      ) : (
                        <BellOff className="h-4 w-4 text-slate-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveAccount(acc)}
                      aria-label={actions.remove}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Emails & Recent Notifications */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.recentEmails}
            </h2>
          </div>
          {recentMessages.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
              {translations[language].inbox.noEmailsDesc}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentMessages.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => onOpenEmail(msg.id, msg.accountId)}
                  className="block w-full px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`truncate text-sm ${
                        msg.isRead
                          ? 'font-normal text-slate-700 dark:text-slate-300'
                          : 'font-semibold text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {msg.subject}
                    </span>
                    <span className="font-mono-tabular shrink-0 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(msg.receivedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                    {msg.senderName} · {msg.accountEmail}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.recentNotifications}
            </h2>
          </div>
          {recentNotifications.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
              {translations[language].notifications.emptyHistory}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentNotifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onOpenEmail(n.emailId, n.accountId)}
                  className="block w-full px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {n.subject}
                    </span>
                    <span className="font-mono-tabular shrink-0 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(n.deliveredAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                    {n.senderName} · {n.accountEmail}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Policy-compliant Dashboard Banner Ad */}
      <AdBannerSlot adConfig={adConfig} language={language} placement="dashboard" />
    </div>
  );
};
