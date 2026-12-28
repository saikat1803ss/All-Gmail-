import React, { useMemo, useState } from 'react';
import { Inbox, Paperclip, Plus, Search } from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import type {
  EmailAccount,
  EmailMessage,
  EmailProvider,
} from '../types/email';
import { EmailDetailPane } from './EmailDetailPane';

interface InboxViewProps {
  title: string;
  language: Language;
  isDark: boolean;
  accounts: EmailAccount[];
  messages: EmailMessage[];
  providerFilter?: EmailProvider;
  selectedAccountId: string;
  selectedEmailId: string | null;
  onSelectAccount: (accountId: string) => void;
  onSelectEmail: (emailId: string) => void;
  onToggleRead: (message: EmailMessage) => void;
  onAddAccount: () => void;
}

export const InboxView: React.FC<InboxViewProps> = ({
  title,
  language,
  isDark,
  accounts,
  messages,
  providerFilter,
  selectedAccountId,
  selectedEmailId,
  onSelectAccount,
  onSelectEmail,
  onToggleRead,
  onAddAccount,
}) => {
  const t = translations[language].inbox;
  const actions = translations[language].actions;
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<
    'all' | 'unread' | 'attachments' | 'verification'
  >('all');

  const scopedAccounts = useMemo(
    () =>
      providerFilter
        ? accounts.filter((a) => a.provider === providerFilter)
        : accounts,
    [accounts, providerFilter],
  );

  const filteredMessages = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages.filter((m) => {
      if (providerFilter && m.provider !== providerFilter) return false;
      if (selectedAccountId !== 'all' && m.accountId !== selectedAccountId) {
        return false;
      }
      if (filterMode === 'unread' && m.isRead) return false;
      if (filterMode === 'attachments' && !m.hasAttachments) return false;
      if (filterMode === 'verification' && !m.verificationCode) return false;
      if (q) {
        const hay = `${m.senderName} ${m.senderEmail} ${m.subject} ${m.preview} ${m.accountEmail}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [messages, providerFilter, selectedAccountId, filterMode, query]);

  const activeMessage = useMemo(
    () =>
      filteredMessages.find((m) => m.id === selectedEmailId) ??
      messages.find((m) => m.id === selectedEmailId) ??
      null,
    [filteredMessages, messages, selectedEmailId],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {scopedAccounts.length} {language === 'bn' ? 'টি অ্যাকাউন্ট' : 'accounts'} ·{' '}
            <span className="font-mono-tabular">{filteredMessages.length}</span>{' '}
            {language === 'bn' ? 'টি মেইল' : 'messages'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedAccountId}
            onChange={(e) => onSelectAccount(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">{t.allAccountsOption}</option>
            {scopedAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.email} ({acc.unreadCount})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onAddAccount}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {actions.addAccount}
          </button>
        </div>
      </div>

      {providerFilter === 'gmail' && scopedAccounts.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <div className="max-w-xl">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {translations[language].addModal.gmailTitle}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {translations[language].addModal.gmailDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={onAddAccount}
            className="whitespace-nowrap rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700"
          >
            {actions.addAccount}
          </button>
        </div>
      )}

      {/* Search + Segmented Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {(
            [
              ['all', t.allFilter],
              ['unread', t.unreadFilter],
              ['attachments', t.attachmentsFilter],
              ['verification', t.verificationFilter],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMode(key)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                filterMode === key
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail Split Inbox */}
      <div className="grid min-h-[540px] grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="max-h-[620px] overflow-y-auto border-b border-slate-200 lg:col-span-5 lg:border-b-0 lg:border-r dark:border-slate-800">
          {filteredMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <Inbox className="h-9 w-9 text-slate-300 dark:text-slate-700" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.noEmailsTitle}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t.noEmailsDesc}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredMessages.map((msg) => {
                const active = activeMessage?.id === msg.id;
                const d = new Date(msg.receivedAt);
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => onSelectEmail(msg.id)}
                    className={`block w-full px-4 py-3.5 text-left transition-colors ${
                      active
                        ? 'bg-sky-50/70 dark:bg-sky-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-sm ${
                          msg.isRead
                            ? 'font-normal text-slate-700 dark:text-slate-300'
                            : 'font-semibold text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {msg.senderName}
                      </span>
                      <span className="font-mono-tabular shrink-0 text-xs text-slate-500 dark:text-slate-400">
                        {d.toLocaleDateString()} ·{' '}
                        {d.toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div
                      className={`mt-1 truncate text-sm ${
                        msg.isRead
                          ? 'text-slate-600 dark:text-slate-400'
                          : 'font-medium text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {msg.subject}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                      {msg.preview}
                    </p>
                    <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate">{msg.accountEmail}</span>
                      {msg.hasAttachments && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Paperclip className="h-3 w-3" />
                            {msg.attachments.length}
                          </span>
                        </>
                      )}
                      {msg.verificationCode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular font-medium text-sky-600 dark:text-sky-400">
                            OTP: {msg.verificationCode}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          <EmailDetailPane
            message={activeMessage}
            language={language}
            isDark={isDark}
            onToggleRead={onToggleRead}
          />
        </div>
      </div>
    </div>
  );
};
