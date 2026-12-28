import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  Mail,
  Server,
  ShieldCheck,
  X,
} from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import { connectPersonalGmailAccount } from '../lib/googleAuth';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AddAccountModalProps {
  open: boolean;
  language: Language;
  microsoftConfigured: boolean;
  microsoftRedirectUri: string;
  onClose: () => void;
  onConnected: () => void;
}

const IMAP_PRESETS = [
  { label: 'Gmail (IMAP)', host: 'imap.gmail.com', port: 993 },
  { label: 'Yahoo Mail', host: 'imap.mail.yahoo.com', port: 993 },
  { label: 'Zoho Mail', host: 'imap.zoho.com', port: 993 },
  { label: 'Fastmail', host: 'imap.fastmail.com', port: 993 },
  { label: 'iCloud Mail', host: 'imap.mail.me.com', port: 993 },
  { label: 'Custom IMAP', host: '', port: 993 },
];

export const AddAccountModal: React.FC<AddAccountModalProps> = ({
  open,
  language,
  microsoftConfigured,
  microsoftRedirectUri,
  onClose,
  onConnected,
}) => {
  const t = translations[language].addModal;
  const actions = translations[language].actions;

  const [tab, setTab] = useState<'gmail' | 'outlook' | 'imap'>('gmail');

  // Gmail OAuth state
  const [gmailConnecting, setGmailConnecting] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [gmailSuccess, setGmailSuccess] = useState<string | null>(null);

  // Outlook OAuth state
  const [msConnecting, setMsConnecting] = useState(false);
  const [msError, setMsError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Secure IMAP state
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [host, setHost] = useState('imap.gmail.com');
  const [port, setPort] = useState(993);
  const [secure, setSecure] = useState(true);
  const [authType, setAuthType] = useState<'app_token' | 'xoauth2'>('app_token');
  const [secret, setSecret] = useState('');
  const [imapSubmitting, setImapSubmitting] = useState(false);
  const [imapError, setImapError] = useState<string | null>(null);
  const [imapSuccess, setImapSuccess] = useState<string | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setMsConnecting(false);
        setMsError(null);
        onConnected();
        onClose();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setMsConnecting(false);
        setMsError(event.data.error || 'Microsoft OAuth failed');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onConnected, onClose]);

  if (!open) return null;

  const handleGmailConnect = async () => {
    setGmailError(null);
    setGmailSuccess(null);
    setGmailConnecting(true);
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
      const data = (await res.json()) as {
        account?: { email: string };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to sync Gmail account.');
      }

      setGmailSuccess(
        language === 'bn'
          ? `${data.account?.email || authResult.email} সফলভাবে যুক্ত হয়েছে।`
          : `${data.account?.email || authResult.email} connected successfully.`,
      );
      onConnected();
      setTimeout(() => {
        setGmailSuccess(null);
        onClose();
      }, 700);
    } catch (err) {
      console.error('Gmail connect error:', err);
      setGmailError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked. Please allow popups and try again.',
      );
    } finally {
      setGmailConnecting(false);
    }
  };

  const handleMicrosoftConnect = async () => {
    setMsError(null);
    setMsConnecting(true);
    try {
      const res = await fetch('/api/auth/microsoft/url', {
        credentials: 'include',
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Failed to start Microsoft OAuth');
      }

      const popup = window.open(
        data.url,
        'microsoft_oauth_popup',
        'width=600,height=720',
      );
      if (!popup) {
        setMsConnecting(false);
        setMsError(
          language === 'bn'
            ? 'পপআপ ব্লক করা হয়েছে। অনুগ্রহ করে ব্রাউজার পপআপ অনুমতি দিন।'
            : 'Popups were blocked. Please allow popups for this site.',
        );
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setMsConnecting(false);
        onConnected();
      }, 600);
    } catch (err) {
      setMsConnecting(false);
      setMsError(err instanceof Error ? err.message : 'OAuth error');
    }
  };

  const handleImapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImapError(null);
    setImapSuccess(null);
    setImapSubmitting(true);
    try {
      const res = await fetch('/api/accounts/imap', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          displayName,
          host,
          port,
          secure,
          authType,
          tokenOrAppPassword: secret,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        account?: { email: string };
      };
      if (!res.ok) {
        throw new Error(data.error || 'IMAP authentication failed');
      }
      setImapSuccess(
        language === 'bn'
          ? `${data.account?.email || email} সফলভাবে যুক্ত হয়েছে।`
          : `${data.account?.email || email} connected successfully.`,
      );
      setSecret('');
      setEmail('');
      setDisplayName('');
      onConnected();
      setTimeout(() => {
        setImapSuccess(null);
        onClose();
      }, 800);
    } catch (err) {
      setImapError(err instanceof Error ? err.message : 'IMAP error');
    } finally {
      setImapSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={actions.close}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-200 px-6 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab('gmail')}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                tab === 'gmail'
                  ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-400'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Personal Gmail
            </button>
            <button
              type="button"
              onClick={() => setTab('outlook')}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                tab === 'outlook'
                  ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-400'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Outlook / Hotmail
            </button>
            <button
              type="button"
              onClick={() => setTab('imap')}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                tab === 'imap'
                  ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-400'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Secure IMAP
            </button>
          </div>
        </div>

        <div className="p-6">
          {tab === 'gmail' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.gmailTitle}
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    {t.gmailDesc}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                {t.gmailMultiHint}
              </div>

              {gmailError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                >
                  {gmailError}
                </div>
              )}

              {gmailSuccess && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{gmailSuccess}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Google Sign-in · gmail.readonly · In-Memory Token</span>
                </div>
                <GoogleSignInButton
                  label={gmailConnecting ? t.connecting : t.gmailConnectBtn}
                  disabled={gmailConnecting}
                  onClick={handleGmailConnect}
                />
              </div>
            </div>
          )}

          {tab === 'outlook' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.outlookTitle}
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    {t.outlookDesc}
                  </p>
                </div>
              </div>

              {!microsoftConfigured && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-medium">{t.outlookMissingEnv}</p>
                  <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
                    Callback URL:{' '}
                    <code className="font-mono-tabular break-all rounded bg-amber-100 px-1.5 py-0.5 dark:bg-amber-900/60">
                      {microsoftRedirectUri ||
                        `${window.location.origin}/auth/microsoft/callback`}
                    </code>
                  </p>
                </div>
              )}

              {msError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                >
                  {msError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>OAuth 2.0 PKCE · User.Read · Mail.Read</span>
                </div>
                <button
                  type="button"
                  disabled={msConnecting}
                  onClick={handleMicrosoftConnect}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-60"
                >
                  <ExternalLink className="h-4 w-4" />
                  {msConnecting ? t.connecting : t.outlookConnect}
                </button>
              </div>
            </div>
          )}

          {tab === 'imap' && (
            <form onSubmit={handleImapSubmit} className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {IMAP_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      if (preset.host) setHost(preset.host);
                      setPort(preset.port);
                      setSecure(true);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      host === preset.host && preset.host !== ''
                        ? 'border-sky-600 bg-sky-50 text-sky-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.emailLabel}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@domain.com"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.displayNameLabel}
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Personal Mail"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.hostLabel}
                  </label>
                  <div className="relative mt-1">
                    <Server className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={host}
                      onChange={(e) => setHost(e.target.value)}
                      placeholder="imap.example.com"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.portLabel}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={65535}
                    value={port}
                    onChange={(e) => setPort(Number(e.target.value) || 993)}
                    className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.authTypeLabel}
                  </label>
                  <select
                    value={authType}
                    onChange={(e) =>
                      setAuthType(
                        e.target.value === 'xoauth2' ? 'xoauth2' : 'app_token',
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="app_token">{t.appTokenType}</option>
                    <option value="xoauth2">{t.xoauth2Type}</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={secure}
                      onChange={(e) => setSecure(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    {t.tlsLabel}
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.secretLabel}
                </label>
                <div className="relative mt-1">
                  <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    placeholder="••••-••••-••••-••••"
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.secretHint}</span>
                </p>
              </div>

              {imapError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                >
                  {imapError}
                </div>
              )}

              {imapSuccess && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{imapSuccess}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={imapSubmitting}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-60"
                >
                  {imapSubmitting ? t.connecting : t.connectImap}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
