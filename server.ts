import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
} from './server/oauthHelpers.ts';
import {
  encryptSecret,
  getOrCreateVault,
  persistVaultToDisk,
  toPublicAccount,
} from './server/storage.ts';
import {
  assertSafeImapHost,
  fetchImapMessages,
  registerSseClient,
  startBackgroundSyncLoop,
  syncAllSessionAccounts,
  syncSingleAccount,
} from './server/syncEngine.ts';
import { buildDirectoryZip } from './server/zipExport.ts';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/microsoft/callback',
};

function getOrIssueSessionId(req: Request, res: Response): string {
  const existing = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (existing && /^[a-f0-9]{48,64}$/.test(existing)) {
    return existing;
  }
  const fresh = crypto.randomBytes(32).toString('hex');
  res.cookie(SESSION_COOKIE_NAME, fresh, {
    ...BASE_COOKIE_OPTIONS,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
  return fresh;
}

function requireSameOrigin(req: Request, res: Response, next: NextFunction) {
  if (!isAllowedRequestOrigin(req.headers.origin, req.headers.host)) {
    res.status(403).json({ error: 'Forbidden request origin' });
    return;
  }
  next();
}

// 1. Bootstrap endpoint: loads safe account metadata, messages, notifications, syncLogs & settings
app.get('/api/bootstrap', (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const vault = getOrCreateVault(sessionId);

  const msClientId = process.env['MICROSOFT_CLIENT_ID'];
  const msClientSecret = process.env['MICROSOFT_CLIENT_SECRET'];

  res.json({
    accounts: vault.accounts.map(toPublicAccount),
    messages: vault.messages,
    notifications: vault.notifications,
    syncLogs: vault.syncLogs,
    settings: vault.settings,
    capabilities: {
      microsoftConfigured: Boolean(msClientId && msClientSecret),
      gmailEnabled: true,
      imapEnabled: true,
      microsoftRedirectUri: getRedirectUri('/auth/microsoft/callback'),
    },
  });
});

// 2. Real-time Server-Sent Events stream for instant UI & Web Notification updates
app.get('/api/events', (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  registerSseClient(sessionId, res);
});

// 3. Microsoft Outlook / Hotmail OAuth 2.0 Authorization URL (Popup flow)
app.get('/api/auth/microsoft/url', (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const clientId = process.env['MICROSOFT_CLIENT_ID'];
  const clientSecret = process.env['MICROSOFT_CLIENT_SECRET'];

  if (!clientId || !clientSecret) {
    res.status(500).json({
      error:
        'MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET are not configured in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthState(sessionId);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri('/auth/microsoft/callback'),
    response_mode: 'query',
    scope: 'openid profile email offline_access User.Read Mail.Read',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  res.json({
    url: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`,
  });
});

// 4. Microsoft OAuth Callback (register both with and without trailing slash)
app.get(
  ['/auth/microsoft/callback', '/auth/microsoft/callback/'],
  async (req, res) => {
    const error =
      typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const errorDesc =
      typeof req.query['error_description'] === 'string'
        ? req.query['error_description']
        : undefined;
    const code =
      typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state =
      typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

    const verifiedState = consumeOAuthState(state, stateNonce);
    if (error || !code || !verifiedState) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            errorDesc || error || 'Invalid or expired OAuth state',
          ),
        );
      return;
    }

    try {
      const clientId = process.env['MICROSOFT_CLIENT_ID'] || '';
      const clientSecret = process.env['MICROSOFT_CLIENT_SECRET'] || '';

      const tokenRes = await fetch(
        'https://login.microsoftonline.com/common/oauth2/v2.0/token',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: getRedirectUri('/auth/microsoft/callback'),
            grant_type: 'authorization_code',
            code_verifier: verifiedState.codeVerifier,
          }),
        },
      );

      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
        error_description?: string;
      };

      if (!tokenRes.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || 'Microsoft token exchange failed');
      }

      const profileRes = await fetch(
        'https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName',
        {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        },
      );
      if (!profileRes.ok) {
        throw new Error('Failed to read Microsoft account profile');
      }
      const profile = (await profileRes.json()) as {
        id: string;
        displayName?: string;
        mail?: string;
        userPrincipalName?: string;
      };

      const email = (profile.mail || profile.userPrincipalName || '').toLowerCase();
      if (!email) {
        throw new Error('Microsoft profile did not return an email address');
      }

      const vault = getOrCreateVault(verifiedState.sessionId);
      const existing = vault.accounts.find(
        (a) => a.provider === 'outlook' && a.email === email,
      );

      const accountId = existing?.id || crypto.randomUUID();
      const updatedAccount = {
        id: accountId,
        provider: 'outlook' as const,
        email,
        displayName: profile.displayName || email.split('@')[0],
        status: 'connected' as const,
        unreadCount: existing?.unreadCount ?? 0,
        totalSynced: existing?.totalSynced ?? 0,
        lastSyncAt: existing?.lastSyncAt ?? null,
        lastError: null,
        notificationsEnabled: existing?.notificationsEnabled ?? true,
        notificationSound: existing?.notificationSound ?? true,
        notificationPreview: existing?.notificationPreview ?? true,
        tokenExpiresAt: new Date(
          Date.now() + (tokenData.expires_in || 3600) * 1000,
        ).toISOString(),
        scopes: tokenData.scope ? tokenData.scope.split(' ') : ['Mail.Read', 'User.Read'],
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        encryptedAccessToken: encryptSecret(tokenData.access_token),
        encryptedRefreshToken: tokenData.refresh_token
          ? encryptSecret(tokenData.refresh_token)
          : existing?.encryptedRefreshToken,
      };

      if (existing) {
        Object.assign(existing, updatedAccount);
      } else {
        vault.accounts.push(updatedAccount);
      }

      persistVaultToDisk();
      await syncSingleAccount(verifiedState.sessionId, accountId, {
        emitNotifications: false,
      });

      res.cookie(SESSION_COOKIE_NAME, verifiedState.sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Microsoft OAuth callback error:', err);
      const msg = err instanceof Error ? err.message : 'Token exchange failed';
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, msg));
    }
  },
);

// 4b. Connect or refresh a Personal Gmail account using client-obtained Google Workspace Bearer token
app.post('/api/accounts/gmail', requireSameOrigin, async (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Google access token.' });
    return;
  }
  const accessToken = authHeader.slice('Bearer '.length).trim();
  if (!accessToken) {
    res.status(401).json({ error: 'Empty Google access token.' });
    return;
  }

  try {
    const userInfoRes = await fetch(
      'https://www.googleapis.com/oauth2/v3/userinfo',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!userInfoRes.ok) {
      res.status(401).json({
        error: 'Google access token is invalid or expired. Please sign in again.',
      });
      return;
    }

    const userInfo = (await userInfoRes.json()) as {
      email?: string;
      name?: string;
      picture?: string;
    };
    const email = (userInfo.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Google account did not return an email address.' });
      return;
    }

    const vault = getOrCreateVault(sessionId);
    const existing = vault.accounts.find(
      (a) => a.provider === 'gmail' && a.email === email,
    );

    const accountId = existing?.id || crypto.randomUUID();
    const updatedAccount = {
      id: accountId,
      provider: 'gmail' as const,
      email,
      displayName: userInfo.name || email.split('@')[0],
      avatarUrl: userInfo.picture || existing?.avatarUrl,
      status: 'connected' as const,
      unreadCount: existing?.unreadCount ?? 0,
      totalSynced: existing?.totalSynced ?? 0,
      lastSyncAt: existing?.lastSyncAt ?? null,
      lastError: null,
      notificationsEnabled: existing?.notificationsEnabled ?? true,
      notificationSound: existing?.notificationSound ?? true,
      notificationPreview: existing?.notificationPreview ?? true,
      tokenExpiresAt: new Date(Date.now() + 55 * 60 * 1000).toISOString(),
      scopes: ['gmail.readonly', 'userinfo.email', 'userinfo.profile'],
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      encryptedAccessToken: encryptSecret(accessToken),
    };

    if (existing) {
      Object.assign(existing, updatedAccount);
    } else {
      vault.accounts.push(updatedAccount);
    }

    persistVaultToDisk();
    await syncSingleAccount(sessionId, accountId, { emitNotifications: false });

    const syncedAccount = vault.accounts.find((a) => a.id === accountId);
    res.json({
      account: syncedAccount ? toPublicAccount(syncedAccount) : toPublicAccount(updatedAccount),
      messages: vault.messages,
      notifications: vault.notifications,
      syncLogs: vault.syncLogs,
    });
  } catch (err) {
    console.error('Gmail account connection error:', err);
    const msg =
      err instanceof Error ? err.message : 'Failed to connect Gmail account.';
    res.status(500).json({ error: msg });
  }
});

// 5. Add Secure IMAP Account (real TLS connection & live mailbox verification)
app.post('/api/accounts/imap', requireSameOrigin, async (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const { email, displayName, host, port, secure, tokenOrAppPassword, authType } =
    req.body as {
      email?: string;
      displayName?: string;
      host?: string;
      port?: number;
      secure?: boolean;
      tokenOrAppPassword?: string;
      authType?: 'app_token' | 'xoauth2';
    };

  if (!email || !host || !tokenOrAppPassword) {
    res.status(400).json({
      error: 'Email address, IMAP host, and App Token / XOAUTH2 token are required.',
    });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const portNum = Number(port) || 993;
  if (portNum < 1 || portNum > 65535) {
    res.status(400).json({ error: 'Invalid IMAP port.' });
    return;
  }

  const useTls = secure !== false;
  const resolvedAuthType: 'app_token' | 'xoauth2' =
    authType === 'xoauth2' ? 'xoauth2' : 'app_token';

  try {
    const safeHost = await assertSafeImapHost(host);
    const accountId = crypto.randomUUID();
    const accountDisplay =
      displayName?.trim() || normalizedEmail.split('@')[0] || normalizedEmail;

    // Verify real IMAP connection and fetch initial inbox messages before persisting
    const initial = await fetchImapMessages(
      safeHost,
      portNum,
      useTls,
      normalizedEmail,
      tokenOrAppPassword.trim(),
      resolvedAuthType,
      accountId,
      accountDisplay,
    );

    const vault = getOrCreateVault(sessionId);
    const existing = vault.accounts.find(
      (a) => a.provider === 'imap' && a.email === normalizedEmail,
    );

    if (existing) {
      existing.displayName = accountDisplay;
      existing.status = 'connected';
      existing.lastError = null;
      existing.imapConfig = {
        host: safeHost,
        port: portNum,
        secure: useTls,
        authType: resolvedAuthType,
      };
      existing.encryptedImapSecret = encryptSecret(tokenOrAppPassword.trim());
      persistVaultToDisk();
      await syncSingleAccount(sessionId, existing.id, { emitNotifications: false });
      res.json({ account: toPublicAccount(existing) });
      return;
    }

    const newAccount = {
      id: accountId,
      provider: 'imap' as const,
      email: normalizedEmail,
      displayName: accountDisplay,
      status: 'connected' as const,
      unreadCount: initial.unreadCount,
      totalSynced: initial.messages.length,
      lastSyncAt: new Date().toISOString(),
      lastError: null,
      notificationsEnabled: true,
      notificationSound: true,
      notificationPreview: true,
      imapConfig: {
        host: safeHost,
        port: portNum,
        secure: useTls,
        authType: resolvedAuthType,
      },
      scopes: ['IMAP TLS', resolvedAuthType === 'xoauth2' ? 'XOAUTH2' : 'APP_TOKEN'],
      createdAt: new Date().toISOString(),
      encryptedImapSecret: encryptSecret(tokenOrAppPassword.trim()),
    };

    vault.accounts.push(newAccount);
    vault.messages = [...initial.messages, ...vault.messages];
    vault.syncLogs.unshift({
      id: crypto.randomUUID(),
      accountId,
      accountEmail: normalizedEmail,
      provider: 'imap',
      status: 'success',
      newMessages: initial.messages.length,
      durationMs: 0,
      timestamp: new Date().toISOString(),
    });
    persistVaultToDisk();

    res.status(201).json({
      account: toPublicAccount(newAccount),
      initialMessagesCount: initial.messages.length,
    });
  } catch (err) {
    console.error('IMAP connection error:', err);
    const msg =
      err instanceof Error ? err.message : 'Unable to authenticate with IMAP server.';
    res.status(400).json({ error: msg });
  }
});

// 6. Sync single account (accepts optional fresh Google Bearer token on reconnect)
app.post('/api/accounts/:id/sync', requireSameOrigin, async (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const { id } = req.params;
  const vault = getOrCreateVault(sessionId);
  const target = vault.accounts.find((a) => a.id === id);

  const authHeader = req.headers.authorization;
  if (target && target.provider === 'gmail' && authHeader?.startsWith('Bearer ')) {
    const freshToken = authHeader.slice('Bearer '.length).trim();
    if (freshToken) {
      target.encryptedAccessToken = encryptSecret(freshToken);
      target.tokenExpiresAt = new Date(Date.now() + 55 * 60 * 1000).toISOString();
      persistVaultToDisk();
    }
  }

  try {
    const result = await syncSingleAccount(sessionId, id, {
      emitNotifications: true,
    });
    const account = vault.accounts.find((a) => a.id === id);
    res.json({
      account: account ? toPublicAccount(account) : null,
      newNotifications: result.newNotifications,
      messages: vault.messages,
      notifications: vault.notifications,
      syncLogs: vault.syncLogs,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sync failed';
    res.status(404).json({ error: msg });
  }
});

// 7. Sync all connected accounts (concurrency-bounded for 20-100+ accounts)
app.post('/api/accounts/sync-all', requireSameOrigin, async (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const summary = await syncAllSessionAccounts(sessionId, 5);
  const vault = getOrCreateVault(sessionId);
  res.json({
    ...summary,
    accounts: vault.accounts.map(toPublicAccount),
    messages: vault.messages,
    notifications: vault.notifications,
    syncLogs: vault.syncLogs,
  });
});

// 8. Update account preferences
app.patch('/api/accounts/:id', requireSameOrigin, (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const vault = getOrCreateVault(sessionId);
  const account = vault.accounts.find((a) => a.id === req.params.id);
  if (!account) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }

  const {
    displayName,
    notificationsEnabled,
    notificationSound,
    notificationPreview,
  } = req.body as Partial<{
    displayName: string;
    notificationsEnabled: boolean;
    notificationSound: boolean;
    notificationPreview: boolean;
  }>;

  if (typeof displayName === 'string' && displayName.trim()) {
    account.displayName = displayName.trim().slice(0, 80);
  }
  if (typeof notificationsEnabled === 'boolean') {
    account.notificationsEnabled = notificationsEnabled;
  }
  if (typeof notificationSound === 'boolean') {
    account.notificationSound = notificationSound;
  }
  if (typeof notificationPreview === 'boolean') {
    account.notificationPreview = notificationPreview;
  }

  persistVaultToDisk();
  res.json({ account: toPublicAccount(account) });
});

// 9. Remove account & purge all tokens/messages
app.delete('/api/accounts/:id', requireSameOrigin, (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const vault = getOrCreateVault(sessionId);
  const idx = vault.accounts.findIndex((a) => a.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }
  const [removed] = vault.accounts.splice(idx, 1);
  vault.messages = vault.messages.filter((m) => m.accountId !== removed.id);
  vault.notifications = vault.notifications.filter(
    (n) => n.accountId !== removed.id,
  );
  vault.syncLogs = vault.syncLogs.filter((l) => l.accountId !== removed.id);
  persistVaultToDisk();
  res.json({ ok: true, removedId: removed.id });
});

// 10. Mark email read/unread
app.post('/api/messages/:id/read', requireSameOrigin, (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const vault = getOrCreateVault(sessionId);
  const msg = vault.messages.find((m) => m.id === req.params.id);
  if (!msg) {
    res.status(404).json({ error: 'Message not found' });
    return;
  }
  const nextRead = typeof req.body?.isRead === 'boolean' ? req.body.isRead : true;
  if (msg.isRead !== nextRead) {
    msg.isRead = nextRead;
    const acc = vault.accounts.find((a) => a.id === msg.accountId);
    if (acc) {
      acc.unreadCount = Math.max(0, acc.unreadCount + (nextRead ? -1 : 1));
    }
    persistVaultToDisk();
  }
  res.json({ message: msg });
});

// 11. Mark notifications read
app.post('/api/notifications/mark-read', requireSameOrigin, (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const vault = getOrCreateVault(sessionId);
  const { id } = req.body as { id?: string };
  for (const n of vault.notifications) {
    if (!id || n.id === id) {
      n.isRead = true;
    }
  }
  persistVaultToDisk();
  res.json({ notifications: vault.notifications });
});

// 12. Update App Settings
app.patch('/api/settings', requireSameOrigin, (req, res) => {
  const sessionId = getOrIssueSessionId(req, res);
  const vault = getOrCreateVault(sessionId);
  const patch = req.body as Partial<typeof vault.settings>;

  if (patch.language === 'bn' || patch.language === 'en') {
    vault.settings.language = patch.language;
  }
  if (patch.theme === 'light' || patch.theme === 'dark') {
    vault.settings.theme = patch.theme;
  }
  if (typeof patch.globalNotificationsEnabled === 'boolean') {
    vault.settings.globalNotificationsEnabled = patch.globalNotificationsEnabled;
  }
  if (typeof patch.privacyMode === 'boolean') {
    vault.settings.privacyMode = patch.privacyMode;
  }
  if (typeof patch.soundEnabled === 'boolean') {
    vault.settings.soundEnabled = patch.soundEnabled;
  }
  if (typeof patch.vibrationEnabled === 'boolean') {
    vault.settings.vibrationEnabled = patch.vibrationEnabled;
  }
  if (
    typeof patch.syncIntervalSeconds === 'number' &&
    patch.syncIntervalSeconds >= 15 &&
    patch.syncIntervalSeconds <= 3600
  ) {
    vault.settings.syncIntervalSeconds = patch.syncIntervalSeconds;
  }
  if (patch.adConfig && typeof patch.adConfig === 'object') {
    vault.settings.adConfig = {
      ...vault.settings.adConfig,
      enabled:
        typeof patch.adConfig.enabled === 'boolean'
          ? patch.adConfig.enabled
          : vault.settings.adConfig.enabled,
      testMode:
        typeof patch.adConfig.testMode === 'boolean'
          ? patch.adConfig.testMode
          : vault.settings.adConfig.testMode,
      consentGranted:
        typeof patch.adConfig.consentGranted === 'boolean'
          ? patch.adConfig.consentGranted
          : vault.settings.adConfig.consentGranted,
      appId:
        typeof patch.adConfig.appId === 'string' && patch.adConfig.appId.trim()
          ? patch.adConfig.appId.trim().slice(0, 80)
          : vault.settings.adConfig.appId,
      bannerUnitId:
        typeof patch.adConfig.bannerUnitId === 'string' &&
        patch.adConfig.bannerUnitId.trim()
          ? patch.adConfig.bannerUnitId.trim().slice(0, 80)
          : vault.settings.adConfig.bannerUnitId,
      rewardedUnitId:
        typeof patch.adConfig.rewardedUnitId === 'string' &&
        patch.adConfig.rewardedUnitId.trim()
          ? patch.adConfig.rewardedUnitId.trim().slice(0, 80)
          : vault.settings.adConfig.rewardedUnitId,
    };
  }

  persistVaultToDisk();
  res.json({ settings: vault.settings });
});

// 13. List and read Android Kotlin/Jetpack Compose source deliverables
app.get('/api/android-files', (_req, res) => {
  const androidRoot = path.resolve('android-app');
  if (!fs.existsSync(androidRoot)) {
    res.json({ files: [] });
    return;
  }

  const collected: Array<{ path: string; content: string }> = [];
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(androidRoot, full).replace(/\\/g, '/');
        collected.push({
          path: rel,
          content: fs.readFileSync(full, 'utf8'),
        });
      }
    }
  }
  walk(androidRoot);
  res.json({ files: collected });
});

// 14. Download complete Android Kotlin + Gradle + GitHub Actions project as a single .zip
app.get('/api/android-project.zip', (_req, res) => {
  const androidRoot = path.resolve('android-app');
  const zipBuffer = buildDirectoryZip(androidRoot);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="all-email-manager-android.zip"',
  );
  res.setHeader('Content-Length', String(zipBuffer.length));
  res.send(zipBuffer);
});

async function startServer() {
  startBackgroundSyncLoop();
  const port = Number(process.env['PORT'] || 3000);

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`All Email Manager server running on http://0.0.0.0:${port}`);
  });
}

startServer();
