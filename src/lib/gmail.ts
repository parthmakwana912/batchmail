import type { EmailAttachment } from '../types';
import { sanitizeEmailHtml, stripHtmlToText } from './html';

export class GmailApiError extends Error {
  status: number;
  reason?: string;
  isAuthExpired: boolean;
  isRateLimited: boolean;

  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'GmailApiError';
    this.status = status;
    this.reason = reason;
    this.isAuthExpired = status === 401;
    this.isRateLimited =
      status === 429 ||
      (status === 403 &&
        Boolean(
          reason &&
            /rateLimit|quota|dailyLimit|userRateLimit/i.test(reason)
        )) ||
      /rate limit|quota exceeded|too many requests|sending limit/i.test(message);
  }
}

export const PERSONAL_GMAIL_DAILY_LIMIT = 500;
export const WORKSPACE_GMAIL_DAILY_LIMIT = 2000;
export const MAX_TOTAL_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB binary (~20 MB after base64)
const SAFE_PAYLOAD_BYTE_LIMIT = 24 * 1024 * 1024; // 24 MB encoded payload (Gmail cap is 25 MB)
const SEND_HISTORY_KEY = 'dispatch_send_timestamps_v1';

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isPersonalGmailAddress(email?: string | null): boolean {
  if (!email) return true;
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  return domain === 'gmail.com' || domain === 'googlemail.com';
}

export function getDailyLimitForEmail(email?: string | null): number {
  return isPersonalGmailAddress(email)
    ? PERSONAL_GMAIL_DAILY_LIMIT
    : WORKSPACE_GMAIL_DAILY_LIMIT;
}

export function getSentCountLast24h(email?: string | null): number {
  if (!email || typeof localStorage === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(SEND_HISTORY_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number[]>;
    const key = email.trim().toLowerCase();
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const recent = (map[key] ?? []).filter((ts) => ts > cutoff);
    return recent.length;
  } catch {
    return 0;
  }
}

export function recordSentTimestamp(email?: string | null): void {
  if (!email || typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(SEND_HISTORY_KEY);
    const map: Record<string, number[]> = raw ? JSON.parse(raw) : {};
    const key = email.trim().toLowerCase();
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const recent = (map[key] ?? []).filter((ts) => ts > cutoff);
    recent.push(Date.now());
    map[key] = recent;
    localStorage.setItem(SEND_HISTORY_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage issues gracefully
  }
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function wrapBase64(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  return clean.match(/.{1,76}/g)?.join('\r\n') ?? '';
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderWord(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  const bytes = new TextEncoder().encode(clean);
  return `=?UTF-8?B?${bytesToBase64(bytes)}?=`;
}

const SINGLE_EMAIL_REGEX = /^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[^\s@<>,;:"()]{2,}$/;

function formatAddressHeader(name: string, email: string): string {
  const cleanEmail = sanitizeHeaderValue(email).replace(/[<>]/g, '');
  const cleanName = sanitizeHeaderValue(name);
  if (!cleanName) return cleanEmail;

  const encodedName = encodeMimeHeaderWord(cleanName);
  if (encodedName.startsWith('=?UTF-8?B?')) {
    return `${encodedName} <${cleanEmail}>`;
  }
  const escapedName = encodedName.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escapedName}" <${cleanEmail}>`;
}

function sanitizeFilename(name: string): string {
  return sanitizeHeaderValue(name).replace(/["\\]/g, '_') || 'attachment';
}

function sanitizeMimeType(mimeType: string): string {
  const clean = sanitizeHeaderValue(mimeType);
  return /^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(clean)
    ? clean
    : 'application/octet-stream';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatHtmlBody(body: string): string {
  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(body);
  const innerHtml = looksLikeHtml
    ? sanitizeEmailHtml(body)
    : body
        .split(/\r?\n\r?\n/)
        .map(
          (block) =>
            `<p style="margin:0 0 14px 0;line-height:1.6;">${escapeHtml(block).replace(/\r?\n/g, '<br />')}</p>`
        )
        .join('');

  return `<!doctype html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:14.5px;line-height:1.65;color:#18181b;margin:0;padding:0;">${innerHtml}</body></html>`;
}

export interface SendGmailParams {
  accessToken: string;
  toEmail: string;
  toName?: string;
  fromEmail?: string | null;
  fromName?: string | null;
  replyTo?: string;
  subject: string;
  body: string;
  format: 'plain' | 'html';
  attachments?: EmailAttachment[];
}

export interface SendGmailResult {
  id: string;
  threadId: string;
}

export interface DryRunValidationResult {
  ok: boolean;
  payloadBytes: number;
  issues: string[];
  rawMime: string;
}

export function buildRawMimeMessage(params: Omit<SendGmailParams, 'accessToken'>): string {
  const headers: string[] = [];

  if (params.fromEmail) {
    headers.push(`From: ${formatAddressHeader(params.fromName || '', params.fromEmail)}`);
  }

  headers.push(`To: ${formatAddressHeader(params.toName || '', params.toEmail)}`);

  if (params.replyTo && params.replyTo.trim()) {
    const cleanReplyTo = sanitizeHeaderValue(params.replyTo);
    if (SINGLE_EMAIL_REGEX.test(cleanReplyTo)) {
      headers.push(`Reply-To: ${cleanReplyTo}`);
    }
  }

  headers.push(`Subject: ${encodeMimeHeaderWord(params.subject)}`);
  headers.push('MIME-Version: 1.0');

  const contentType =
    params.format === 'html'
      ? 'text/html; charset="UTF-8"'
      : 'text/plain; charset="UTF-8"';
  const content = params.format === 'html' ? formatHtmlBody(params.body) : params.body;
  const wrappedBody = wrapBase64(bytesToBase64(new TextEncoder().encode(content)));

  const attachments = params.attachments ?? [];

  if (attachments.length === 0) {
    headers.push(`Content-Type: ${contentType}`);
    headers.push('Content-Transfer-Encoding: base64');
    return `${headers.join('\r\n')}\r\n\r\n${wrappedBody}`;
  }

  const boundary = `batchmail_mixed_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);

  const parts: string[] = [];

  // Part 1: Email body
  parts.push(
    [
      `--${boundary}`,
      `Content-Type: ${contentType}`,
      'Content-Transfer-Encoding: base64',
      '',
      wrappedBody,
    ].join('\r\n')
  );

  // Parts 2..N: Fixed attachments
  for (const att of attachments) {
    const safeMime = sanitizeMimeType(att.mimeType);
    const safeName = sanitizeFilename(att.name);
    const encodedHeaderName = encodeMimeHeaderWord(safeName);
    const utf8EncodedName = encodeURIComponent(safeName);

    parts.push(
      [
        `--${boundary}`,
        `Content-Type: ${safeMime}; name="${encodedHeaderName}"`,
        `Content-Disposition: attachment; filename="${encodedHeaderName}"; filename*=UTF-8''${utf8EncodedName}`,
        'Content-Transfer-Encoding: base64',
        '',
        wrapBase64(att.base64Data),
      ].join('\r\n')
    );
  }

  parts.push(`--${boundary}--`);

  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
}

export function validateMimeDryRun(
  params: Omit<SendGmailParams, 'accessToken'>
): DryRunValidationResult {
  const issues: string[] = [];

  if (!params.toEmail.trim() || !SINGLE_EMAIL_REGEX.test(params.toEmail.trim())) {
    issues.push('Invalid or missing recipient email');
  }
  if (params.replyTo && params.replyTo.trim() && !SINGLE_EMAIL_REGEX.test(params.replyTo.trim())) {
    issues.push('Invalid Reply-To email address');
  }
  if (!params.subject.trim()) {
    issues.push('Empty subject line');
  }
  const visibleBody = params.format === 'html' ? stripHtmlToText(params.body) : params.body;
  if (!visibleBody.trim()) {
    issues.push('Empty message body');
  }

  const totalAttachmentBytes = (params.attachments ?? []).reduce((sum, a) => sum + a.size, 0);
  if (totalAttachmentBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
    issues.push(
      `Attachments exceed 15 MB limit (${formatFileSize(totalAttachmentBytes)})`
    );
  }

  const rawMime = buildRawMimeMessage(params);
  const rawEncoded = encodeBase64UrlUtf8(rawMime);
  const payloadBytes = new TextEncoder().encode(rawEncoded).length;

  const headerSection = rawMime.split('\r\n\r\n')[0] ?? '';
  const headerLines = headerSection.split('\r\n');
  const hasMalformedHeader = headerLines.some((line) => !/^[A-Za-z0-9-]+:\s.+/.test(line));
  if (hasMalformedHeader) {
    issues.push('Malformed RFC-2822 header detected');
  }

  if (payloadBytes > SAFE_PAYLOAD_BYTE_LIMIT) {
    issues.push(`Payload exceeds safe Gmail size limit (${formatFileSize(payloadBytes)})`);
  }

  return {
    ok: issues.length === 0,
    payloadBytes,
    issues,
    rawMime,
  };
}

export async function sendGmailMessage(params: SendGmailParams): Promise<SendGmailResult> {
  const rawMime = buildRawMimeMessage(params);
  const raw = encodeBase64UrlUtf8(rawMime);

  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!response.ok) {
    let errorMessage = `Gmail returned HTTP ${response.status}`;
    let reason: string | undefined;
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) {
        errorMessage = errJson.error.message;
      }
      if (Array.isArray(errJson?.error?.errors) && errJson.error.errors[0]?.reason) {
        reason = errJson.error.errors[0].reason;
      }
    } catch {
      // Keep fallback message
    }
    throw new GmailApiError(errorMessage, response.status, reason);
  }

  const data = await response.json();
  recordSentTimestamp(params.fromEmail);
  return {
    id: data.id ?? '',
    threadId: data.threadId ?? '',
  };
}
