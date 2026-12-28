import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { Response } from 'express';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import {
  classifySecurityAlert,
  extractVerificationCode,
  stripHtmlToText,
} from './emailParser.ts';
import {
  type StoredAccount,
  decryptSecret,
  encryptSecret,
  getAllSessionIds,
  getOrCreateVault,
  persistVaultToDisk,
  pruneVault,
  toPublicAccount,
} from './storage.ts';
import type {
  EmailAttachment,
  EmailMessage,
  NotificationRecord,
  SyncLogEntry,
} from '../src/types/email.ts';

const globalSse = globalThis as typeof globalThis & {
  __aemSseClients?: Map<string, Set<Response>>;
  __aemSyncTimerStarted?: boolean;
};

const sseClients = (globalSse.__aemSseClients ??= new Map<string, Set<Response>>());

export function registerSseClient(sessionId: string, res: Response) {
  let set = sseClients.get(sessionId);
  if (!set) {
    set = new Set();
    sseClients.set(sessionId, set);
  }
  set.add(res);
  res.on('close', () => {
    set?.delete(res);
    if (set && set.size === 0) {
      sseClients.delete(sessionId);
    }
  });
}

export function emitSessionEvent(
  sessionId: string,
  event: string,
  payload: unknown,
) {
  const clients = sseClients.get(sessionId);
  if (!clients || clients.size === 0) return;
  const serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try {
      res.write(serialized);
    } catch {
      clients.delete(res);
    }
  }
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertSafeImapHost(rawHost: string): Promise<string> {
  const host = rawHost.trim().toLowerCase();
  if (!host || host.length > 253) {
    throw new Error('Invalid IMAP server hostname.');
  }
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Private or loopback IMAP hosts are not permitted.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Private or loopback IP addresses are not permitted.');
    }
    return host;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records.length) {
    throw new Error('Unable to resolve IMAP server hostname.');
  }
  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw new Error('IMAP host resolved to a restricted network address.');
    }
  }
  return host;
}

async function refreshMicrosoftTokenIfNeeded(
  account: StoredAccount,
): Promise<string> {
  const currentAccess = decryptSecret(account.encryptedAccessToken);
  const refreshToken = decryptSecret(account.encryptedRefreshToken);
  const expiresAtMs = account.tokenExpiresAt
    ? new Date(account.tokenExpiresAt).getTime()
    : 0;

  if (currentAccess && expiresAtMs > Date.now() + 120_000) {
    return currentAccess;
  }
  if (!refreshToken) {
    if (currentAccess) return currentAccess;
    account.status = 'token_expired';
    throw new Error('Microsoft session expired. Please reconnect the account.');
  }

  const clientId = process.env['MICROSOFT_CLIENT_ID'] || '';
  const clientSecret = process.env['MICROSOFT_CLIENT_SECRET'] || '';
  if (!clientId || !clientSecret) {
    throw new Error('Microsoft OAuth client credentials are not configured.');
  }

  const resp = await fetch(
    'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        scope: 'openid profile email offline_access User.Read Mail.Read',
      }),
    },
  );

  const data = (await resp.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };

  if (!resp.ok || !data.access_token) {
    account.status = 'token_expired';
    throw new Error(
      data.error_description || 'Microsoft token refresh failed. Reconnect required.',
    );
  }

  account.encryptedAccessToken = encryptSecret(data.access_token);
  if (data.refresh_token) {
    account.encryptedRefreshToken = encryptSecret(data.refresh_token);
  }
  account.tokenExpiresAt = new Date(
    Date.now() + (data.expires_in || 3600) * 1000,
  ).toISOString();
  return data.access_token;
}

interface GraphMessageItem {
  id: string;
  conversationId?: string;
  subject?: string;
  bodyPreview?: string;
  body?: { contentType?: string; content?: string };
  from?: { emailAddress?: { name?: string; address?: string } };
  receivedDateTime?: string;
  isRead?: boolean;
  hasAttachments?: boolean;
}

async function fetchMicrosoftMessages(
  account: StoredAccount,
): Promise<{ unreadCount: number; messages: EmailMessage[] }> {
  const accessToken = await refreshMicrosoftTokenIfNeeded(account);
  const headers = { Authorization: `Bearer ${accessToken}` };

  const folderRes = await fetch(
    'https://graph.microsoft.com/v1.0/me/mailFolders/inbox?$select=unreadItemCount,totalItemCount',
    { headers },
  );
  let unreadCount = account.unreadCount;
  if (folderRes.ok) {
    const folderData = (await folderRes.json()) as { unreadItemCount?: number };
    if (typeof folderData.unreadItemCount === 'number') {
      unreadCount = folderData.unreadItemCount;
    }
  } else if (folderRes.status === 401) {
    account.status = 'token_expired';
    throw new Error('Microsoft Graph access token rejected (401). Please reconnect.');
  }

  const msgRes = await fetch(
    'https://graph.microsoft.com/v1.0/me/messages?$top=25&$orderby=receivedDateTime%20desc&$select=id,conversationId,subject,bodyPreview,body,from,receivedDateTime,isRead,hasAttachments',
    { headers },
  );
  if (!msgRes.ok) {
    const text = await msgRes.text();
    throw new Error(`Microsoft Graph error (${msgRes.status}): ${text.slice(0, 180)}`);
  }

  const listJson = (await msgRes.json()) as { value?: GraphMessageItem[] };
  const items = listJson.value ?? [];

  const parsed: EmailMessage[] = [];
  for (const item of items) {
    const senderEmail = item.from?.emailAddress?.address || 'unknown@outlook.com';
    const senderName = item.from?.emailAddress?.name || senderEmail;
    const subject = item.subject || '(No Subject)';
    const rawContent = item.body?.content || '';
    const isHtml = item.body?.contentType?.toLowerCase() === 'html';
    const textBody = isHtml ? stripHtmlToText(rawContent) : rawContent || item.bodyPreview || '';
    const htmlBody = isHtml ? rawContent : undefined;

    let attachments: EmailAttachment[] = [];
    if (item.hasAttachments) {
      try {
        const attRes = await fetch(
          `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(item.id)}/attachments?$select=name,contentType,size`,
          { headers },
        );
        if (attRes.ok) {
          const attJson = (await attRes.json()) as {
            value?: Array<{ name?: string; contentType?: string; size?: number }>;
          };
          attachments = (attJson.value ?? []).map((a) => ({
            filename: a.name || 'attachment',
            contentType: a.contentType || 'application/octet-stream',
            size: a.size || 0,
          }));
        }
      } catch {
        // Non-fatal attachment metadata failure
      }
    }

    const verificationCode = extractVerificationCode(subject, senderEmail, textBody);
    const security = classifySecurityAlert(subject, senderEmail, textBody);

    parsed.push({
      id: `${account.id}::${item.id}`,
      accountId: account.id,
      accountEmail: account.email,
      accountDisplayName: account.displayName,
      provider: 'outlook',
      remoteId: item.id,
      threadId: item.conversationId,
      senderName,
      senderEmail,
      subject,
      preview: (item.bodyPreview || textBody).slice(0, 180),
      textBody,
      htmlBody,
      receivedAt: item.receivedDateTime || new Date().toISOString(),
      isRead: Boolean(item.isRead),
      hasAttachments: Boolean(item.hasAttachments),
      attachments,
      verificationCode,
      isSecurityAlert: security.isSecurityAlert,
      securityCategory: security.category,
    });
  }

  return { unreadCount, messages: parsed };
}

export async function fetchImapMessages(
  host: string,
  port: number,
  secure: boolean,
  email: string,
  secret: string,
  authType: 'app_token' | 'xoauth2',
  accountId: string,
  accountDisplayName: string,
): Promise<{ unreadCount: number; messages: EmailMessage[] }> {
  await assertSafeImapHost(host);

  const client = new ImapFlow({
    host,
    port,
    secure,
    auth:
      authType === 'xoauth2'
        ? { user: email, accessToken: secret }
        : { user: email, pass: secret },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  await client.connect();
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      const mailbox = client.mailbox;
      const totalExists =
        mailbox && typeof mailbox === 'object' && 'exists' in mailbox
          ? Number(mailbox.exists)
          : 0;
      const uidValidity =
        mailbox && typeof mailbox === 'object' && 'uidValidity' in mailbox
          ? String(mailbox.uidValidity)
          : '0';

      const unseenSearch = await client.search({ seen: false });
      const unreadCount = Array.isArray(unseenSearch) ? unseenSearch.length : 0;

      if (totalExists === 0) {
        return { unreadCount: 0, messages: [] };
      }

      const startSeq = Math.max(1, totalExists - 24);
      const range = `${startSeq}:${totalExists}`;
      const messages: EmailMessage[] = [];

      for await (const msg of client.fetch(range, {
        uid: true,
        flags: true,
        envelope: true,
        source: true,
      })) {
        const parsedMime = msg.source ? await simpleParser(msg.source) : null;
        const fromFirst = parsedMime?.from?.value?.[0] ?? msg.envelope?.from?.[0];
        const senderEmail =
          fromFirst?.address ||
          msg.envelope?.from?.[0]?.address ||
          'unknown@imap';
        const senderName = fromFirst?.name || senderEmail;
        const subject =
          parsedMime?.subject || msg.envelope?.subject || '(No Subject)';
        const htmlBody =
          typeof parsedMime?.html === 'string' ? parsedMime.html : undefined;
        const textBody =
          parsedMime?.text ||
          (htmlBody ? stripHtmlToText(htmlBody) : '') ||
          '';
        const receivedAt = new Date(
          parsedMime?.date || msg.envelope?.date || Date.now(),
        ).toISOString();

        const attachments: EmailAttachment[] = (parsedMime?.attachments ?? []).map(
          (a) => ({
            filename: a.filename || 'attachment',
            contentType: a.contentType || 'application/octet-stream',
            size: a.size || 0,
          }),
        );

        const remoteId = `${uidValidity}:${msg.uid}`;
        const isRead = msg.flags ? msg.flags.has('\\Seen') : false;
        const verificationCode = extractVerificationCode(
          subject,
          senderEmail,
          textBody,
        );
        const security = classifySecurityAlert(subject, senderEmail, textBody);

        messages.push({
          id: `${accountId}::${remoteId}`,
          accountId,
          accountEmail: email,
          accountDisplayName,
          provider: 'imap',
          remoteId,
          senderName,
          senderEmail,
          subject,
          preview: textBody.replace(/\s+/g, ' ').trim().slice(0, 180),
          textBody,
          htmlBody,
          receivedAt,
          isRead,
          hasAttachments: attachments.length > 0,
          attachments,
          verificationCode,
          isSecurityAlert: security.isSecurityAlert,
          securityCategory: security.category,
        });
      }

      messages.sort(
        (a, b) =>
          new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
      );

      return { unreadCount, messages };
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailMessagePart {
  mimeType?: string;
  filename?: string;
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailMessagePart[];
}

interface GmailMessageResponse {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: {
    mimeType?: string;
    headers?: GmailHeader[];
    body?: { size?: number; data?: string };
    parts?: GmailMessagePart[];
  };
}

function decodeBase64Url(data: string | undefined): string {
  if (!data) return '';
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(normalized, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function parseEmailAddressHeader(rawHeader: string): {
  name: string;
  email: string;
} {
  const trimmed = rawHeader.trim();
  const match = trimmed.match(/^(?:"?([^"]*)"?\s)?<([^>]+)>$/);
  if (match) {
    const email = match[2].trim();
    const name = (match[1] || email).trim();
    return { name, email };
  }
  return { name: trimmed || 'Unknown', email: trimmed || 'unknown@gmail.com' };
}

function extractGmailPayload(part: GmailMessagePart | undefined): {
  textBody: string;
  htmlBody?: string;
  attachments: EmailAttachment[];
} {
  let textBody = '';
  let htmlBody: string | undefined;
  const attachments: EmailAttachment[] = [];

  function walk(node: GmailMessagePart | undefined) {
    if (!node) return;
    if (node.filename && node.filename.trim()) {
      attachments.push({
        filename: node.filename,
        contentType: node.mimeType || 'application/octet-stream',
        size: node.body?.size || 0,
      });
    } else if (node.mimeType === 'text/plain' && node.body?.data && !textBody) {
      textBody = decodeBase64Url(node.body.data);
    } else if (node.mimeType === 'text/html' && node.body?.data && !htmlBody) {
      htmlBody = decodeBase64Url(node.body.data);
    }
    if (Array.isArray(node.parts)) {
      for (const child of node.parts) {
        walk(child);
      }
    }
  }

  walk(part);
  if (!textBody && htmlBody) {
    textBody = stripHtmlToText(htmlBody);
  }
  return { textBody, htmlBody, attachments };
}

async function fetchGmailMessages(
  account: StoredAccount,
): Promise<{ unreadCount: number; messages: EmailMessage[] }> {
  const accessToken = decryptSecret(account.encryptedAccessToken);
  if (!accessToken) {
    account.status = 'token_expired';
    throw new Error('Gmail session expired. Please reconnect your Google account.');
  }

  const headers = { Authorization: `Bearer ${accessToken}` };

  const labelRes = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX',
    { headers },
  );
  if (labelRes.status === 401 || labelRes.status === 403) {
    account.status = 'token_expired';
    throw new Error('Gmail authorization expired (401). Please click Reconnect.');
  }

  let unreadCount = account.unreadCount;
  if (labelRes.ok) {
    const labelJson = (await labelRes.json()) as { messagesUnread?: number };
    if (typeof labelJson.messagesUnread === 'number') {
      unreadCount = labelJson.messagesUnread;
    }
  }

  const listRes = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=25&labelIds=INBOX',
    { headers },
  );
  if (!listRes.ok) {
    if (listRes.status === 401) {
      account.status = 'token_expired';
      throw new Error('Gmail authorization expired. Please reconnect.');
    }
    const errText = await listRes.text();
    throw new Error(`Gmail API error (${listRes.status}): ${errText.slice(0, 180)}`);
  }

  const listJson = (await listRes.json()) as {
    messages?: Array<{ id: string }>;
  };
  const refs = listJson.messages ?? [];
  const parsedMessages: EmailMessage[] = [];

  for (let i = 0; i < refs.length; i += 6) {
    const batch = refs.slice(i, i + 6);
    const details = await Promise.all(
      batch.map(async (ref) => {
        const res = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
          { headers },
        );
        if (!res.ok) return null;
        return (await res.json()) as GmailMessageResponse;
      }),
    );

    for (const msg of details) {
      if (!msg) continue;
      const hdrs = msg.payload?.headers ?? [];
      const getHdr = (name: string) =>
        hdrs.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ||
        '';

      const fromParsed = parseEmailAddressHeader(getHdr('From'));
      const subject = getHdr('Subject') || '(No Subject)';
      const dateStr = getHdr('Date');
      const receivedAt = dateStr
        ? new Date(dateStr).toISOString()
        : msg.internalDate
          ? new Date(Number(msg.internalDate)).toISOString()
          : new Date().toISOString();

      const extracted = extractGmailPayload(msg.payload);
      const textBody = extracted.textBody || msg.snippet || '';
      const isRead = !(msg.labelIds ?? []).includes('UNREAD');
      const verificationCode = extractVerificationCode(
        subject,
        fromParsed.email,
        textBody,
      );
      const security = classifySecurityAlert(
        subject,
        fromParsed.email,
        textBody,
      );

      parsedMessages.push({
        id: `${account.id}::${msg.id}`,
        accountId: account.id,
        accountEmail: account.email,
        accountDisplayName: account.displayName,
        provider: 'gmail',
        remoteId: msg.id,
        threadId: msg.threadId,
        senderName: fromParsed.name,
        senderEmail: fromParsed.email,
        subject,
        preview: (msg.snippet || textBody).replace(/\s+/g, ' ').trim().slice(0, 180),
        textBody,
        htmlBody: extracted.htmlBody,
        receivedAt,
        isRead,
        hasAttachments: extracted.attachments.length > 0,
        attachments: extracted.attachments,
        verificationCode,
        isSecurityAlert: security.isSecurityAlert,
        securityCategory: security.category,
      });
    }
  }

  parsedMessages.sort(
    (a, b) =>
      new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
  );

  return { unreadCount, messages: parsedMessages };
}

export async function syncSingleAccount(
  sessionId: string,
  accountId: string,
  options: { emitNotifications?: boolean } = {},
): Promise<{ newNotifications: NotificationRecord[] }> {
  const vault = getOrCreateVault(sessionId);
  const account = vault.accounts.find((a) => a.id === accountId);
  if (!account) {
    throw new Error('Account not found');
  }

  const startedAt = Date.now();
  const isInitialSync = !account.lastSyncAt;
  account.status = 'syncing';
  account.lastError = null;

  try {
    let result: { unreadCount: number; messages: EmailMessage[] };
    if (account.provider === 'gmail') {
      result = await fetchGmailMessages(account);
    } else if (account.provider === 'outlook') {
      result = await fetchMicrosoftMessages(account);
    } else if (account.provider === 'imap' && account.imapConfig) {
      const secret = decryptSecret(account.encryptedImapSecret);
      if (!secret) {
        account.status = 'token_expired';
        throw new Error('Encrypted IMAP credential missing. Please reconnect.');
      }
      result = await fetchImapMessages(
        account.imapConfig.host,
        account.imapConfig.port,
        account.imapConfig.secure,
        account.email,
        secret,
        account.imapConfig.authType,
        account.id,
        account.displayName,
      );
    } else {
      throw new Error('Unsupported account provider.');
    }

    const existingRemoteIds = new Set(
      vault.messages
        .filter((m) => m.accountId === account.id)
        .map((m) => m.remoteId),
    );

    const newMessages = result.messages.filter(
      (m) => !existingRemoteIds.has(m.remoteId),
    );

    // Replace existing messages for this account with fresh state + keep older cached ones up to prune limit
    const remoteMap = new Map(result.messages.map((m) => [m.remoteId, m]));
    const retained = vault.messages.filter(
      (m) => m.accountId !== account.id || !remoteMap.has(m.remoteId),
    );
    vault.messages = [...result.messages, ...retained];

    const createdNotifications: NotificationRecord[] = [];
    const shouldNotify =
      options.emitNotifications !== false &&
      !isInitialSync &&
      vault.settings.globalNotificationsEnabled &&
      account.notificationsEnabled;

    if (shouldNotify) {
      const existingNotifKeys = new Set(
        vault.notifications.map((n) => `${n.accountId}::${n.emailId}`),
      );
      for (const msg of newMessages) {
        if (msg.isRead) continue;
        const dedupeKey = `${account.id}::${msg.id}`;
        if (existingNotifKeys.has(dedupeKey)) continue;

        const notif: NotificationRecord = {
          id: crypto.randomUUID(),
          accountId: account.id,
          accountEmail: account.email,
          provider: account.provider,
          emailId: msg.id,
          senderName: msg.senderName,
          subject: msg.subject,
          preview: msg.preview,
          receivedAt: msg.receivedAt,
          deliveredAt: new Date().toISOString(),
          isRead: false,
          isVerification: Boolean(msg.verificationCode),
          isSecurityAlert: msg.isSecurityAlert,
        };
        createdNotifications.push(notif);
        vault.notifications.unshift(notif);
      }
    }

    account.status = 'connected';
    account.unreadCount = result.unreadCount;
    account.totalSynced = vault.messages.filter(
      (m) => m.accountId === account.id,
    ).length;
    account.lastSyncAt = new Date().toISOString();
    account.lastError = null;

    const logEntry: SyncLogEntry = {
      id: crypto.randomUUID(),
      accountId: account.id,
      accountEmail: account.email,
      provider: account.provider,
      status: 'success',
      newMessages: newMessages.length,
      durationMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    };
    vault.syncLogs.unshift(logEntry);

    pruneVault(vault);
    persistVaultToDisk();

    if (createdNotifications.length > 0) {
      emitSessionEvent(sessionId, 'new_notifications', {
        notifications: createdNotifications,
      });
    }
    emitSessionEvent(sessionId, 'sync_update', {
      account: toPublicAccount(account),
      newMessagesCount: newMessages.length,
    });

    return { newNotifications: createdNotifications };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Synchronization failed';
    if (account.status !== 'token_expired') {
      account.status = 'error';
    }
    account.lastError = message;

    const logEntry: SyncLogEntry = {
      id: crypto.randomUUID(),
      accountId: account.id,
      accountEmail: account.email,
      provider: account.provider,
      status: 'error',
      newMessages: 0,
      durationMs: Date.now() - startedAt,
      error: message,
      timestamp: new Date().toISOString(),
    };
    vault.syncLogs.unshift(logEntry);

    pruneVault(vault);
    persistVaultToDisk();

    emitSessionEvent(sessionId, 'sync_update', {
      account: toPublicAccount(account),
      error: message,
    });

    return { newNotifications: [] };
  }
}

export async function syncAllSessionAccounts(
  sessionId: string,
  concurrency = 5,
): Promise<{ syncedCount: number; newNotificationsCount: number }> {
  const vault = getOrCreateVault(sessionId);
  const accountIds = vault.accounts
    .filter((a) => a.status !== 'disconnected')
    .map((a) => a.id);

  let syncedCount = 0;
  let newNotificationsCount = 0;

  for (let i = 0; i < accountIds.length; i += concurrency) {
    const batch = accountIds.slice(i, i + concurrency);
    const results = await Promise.allSettled(
      batch.map((id) =>
        syncSingleAccount(sessionId, id, { emitNotifications: true }),
      ),
    );
    for (const r of results) {
      syncedCount += 1;
      if (r.status === 'fulfilled') {
        newNotificationsCount += r.value.newNotifications.length;
      }
    }
  }

  return { syncedCount, newNotificationsCount };
}

export function startBackgroundSyncLoop() {
  if (globalSse.__aemSyncTimerStarted) return;
  globalSse.__aemSyncTimerStarted = true;

  const lastRunBySession = new Map<string, number>();

  setInterval(async () => {
    const sessionIds = getAllSessionIds();
    const now = Date.now();
    for (const sessionId of sessionIds) {
      const vault = getOrCreateVault(sessionId);
      if (vault.accounts.length === 0) continue;
      const intervalMs = Math.max(15, vault.settings.syncIntervalSeconds) * 1000;
      const last = lastRunBySession.get(sessionId) ?? 0;
      if (now - last < intervalMs) continue;
      lastRunBySession.set(sessionId, now);
      await syncAllSessionAccounts(sessionId).catch((err) => {
        console.error('Background sync error:', err);
      });
    }
  }, 15_000);
}
