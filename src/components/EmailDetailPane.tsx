import React, { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Check,
  Copy,
  MailOpen,
  Paperclip,
  ShieldAlert,
} from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import type { EmailMessage } from '../types/email';

interface EmailDetailPaneProps {
  message: EmailMessage | null;
  language: Language;
  isDark: boolean;
  onToggleRead: (message: EmailMessage) => void;
}

export const EmailDetailPane: React.FC<EmailDetailPaneProps> = ({
  message,
  language,
  isDark,
  onToggleRead,
}) => {
  const t = translations[language].inbox;
  const actions = translations[language].actions;
  const [copied, setCopied] = useState(false);

  const sanitizedSrcDoc = useMemo(() => {
    if (!message?.htmlBody) return null;
    const clean = DOMPurify.sanitize(message.htmlBody, {
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
    });
    const bg = isDark ? '#0f172a' : '#ffffff';
    const fg = isDark ? '#e2e8f0' : '#0f172a';
    const link = isDark ? '#38bdf8' : '#0284c7';
    return `<!doctype html><html><head><meta charset="utf-8"/><style>body{margin:0;padding:16px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.65;background:${bg};color:${fg};word-break:break-word;}a{color:${link};}img{max-width:100%;height:auto;}pre{white-space:pre-wrap;}</style></head><body>${clean}</body></html>`;
  }, [message?.htmlBody, isDark]);

  if (!message) {
    return (
      <div className="flex h-full min-h-[380px] flex-col items-center justify-center p-8 text-center">
        <MailOpen className="h-10 w-10 text-slate-300 dark:text-slate-700" />
        <p className="mt-3 max-w-xs text-sm text-slate-500 dark:text-slate-400">
          {t.selectEmailPrompt}
        </p>
      </div>
    );
  }

  const received = new Date(message.receivedAt);

  const handleCopyCode = async () => {
    if (!message.verificationCode) return;
    await navigator.clipboard.writeText(message.verificationCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 p-5 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="text-lg font-semibold leading-snug text-slate-900 dark:text-slate-100">
            {message.subject}
          </h3>
          <button
            type="button"
            onClick={() => onToggleRead(message)}
            className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {message.isRead ? actions.markUnread : actions.markRead}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-semibold text-slate-900 dark:text-slate-200">
            {message.senderName}
          </span>
          <span className="font-mono-tabular">&lt;{message.senderEmail}&gt;</span>
          <span aria-hidden="true">·</span>
          <span>
            {message.provider.toUpperCase()} ({message.accountEmail})
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {received.toLocaleDateString()} {received.toLocaleTimeString()}
          </span>
        </div>

        {message.verificationCode && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 dark:border-sky-900/60 dark:bg-sky-950/40">
            <div className="text-sm text-sky-900 dark:text-sky-200">
              <span>{translations[language].verification.codeLabel}: </span>
              <strong className="font-mono-tabular text-base tracking-wider">
                {message.verificationCode}
              </strong>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-sky-700"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? actions.copied : actions.copyCode}
            </button>
          </div>
        )}

        {message.isSecurityAlert && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {language === 'bn'
                ? 'এটি একটি অ্যাকাউন্ট নিরাপত্তা সংক্রান্ত বিজ্ঞপ্তি। সন্দেহজনক কিছু দেখলে সরাসরি সংশ্লিষ্ট প্রোভাইডার সিকিউরিটি সেটিংস যাচাই করুন।'
                : 'Security alert detected. Verify suspicious activity directly in your provider’s official security settings.'}
            </span>
          </div>
        )}

        {message.attachments.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Paperclip className="h-3.5 w-3.5" />
              <span>
                {t.attachments} ({message.attachments.length})
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-400">
              {message.attachments.map((att, idx) => (
                <span key={`${att.filename}-${idx}`} className="font-mono-tabular">
                  {att.filename} ({Math.max(1, Math.round(att.size / 1024))} KB)
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-auto bg-white dark:bg-slate-900">
        {sanitizedSrcDoc ? (
          <iframe
            title={message.subject}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            srcDoc={sanitizedSrcDoc}
            className="h-full min-h-[420px] w-full border-0"
          />
        ) : (
          <pre className="whitespace-pre-wrap p-5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            {message.textBody || message.preview}
          </pre>
        )}
      </div>
    </div>
  );
};
