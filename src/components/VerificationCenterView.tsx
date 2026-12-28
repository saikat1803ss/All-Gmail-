import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, KeyRound } from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import type { EmailMessage } from '../types/email';

interface VerificationCenterViewProps {
  language: Language;
  messages: EmailMessage[];
  onOpenOriginalEmail: (emailId: string, accountId: string) => void;
}

export const VerificationCenterView: React.FC<VerificationCenterViewProps> = ({
  language,
  messages,
  onOpenOriginalEmail,
}) => {
  const t = translations[language].verification;
  const actions = translations[language].actions;
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const otpMessages = useMemo(
    () => messages.filter((m) => Boolean(m.verificationCode)),
    [messages],
  );

  const handleCopy = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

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

      {otpMessages.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <KeyRound className="h-10 w-10 text-slate-300 dark:text-slate-700" />
          <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.emptyTitle}
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {t.emptyDesc}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {otpMessages.map((msg) => {
            const received = new Date(msg.receivedAt);
            const isCopied = copiedId === msg.id;
            return (
              <div
                key={msg.id}
                className="flex flex-wrap items-center justify-between gap-4 p-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {msg.subject}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{msg.senderName}</span>
                    <span>&lt;{msg.senderEmail}&gt;</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.accountLabel}: {msg.accountEmail}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {received.toLocaleDateString()}{' '}
                      {received.toLocaleTimeString()}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-slate-700 dark:bg-slate-950">
                    <span className="font-mono-tabular text-lg font-bold tracking-widest text-slate-900 dark:text-slate-100">
                      {msg.verificationCode}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(msg.id, msg.verificationCode || '')
                    }
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700"
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {isCopied ? actions.copied : actions.copyCode}
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenOriginalEmail(msg.id, msg.accountId)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {actions.openOriginal}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
