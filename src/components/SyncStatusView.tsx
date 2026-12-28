import React from 'react';
import { RefreshCw, Smartphone } from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import type { EmailAccount, SyncLogEntry } from '../types/email';

interface SyncStatusViewProps {
  language: Language;
  accounts: EmailAccount[];
  syncLogs: SyncLogEntry[];
  syncingAll: boolean;
  onSyncAll: () => void;
  onSyncAccount: (accountId: string) => void;
}

export const SyncStatusView: React.FC<SyncStatusViewProps> = ({
  language,
  accounts,
  syncLogs,
  syncingAll,
  onSyncAll,
  onSyncAccount,
}) => {
  const t = translations[language].sync;
  const actions = translations[language].actions;
  const statusLabels = translations[language].status;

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

        <button
          type="button"
          disabled={syncingAll || accounts.length === 0}
          onClick={onSyncAll}
          className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${syncingAll ? 'animate-spin' : ''}`} />
          {actions.syncAll}
        </button>
      </div>

      {/* Per-account sync health table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Account</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Unread</th>
                <th className="px-4 py-3 text-right">Synced</th>
                <th className="px-4 py-3">Last Sync</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {accounts.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {translations[language].dashboard.noAccountsTitle}
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => (
                  <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {acc.email}
                      </div>
                      {acc.lastError && (
                        <div className="mt-0.5 max-w-md truncate text-xs text-red-600 dark:text-red-400">
                          {acc.lastError}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {acc.provider.toUpperCase()}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">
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
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-slate-900 dark:text-slate-100">
                      {acc.unreadCount}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {acc.totalSynced}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {acc.lastSyncAt
                        ? new Date(acc.lastSyncAt).toLocaleString()
                        : '—'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSyncAccount(acc.id)}
                        className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {actions.syncNow}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Android Battery Optimization Guidance */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.batteryTitle}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t.batteryBody}
            </p>
          </div>
        </div>
      </section>

      {/* Recent Sync Execution Logs */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.logsTitle}
          </h2>
        </div>
        {syncLogs.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
            {t.noLogs}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {syncLogs.slice(0, 25).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {log.accountEmail}
                  </span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    · {log.provider.toUpperCase()} ·{' '}
                    <span
                      className={
                        log.status === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }
                    >
                      {log.status}
                    </span>
                    {log.error ? ` · ${log.error}` : ''}
                  </span>
                </div>
                <div className="font-mono-tabular text-slate-500 dark:text-slate-400">
                  +{log.newMessages} new · {log.durationMs}ms ·{' '}
                  {new Date(log.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
