import type { SecurityAlertCategory } from '../src/types/email.ts';

const VERIFICATION_KEYWORDS = [
  'verification',
  'verify',
  'otp',
  'one-time',
  'one time',
  'passcode',
  'security code',
  'login code',
  'sign-in code',
  'signin code',
  'authentication code',
  '2fa',
  'two-factor',
  'confirm your',
  'confirmation code',
  'কোড',
  'ভেরিফিকেশন',
  'ওটিপি',
];

export function extractVerificationCode(
  subject: string,
  senderEmail: string,
  textBody: string,
): string | null {
  const combined = `${subject}\n${textBody.slice(0, 2500)}`;
  const lower = combined.toLowerCase();
  const senderLower = senderEmail.toLowerCase();

  const hasVerificationContext =
    VERIFICATION_KEYWORDS.some((kw) => lower.includes(kw)) ||
    senderLower.includes('verify') ||
    senderLower.includes('security') ||
    senderLower.includes('otp');

  if (!hasVerificationContext) {
    return null;
  }

  // 1. Google-style G-123456
  const gMatch = combined.match(/\bG-(\d{6})\b/);
  if (gMatch) return `G-${gMatch[1]}`;

  // 2. Explicit labeled code: "code is 123456", "OTP: 482910", "Code: 847291"
  const labeledPatterns = [
    /(?:verification|security|login|sign-in|signin|confirmation|one-time|otp|passcode|কোড)[^0-9A-Za-z\n]{0,24}(?:is|:|-|–|=)?\s*([0-9]{4,8})\b/i,
    /\b([0-9]{6})\s*(?:is your|is the)\s*(?:verification|security|login|otp|confirmation|code)/i,
    /\b([0-9]{3}-[0-9]{3})\b/,
  ];

  for (const regex of labeledPatterns) {
    const match = combined.match(regex);
    if (match?.[1]) {
      return match[1];
    }
  }

  // 3. Standalone 6-digit number on its own line in a verification email
  const lineMatch = textBody
    .slice(0, 1800)
    .match(/^\s*([0-9]{6})\s*$/m);
  if (lineMatch?.[1]) {
    return lineMatch[1];
  }

  return null;
}

export function classifySecurityAlert(
  subject: string,
  senderEmail: string,
  textBody: string,
): { isSecurityAlert: boolean; category: SecurityAlertCategory | null } {
  const sLower = subject.toLowerCase();
  const fromLower = senderEmail.toLowerCase();
  const bodyLower = textBody.slice(0, 2000).toLowerCase();

  const isGoogleSender =
    fromLower.includes('accounts.google.com') ||
    fromLower.includes('google.com');
  const isMicrosoftSender =
    fromLower.includes('accountprotection.microsoft.com') ||
    fromLower.includes('microsoft.com');

  const securityTerms = [
    'security alert',
    'critical security alert',
    'new sign-in',
    'unusual sign-in',
    'sign-in attempt',
    'new device',
    '2-step verification',
    'two-step verification',
    'password was changed',
    'password changed',
    'recovery email',
    'login alert',
    'blocked sign-in',
    'suspicious activity',
  ];

  const matchedTerm = securityTerms.some(
    (term) => sLower.includes(term) || bodyLower.includes(term),
  );

  if (!matchedTerm && !fromLower.includes('accountprotection.microsoft.com')) {
    return { isSecurityAlert: false, category: null };
  }

  if (isGoogleSender) {
    return { isSecurityAlert: true, category: 'google_signin_alert' };
  }
  if (isMicrosoftSender) {
    return { isSecurityAlert: true, category: 'microsoft_security' };
  }
  if (sLower.includes('password') || bodyLower.includes('password changed')) {
    return { isSecurityAlert: true, category: 'password_change' };
  }
  if (sLower.includes('device') || sLower.includes('sign-in')) {
    return { isSecurityAlert: true, category: 'new_device' };
  }
  return { isSecurityAlert: true, category: 'general_security' };
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}
