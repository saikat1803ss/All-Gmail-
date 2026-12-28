import React from 'react';
import {
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import type { EmailAccount, EmailMessage } from '../types/email';

interface SecurityViewProps {
  language: Language;
  accounts: EmailAccount[];
  messages: EmailMessage[];
  onOpenEmail: (emailId: string, accountId: string) => void;
  onSyncAccount: (accountId: string) => void;
  onRemoveAccount: (account: EmailAccount) => void;
}

export const SecurityView: React.FC<SecurityViewProps> = ({
  language,
  accounts,
  messages,
  onOpenEmail,
  onSyncAccount,
  onRemoveAccount,
}) => {
  const t = translations[language].security;
  const actions = translations[language].actions;

  const securityAlerts = messages.filter((m) => m.isSecurityAlert);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.subtitle}
        </p>
      </div>

      {/* Official Google Sign-in Approval & Number Matching Guidance */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.googleNoticeTitle}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t.googleNoticeBody}
            </p>
            <div className="mt-4">
              <a
                href="https://myaccount.google.com/notifications"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t.openGoogleSecurity}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Detected Security Alert Emails */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.alertsFeedTitle}
          </h2>
        </div>
        {securityAlerts.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
            {t.noAlerts}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {securityAlerts.map((msg) => (
              <div
                key={msg.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {msg.subject}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {msg.senderEmail} · {msg.accountEmail} ·{' '}
                      <span className="font-mono-tabular">
                        {new Date(msg.receivedAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenEmail(msg.id, msg.accountId)}
                  className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {actions.openOriginal}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Token Vault & OAuth Access Revocation */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.tokenVaultTitle}
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <Lock className="h-3.5 w-3.5" />
            {t.encryptionBadge}
          </span>
        </div>
        {accounts.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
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
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                    <KeyRound className="h-4 w-4 text-slate-400" />
                    <span>{acc.email}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {acc.provider.toUpperCase()} · Scopes:{' '}
                    {(acc.scopes ?? []).join(', ') || 'Least Privilege'}
                    {acc.tokenExpiresAt && (
                      <>
                        {' · '}
                        <span className="font-mono-tabular">
                          Expires {new Date(acc.tokenExpiresAt).toLocaleString()}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSyncAccount(acc.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {actions.reconnect}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveAccount(acc)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {actions.remove}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
