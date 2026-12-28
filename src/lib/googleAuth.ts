import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  type User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

let isSigningIn = false;
let cachedAccessToken: string | null = null;
const accountTokenCache = new Map<string, string>();

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      accountTokenCache.clear();
      onAuthFailure?.();
    }
  });
}

export async function connectPersonalGmailAccount(
  loginHint?: string,
): Promise<{
  user: User;
  accessToken: string;
  email: string;
  displayName: string;
}> {
  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters(
    loginHint
      ? { prompt: 'select_account', login_hint: loginHint }
      : { prompt: 'select_account' },
  );

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to get Gmail access token from Google sign-in.');
    }

    cachedAccessToken = credential.accessToken;
    const email = (result.user.email || '').trim().toLowerCase();
    if (email) {
      accountTokenCache.set(email, credential.accessToken);
    }

    return {
      user: result.user,
      accessToken: credential.accessToken,
      email,
      displayName: result.user.displayName || email.split('@')[0] || 'Gmail',
    };
  } finally {
    isSigningIn = false;
  }
}

export async function getAccessToken(email?: string): Promise<string | null> {
  if (email) {
    const specific = accountTokenCache.get(email.toLowerCase());
    if (specific) return specific;
  }
  return cachedAccessToken;
}

export async function logoutGoogle() {
  await auth.signOut();
  cachedAccessToken = null;
  accountTokenCache.clear();
}
