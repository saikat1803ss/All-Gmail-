import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileCode2, Smartphone } from 'lucide-react';
import { translations, type Language } from '../i18n/translations';
import type { AppSettings } from '../types/email';
import { AdBannerSlot } from './AdBannerSlot';

interface AndroidSourceFile {
  path: string;
  content: string;
}

interface SettingsViewProps {
  language: Language;
  settings: AppSettings;
  microsoftRedirectUri: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  language,
  settings,
  microsoftRedirectUri,
  onUpdateSettings,
}) => {
  const t = translations[language].settings;
  const [androidFiles, setAndroidFiles] = useState<AndroidSourceFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/android-files', { credentials: 'include' })
      .then((r) => r.json())
      .then((data: { files?: AndroidSourceFile[] }) => {
        const list = data.files ?? [];
        setAndroidFiles(list);
        if (list.length > 0) setSelectedFile(list[0].path);
      })
      .catch(() => undefined);
  }, []);

  const activeFile = androidFiles.find((f) => f.path === selectedFile);

  const handleCopyFile = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopiedPath(activeFile.path);
    setTimeout(() => setCopiedPath(null), 1600);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t.title}
        </h1>
      </div>

      {/* General & Sync Settings */}
      <section className="grid grid-cols-1 gap-5 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            {t.language}
          </label>
          <select
            value={settings.language}
            onChange={(e) =>
              onUpdateSettings({
                language: e.target.value === 'en' ? 'en' : 'bn',
              })
            }
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="bn">বাংলা (Bengali)</option>
            <option value="en">English</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            {t.theme}
          </label>
          <select
            value={settings.theme}
            onChange={(e) =>
              onUpdateSettings({
                theme: e.target.value === 'dark' ? 'dark' : 'light',
              })
            }
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="light">{t.light}</option>
            <option value="dark">{t.dark}</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            {t.syncInterval}
          </label>
          <select
            value={settings.syncIntervalSeconds}
            onChange={(e) =>
              onUpdateSettings({
                syncIntervalSeconds: Number(e.target.value) || 60,
              })
            }
            className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value={15}>15s</option>
            <option value={30}>30s</option>
            <option value={60}>60s</option>
            <option value={180}>180s</option>
            <option value={300}>300s</option>
          </select>
        </div>
      </section>

      {/* Google AdMob & Consent Settings */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.adSettingsTitle}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {t.adPolicyNote}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              AdMob App ID
            </label>
            <input
              type="text"
              value={settings.adConfig.appId}
              onChange={(e) =>
                onUpdateSettings({
                  adConfig: { ...settings.adConfig, appId: e.target.value },
                })
              }
              className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Banner Ad Unit ID
            </label>
            <input
              type="text"
              value={settings.adConfig.bannerUnitId}
              onChange={(e) =>
                onUpdateSettings({
                  adConfig: {
                    ...settings.adConfig,
                    bannerUnitId: e.target.value,
                  },
                })
              }
              className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Rewarded Ad Unit ID
            </label>
            <input
              type="text"
              value={settings.adConfig.rewardedUnitId}
              onChange={(e) =>
                onUpdateSettings({
                  adConfig: {
                    ...settings.adConfig,
                    rewardedUnitId: e.target.value,
                  },
                })
              }
              className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={settings.adConfig.enabled}
              onChange={(e) =>
                onUpdateSettings({
                  adConfig: { ...settings.adConfig, enabled: e.target.checked },
                })
              }
              className="h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            {t.adEnabled}
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={settings.adConfig.testMode}
              onChange={(e) =>
                onUpdateSettings({
                  adConfig: { ...settings.adConfig, testMode: e.target.checked },
                })
              }
              className="h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            {t.adTestMode}
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={settings.adConfig.consentGranted}
              onChange={(e) =>
                onUpdateSettings({
                  adConfig: {
                    ...settings.adConfig,
                    consentGranted: e.target.checked,
                  },
                })
              }
              className="h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            {t.adConsent}
          </label>
        </div>

        <AdBannerSlot
          adConfig={settings.adConfig}
          language={language}
          placement="settings"
        />
      </section>

      {/* OAuth Callback URL Reference */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Microsoft OAuth Callback URL
        </h2>
        <p className="font-mono-tabular mt-1.5 break-all rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
          {microsoftRedirectUri || `${window.location.origin}/auth/microsoft/callback`}
        </p>
      </section>

      {/* Complete Android Kotlin / Jetpack Compose Source Viewer & ZIP Download */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.androidSectionTitle}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/android-project.zip"
              download="all-email-manager-android.zip"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-sky-700"
            >
              <Download className="h-3.5 w-3.5" />
              {language === 'bn'
                ? 'Android প্রজেক্ট (.zip) ডাউনলোড করুন'
                : 'Download Android Project (.zip)'}
            </a>
            {activeFile && (
              <button
                type="button"
                onClick={handleCopyFile}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {copiedPath === activeFile.path ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedPath === activeFile.path
                  ? translations[language].actions.copied
                  : 'Copy Source'}
              </button>
            )}
          </div>
        </div>

        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {language === 'bn'
                ? 'ফোনে সরাসরি অ্যাপ ইনস্টল করতে নিচের লিংকটি মোবাইল Chrome-এ ওপেন করে "Install app" ট্যাপ করুন, অথবা উপরের .zip ডাউনলোড করে Android Studio / GitHub Actions দিয়ে APK তৈরি করুন।'
                : 'To install directly on Android without building an APK, open this URL in mobile Chrome and tap "Install app", or download the .zip and build an APK via Android Studio / included GitHub Actions workflow.'}
            </span>
            <a
              href={window.location.origin}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {language === 'bn' ? 'সরাসরি ট্যাবে খুলুন' : 'Open Direct URL'}
            </a>
          </div>
        </div>

        {androidFiles.length === 0 ? (
          <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
            Loading Android source package...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="max-h-96 overflow-y-auto border-b border-slate-200 p-3 lg:col-span-4 lg:border-b-0 lg:border-r dark:border-slate-800">
              <div className="space-y-1">
                {androidFiles.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedFile(f.path)}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      selectedFile === f.path
                        ? 'bg-sky-50 font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                        : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate font-mono-tabular">{f.path}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-96 overflow-auto bg-slate-950 p-4 lg:col-span-8">
              <pre className="font-mono-tabular text-xs leading-relaxed text-slate-200">
                {activeFile?.content}
              </pre>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
