import React from 'react';
import type { AdMobConfig } from '../types/email';
import type { Language } from '../i18n/translations';

interface AdBannerSlotProps {
  adConfig: AdMobConfig;
  language: Language;
  placement: 'dashboard' | 'settings';
}

export const AdBannerSlot: React.FC<AdBannerSlotProps> = ({
  adConfig,
  language,
  placement,
}) => {
  if (!adConfig.enabled) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/70">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {language === 'bn'
              ? 'Google AdMob কনফিগার্ড ব্যানার স্লট'
              : 'Google AdMob Configured Banner Slot'}
            {' · '}
            <span className="font-mono-tabular font-normal text-slate-500 dark:text-slate-400">
              {adConfig.testMode ? 'Test Ads Mode' : 'Production Unit'}
            </span>
          </p>
          <p className="font-mono-tabular mt-1 text-xs text-slate-500 dark:text-slate-400">
            App ID: {adConfig.appId} · Unit: {adConfig.bannerUnitId} · Placement:{' '}
            {placement}
          </p>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {adConfig.consentGranted
            ? language === 'bn'
              ? 'Consent অনুমোদিত'
              : 'Consent Granted'
            : language === 'bn'
              ? 'Non-personalized / Consent Pending'
              : 'Non-personalized / Consent Pending'}
        </div>
      </div>
    </div>
  );
};
