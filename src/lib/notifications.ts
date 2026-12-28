import type { AppSettings, NotificationRecord } from '../types/email';

export function playNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay restriction errors
  }
}

export function deliverBrowserNotification(
  notif: NotificationRecord,
  settings: AppSettings,
  onSelectEmail: (emailId: string, accountId: string) => void,
) {
  if (!settings.globalNotificationsEnabled) return;

  if (settings.soundEnabled) {
    playNotificationChime();
  }
  if (settings.vibrationEnabled && typeof navigator.vibrate === 'function') {
    navigator.vibrate([120, 60, 120]);
  }

  if (
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted'
  ) {
    return;
  }

  const title = settings.privacyMode
    ? `New email · ${notif.accountEmail}`
    : `${notif.senderName} (${notif.accountEmail})`;
  const body = settings.privacyMode
    ? 'Open All Email Manager to view message'
    : `${notif.subject}${notif.preview ? ` — ${notif.preview.slice(0, 90)}` : ''}`;

  const n = new Notification(title, {
    body,
    icon: '/pwa-192x192.png',
    tag: `${notif.accountId}-${notif.emailId}`,
  });

  n.onclick = () => {
    window.focus();
    onSelectEmail(notif.emailId, notif.accountId);
    n.close();
  };
}
