import type { CloudSchedulerConfig, EmailAttachment } from '../types';

// Legacy localStorage keys kept strictly for one-time migration into Firestore + immediate wipe
const LEGACY_CLOUD_CONFIG_STORAGE_KEY = 'dispatch_cloud_scheduler_v1';
const CLOUD_CONFIG_MAP_STORAGE_KEY = 'dispatch_cloud_scheduler_accounts_v2';
const CLOUD_SECRET_DRAFT_KEY = 'dispatch_cloud_secret_draft_v1';

// In-memory only draft secret (never persisted to localStorage/sessionStorage)
let inMemoryDraftSecret: string | null = null;

const APPS_SCRIPT_URL_PATTERN =
  /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

export interface CloudPreparedMessage {
  to: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
}

export interface CloudScheduleJobPayload {
  id: string;
  scheduledAt: number;
  subject: string;
  delayMs: number;
  replyTo: string;
  fromName: string;
  attachments: Array<{
    name: string;
    mimeType: string;
    base64Data: string;
  }>;
  messages: CloudPreparedMessage[];
}

export interface CloudPingResult {
  email: string;
  remainingQuota: number;
  version: string;
}

export interface CloudJobRemoteStatus {
  id: string;
  scheduledAt: number;
  status: 'scheduled' | 'dispatching' | 'completed';
  totalCount: number;
  sentCount: number;
  failedCount: number;
  completedAt?: number;
  lastError?: string;
}

export interface CloudStatusResult {
  email: string;
  remainingQuota: number;
  jobs: CloudJobRemoteStatus[];
}

function normalizeEmailKey(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function generateCloudSecret(): string {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Secure random number generation is required to create a Cloud Auto-Send secret.');
  }
  const bytes = new Uint8Array(24); // 192 bits of cryptographic entropy
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getOrCreateDraftSecret(): string {
  if (inMemoryDraftSecret && inMemoryDraftSecret.length >= 32) {
    return inMemoryDraftSecret;
  }
  inMemoryDraftSecret = generateCloudSecret();
  return inMemoryDraftSecret;
}

export function resetDraftSecret(): void {
  inMemoryDraftSecret = null;
}

/**
 * One-time read-and-wipe migration for accounts that previously stored an Apps Script
 * relay in localStorage before Cloud Firestore sync was enabled.
 */
export function popLegacyLocalCloudConfig(
  accountEmail?: string | null
): CloudSchedulerConfig | null {
  const key = normalizeEmailKey(accountEmail);
  if (!key || typeof localStorage === 'undefined') return null;

  let matched: CloudSchedulerConfig | null = null;
  try {
    const rawMap = localStorage.getItem(CLOUD_CONFIG_MAP_STORAGE_KEY);
    if (rawMap) {
      const parsed = JSON.parse(rawMap) as Record<string, CloudSchedulerConfig>;
      if (parsed && typeof parsed === 'object') {
        const entry = parsed[key];
        if (
          entry &&
          typeof entry.webAppUrl === 'string' &&
          typeof entry.secret === 'string' &&
          isValidAppsScriptUrl(entry.webAppUrl)
        ) {
          matched = entry;
        }
        delete parsed[key];
        if (Object.keys(parsed).length === 0) {
          localStorage.removeItem(CLOUD_CONFIG_MAP_STORAGE_KEY);
        } else {
          localStorage.setItem(CLOUD_CONFIG_MAP_STORAGE_KEY, JSON.stringify(parsed));
        }
      }
    }

    const legacyRaw = localStorage.getItem(LEGACY_CLOUD_CONFIG_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as CloudSchedulerConfig;
      const legacyKey = normalizeEmailKey(legacy?.connectedEmail);
      if (
        !matched &&
        legacyKey === key &&
        legacy &&
        typeof legacy.webAppUrl === 'string' &&
        typeof legacy.secret === 'string' &&
        isValidAppsScriptUrl(legacy.webAppUrl)
      ) {
        matched = legacy;
      }
      localStorage.removeItem(LEGACY_CLOUD_CONFIG_STORAGE_KEY);
    }

    localStorage.removeItem(CLOUD_SECRET_DRAFT_KEY);
  } catch {
    // Ignore storage read errors
  }

  return matched;
}

/**
 * Ensures zero Cloud Auto-Send credentials remain in browser localStorage.
 */
export function wipeAllLocalCloudSecrets(): void {
  inMemoryDraftSecret = null;
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LEGACY_CLOUD_CONFIG_STORAGE_KEY);
    localStorage.removeItem(CLOUD_CONFIG_MAP_STORAGE_KEY);
    localStorage.removeItem(CLOUD_SECRET_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function normalizeAppsScriptUrl(raw: string): string {
  return raw.trim().replace(/\?.*$/, '');
}

export function isValidAppsScriptUrl(url: string): boolean {
  return APPS_SCRIPT_URL_PATTERN.test(normalizeAppsScriptUrl(url));
}

export function serializeAttachmentsForCloud(
  attachments: EmailAttachment[]
): CloudScheduleJobPayload['attachments'] {
  return attachments.map((att) => ({
    name: att.name,
    mimeType: att.mimeType || 'application/octet-stream',
    base64Data: att.base64Data,
  }));
}

async function postToCloudRelay<T>(
  webAppUrl: string,
  payload: Record<string, unknown>
): Promise<T> {
  const cleanUrl = normalizeAppsScriptUrl(webAppUrl);
  if (!isValidAppsScriptUrl(cleanUrl)) {
    throw new Error(
      'Enter a valid Google Apps Script Web App URL ending in /exec (from Deploy → Web app).'
    );
  }

  let response: Response;
  try {
    // Use text/plain so the browser skips CORS OPTIONS preflight (Apps Script returns ACAO: * on redirect)
    response = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });
  } catch {
    throw new Error(
      'Could not reach your Apps Script Web App. In Deploy → Manage deployments, make sure "Who has access" is set to "Anyone".'
    );
  }

  const text = await response.text();
  let parsed: { ok?: boolean; error?: string } & Record<string, unknown>;
  try {
    parsed = JSON.parse(text);
  } catch {
    if (/accounts\.google\.com|ServiceLogin|<html/i.test(text)) {
      throw new Error(
        'Google returned a login page instead of JSON. In Apps Script, set "Execute as: Me" and "Who has access: Anyone", then deploy a new version.'
      );
    }
    throw new Error(`Unexpected response from Apps Script (HTTP ${response.status}).`);
  }

  if (!parsed.ok) {
    throw new Error(parsed.error || 'Apps Script rejected the request.');
  }

  return parsed as unknown as T;
}

export async function pingCloudScheduler(
  webAppUrl: string,
  secret: string
): Promise<CloudPingResult> {
  return postToCloudRelay<CloudPingResult>(webAppUrl, {
    action: 'ping',
    secret,
  });
}

export async function scheduleOnCloud(
  config: CloudSchedulerConfig,
  job: CloudScheduleJobPayload
): Promise<{ jobId: string; scheduledAt: number; remainingQuota: number }> {
  return postToCloudRelay(config.webAppUrl, {
    action: 'schedule',
    secret: config.secret,
    job,
  });
}

export async function rescheduleOnCloud(
  config: CloudSchedulerConfig,
  jobId: string,
  scheduledAt: number
): Promise<{ jobId: string; scheduledAt: number }> {
  return postToCloudRelay(config.webAppUrl, {
    action: 'reschedule',
    secret: config.secret,
    jobId,
    scheduledAt,
  });
}

export async function cancelOnCloud(
  config: CloudSchedulerConfig,
  jobId: string
): Promise<{ jobId: string }> {
  return postToCloudRelay(config.webAppUrl, {
    action: 'cancel',
    secret: config.secret,
    jobId,
  });
}

export async function sendCloudJobNow(
  config: CloudSchedulerConfig,
  jobId: string
): Promise<{ jobId: string; job?: CloudJobRemoteStatus }> {
  return postToCloudRelay(config.webAppUrl, {
    action: 'sendNow',
    secret: config.secret,
    jobId,
  });
}

export async function fetchCloudStatuses(
  config: CloudSchedulerConfig
): Promise<CloudStatusResult> {
  return postToCloudRelay<CloudStatusResult>(config.webAppUrl, {
    action: 'status',
    secret: config.secret,
  });
}

export function generateAppsScriptManifest(): string {
  return JSON.stringify(
    {
      timeZone: 'Etc/GMT',
      dependencies: {
        enabledAdvancedServices: [
          {
            userSymbol: 'Drive',
            version: 'v3',
            serviceId: 'drive',
          },
        ],
      },
      exceptionLogging: 'STACKDRIVER',
      runtimeVersion: 'V8',
      webapp: {
        executeAs: 'USER_DEPLOYING',
        access: 'ANYONE_ANONYMOUS',
      },
      oauthScopes: [
        'https://www.googleapis.com/auth/script.send_mail',
        'https://www.googleapis.com/auth/script.scriptapp',
        'https://www.googleapis.com/auth/script.external_request',
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/userinfo.email',
      ],
    },
    null,
    2
  );
}

export function generateAppsScriptSource(secret: string): string {
  return `/**
 * BatchMail Personal Cloud Auto-Send Relay (v1.2 — Strict Least-Privilege)
 * Runs inside YOUR own Google account on Google's cloud servers.
 * Dispatches scheduled emails from your Gmail even when your computer is off.
 *
 * Security Guarantees (enforced by Google's OAuth scopes in appsscript.json):
 *   1. Gmail: Send-only MailApp (script.send_mail) — CANNOT read, edit, or
 *      delete any email in your Inbox, Starred, Drafts, or Sent.
 *   2. Drive: Per-file drive.file scope ONLY — CANNOT see, read, edit, or
 *      delete any existing files or folders in your Google Drive. Only accesses
 *      the temporary "batchmail-*.json" queue files created by this script.
 *
 * Setup (one time):
 *   1. Paste this file into Code.gs at https://script.google.com
 *   2. Open Project Settings (gear icon) -> check "Show appsscript.json manifest file"
 *   3. Replace appsscript.json with the locked manifest from BatchMail
 *   4. Deploy -> New deployment -> Web app (Execute as: Me | Access: Anyone)
 */

const BATCHMAIL_SECRET = '${secret}';
const QUEUE_FOLDER_NAME = 'BatchMail Cloud Queue';
const FOLDER_ID_KEY = 'bm_queue_folder_id';
const JOB_PREFIX = 'bm_job_';
const FILE_NAME_PREFIX = 'batchmail-';
const HANDLER_FN = 'dispatchBatchMailQueue';

function doGet() {
  return jsonOut_({
    ok: true,
    service: 'BatchMail Cloud Auto-Send Relay',
    version: '1.3',
  });
}

function timingSafeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  let diff = a.length ^ b.length;
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function sanitizeHeader_(val) {
  return String(val || '').replace(/[\\r\\n]+/g, ' ').trim();
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut_({ ok: false, error: 'Empty request body.' });
    }
    const req = JSON.parse(e.postData.contents);
    if (!req || !timingSafeEqual_(req.secret, BATCHMAIL_SECRET)) {
      return jsonOut_({
        ok: false,
        error: 'Invalid security token. Re-copy Code.gs from BatchMail and deploy a new version.',
      });
    }

    const action = req.action;

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        email: Session.getEffectiveUser().getEmail(),
        remainingQuota: MailApp.getRemainingDailyQuota(),
        version: '1.3',
      });
    }

    if (action === 'schedule') {
      const job = req.job;
      if (
        !job ||
        typeof job.id !== 'string' ||
        !/^[a-zA-Z0-9_-]{4,100}$/.test(job.id) ||
        !Array.isArray(job.messages) ||
        job.messages.length === 0 ||
        job.messages.length > 500
      ) {
        return jsonOut_({ ok: false, error: 'Invalid campaign payload.' });
      }
      if (Array.isArray(job.attachments) && job.attachments.length > 15) {
        return jsonOut_({ ok: false, error: 'Too many attachments in campaign payload.' });
      }
      const fileName = FILE_NAME_PREFIX + String(job.id).replace(/[^a-zA-Z0-9_-]/g, '') + '.json';
      const fileId = createOwnQueueFile_(fileName, JSON.stringify(job));
      const meta = {
        id: job.id,
        scheduledAt: Number(job.scheduledAt),
        status: 'scheduled',
        fileId: fileId,
        fileName: fileName,
        totalCount: job.messages.length,
        sentCount: 0,
        failedCount: 0,
        cursor: 0,
      };
      PropertiesService.getScriptProperties().setProperty(JOB_PREFIX + job.id, JSON.stringify(meta));
      syncTriggers_();
      return jsonOut_({
        ok: true,
        jobId: job.id,
        scheduledAt: meta.scheduledAt,
        remainingQuota: MailApp.getRemainingDailyQuota(),
      });
    }

    if (action === 'reschedule') {
      const props = PropertiesService.getScriptProperties();
      const raw = props.getProperty(JOB_PREFIX + req.jobId);
      if (!raw) return jsonOut_({ ok: false, error: 'Scheduled campaign not found on Google Cloud.' });
      const meta = JSON.parse(raw);
      if (meta.status === 'completed') {
        return jsonOut_({ ok: false, error: 'Campaign already completed.' });
      }
      meta.scheduledAt = Number(req.scheduledAt);
      meta.status = 'scheduled';
      props.setProperty(JOB_PREFIX + req.jobId, JSON.stringify(meta));
      syncTriggers_();
      return jsonOut_({ ok: true, jobId: req.jobId, scheduledAt: meta.scheduledAt });
    }

    if (action === 'cancel') {
      const props = PropertiesService.getScriptProperties();
      const raw = props.getProperty(JOB_PREFIX + req.jobId);
      if (raw) {
        const meta = JSON.parse(raw);
        deleteOwnQueueFile_(meta.fileId);
        props.deleteProperty(JOB_PREFIX + req.jobId);
        syncTriggers_();
      }
      return jsonOut_({ ok: true, jobId: req.jobId });
    }

    if (action === 'sendNow') {
      const props = PropertiesService.getScriptProperties();
      const raw = props.getProperty(JOB_PREFIX + req.jobId);
      if (!raw) return jsonOut_({ ok: false, error: 'Scheduled campaign not found on Google Cloud.' });
      const meta = JSON.parse(raw);
      meta.scheduledAt = Date.now() - 1000;
      meta.status = 'scheduled';
      props.setProperty(JOB_PREFIX + req.jobId, JSON.stringify(meta));
      dispatchBatchMailQueue();
      const updatedRaw = props.getProperty(JOB_PREFIX + req.jobId);
      return jsonOut_({
        ok: true,
        jobId: req.jobId,
        job: updatedRaw ? sanitizeMeta_(JSON.parse(updatedRaw)) : undefined,
      });
    }

    if (action === 'status') {
      const jobs = getAllJobMetas_().map(sanitizeMeta_);
      return jsonOut_({
        ok: true,
        email: Session.getEffectiveUser().getEmail(),
        remainingQuota: MailApp.getRemainingDailyQuota(),
        jobs: jobs,
      });
    }

    return jsonOut_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function dispatchBatchMailQueue() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return;

  const startedAt = Date.now();
  const TIME_BUDGET_MS = 260000; // 4m 20s safe budget before Apps Script 6m limit

  try {
    const props = PropertiesService.getScriptProperties();
    const now = Date.now();
    const metas = getAllJobMetas_()
      .filter(function (m) {
        return (m.status === 'scheduled' && m.scheduledAt <= now + 90000) || m.status === 'dispatching';
      })
      .sort(function (a, b) {
        return a.scheduledAt - b.scheduledAt;
      });

    for (let j = 0; j < metas.length; j++) {
      const meta = metas[j];
      let payload;
      try {
        payload = JSON.parse(readOwnQueueFile_(meta.fileId));
      } catch (readErr) {
        meta.status = 'completed';
        meta.completedAt = Date.now();
        meta.lastError = 'Queue payload file could not be read: ' + (readErr && readErr.message ? readErr.message : String(readErr));
        props.setProperty(JOB_PREFIX + meta.id, JSON.stringify(meta));
        continue;
      }

      meta.status = 'dispatching';
      props.setProperty(JOB_PREFIX + meta.id, JSON.stringify(meta));

      const blobs = (payload.attachments || []).map(function (att) {
        return Utilities.newBlob(
          Utilities.base64Decode(att.base64Data),
          att.mimeType || 'application/octet-stream',
          att.name || 'attachment'
        );
      });

      const messages = payload.messages || [];
      const delayMs = Math.min(Math.max(Number(payload.delayMs) || 1000, 250), 5000);
      let cursor = Number(meta.cursor) || 0;
      let pausedForTimeBudget = false;

      for (let i = cursor; i < messages.length; i++) {
        if (Date.now() - startedAt > TIME_BUDGET_MS) {
          meta.cursor = i;
          meta.status = 'dispatching';
          props.setProperty(JOB_PREFIX + meta.id, JSON.stringify(meta));
          pausedForTimeBudget = true;
          break;
        }

        const msg = messages[i];
        try {
          const recipientEmail = sanitizeHeader_(msg.to);
          if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(recipientEmail)) {
            throw new Error('Invalid recipient email address.');
          }
          const opts = {};
          if (msg.htmlBody) opts.htmlBody = msg.htmlBody;
          if (payload.replyTo) opts.replyTo = sanitizeHeader_(payload.replyTo);
          if (payload.fromName) opts.name = sanitizeHeader_(payload.fromName);
          if (blobs.length > 0) opts.attachments = blobs;

          MailApp.sendEmail(
            recipientEmail,
            sanitizeHeader_(msg.subject) || '(No subject)',
            msg.textBody || ' ',
            opts
          );
          meta.sentCount = (meta.sentCount || 0) + 1;
        } catch (sendErr) {
          meta.failedCount = (meta.failedCount || 0) + 1;
          meta.lastError = sendErr && sendErr.message ? sendErr.message : String(sendErr);
        }

        meta.cursor = i + 1;
        if (i < messages.length - 1) {
          Utilities.sleep(delayMs);
        }
      }

      if (pausedForTimeBudget) {
        break;
      }

      meta.status = 'completed';
      meta.completedAt = Date.now();
      props.setProperty(JOB_PREFIX + meta.id, JSON.stringify(meta));
      deleteOwnQueueFile_(meta.fileId);
    }

    syncTriggers_();
  } finally {
    lock.releaseLock();
  }
}

function syncTriggers_() {
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === HANDLER_FN) {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  const pending = getAllJobMetas_()
    .filter(function (m) {
      return m.status === 'scheduled' || m.status === 'dispatching';
    })
    .sort(function (a, b) {
      return a.scheduledAt - b.scheduledAt;
    });

  if (pending.length === 0) return;

  const next = pending[0];
  const minRunAt = Date.now() + 65000;
  const runAt = next.status === 'dispatching' ? minRunAt : Math.max(next.scheduledAt, minRunAt);
  ScriptApp.newTrigger(HANDLER_FN).timeBased().at(new Date(runAt)).create();
}

// --- Restricted Drive v3 helpers (drive.file scope ONLY; cannot touch any other Drive files) ---

function driveHeaders_() {
  return {
    Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
  };
}

function assertDriveOk_(res, actionLabel) {
  const code = res.getResponseCode();
  if (code >= 200 && code < 300) return;
  const body = res.getContentText();
  if (code === 401 || code === 403) {
    throw new Error(
      'Drive permission missing for ' +
        actionLabel +
        '. In Apps Script -> Project Settings, enable appsscript.json, paste the locked manifest from BatchMail, and deploy a new version.'
    );
  }
  throw new Error('Drive ' + actionLabel + ' failed (HTTP ' + code + '): ' + body);
}

function getOrCreateOwnQueueFolderId_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty(FOLDER_ID_KEY);
  if (savedId) {
    const check = UrlFetchApp.fetch(
      'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(savedId) + '?fields=id,trashed',
      {
        method: 'get',
        headers: driveHeaders_(),
        muteHttpExceptions: true,
      }
    );
    if (check.getResponseCode() === 200) {
      const info = JSON.parse(check.getContentText());
      if (info && info.id && !info.trashed) return info.id;
    }
  }

  const createRes = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: driveHeaders_(),
    payload: JSON.stringify({
      name: QUEUE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
    muteHttpExceptions: true,
  });
  assertDriveOk_(createRes, 'folder creation');
  const created = JSON.parse(createRes.getContentText());
  props.setProperty(FOLDER_ID_KEY, created.id);
  return created.id;
}

function createOwnQueueFile_(fileName, jsonContent) {
  const folderId = getOrCreateOwnQueueFolderId_();
  const boundary = 'bm_rel_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/json',
  };
  const multipartBody =
    '--' + boundary + '\\r\\n' +
    'Content-Type: application/json; charset=UTF-8\\r\\n\\r\\n' +
    JSON.stringify(metadata) + '\\r\\n' +
    '--' + boundary + '\\r\\n' +
    'Content-Type: application/json; charset=UTF-8\\r\\n\\r\\n' +
    jsonContent + '\\r\\n' +
    '--' + boundary + '--';

  const res = UrlFetchApp.fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'post',
      contentType: 'multipart/related; boundary=' + boundary,
      headers: driveHeaders_(),
      payload: multipartBody,
      muteHttpExceptions: true,
    }
  );
  assertDriveOk_(res, 'queue file save');
  return JSON.parse(res.getContentText()).id;
}

function readOwnQueueFile_(fileId) {
  const res = UrlFetchApp.fetch(
    'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media',
    {
      method: 'get',
      headers: driveHeaders_(),
      muteHttpExceptions: true,
    }
  );
  assertDriveOk_(res, 'queue file read');
  return res.getContentText();
}

function deleteOwnQueueFile_(fileId) {
  if (!fileId) return;
  try {
    // Double-check filename prefix before deleting so ONLY BatchMail's own temp queue JSON can ever be deleted
    const metaRes = UrlFetchApp.fetch(
      'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?fields=id,name',
      {
        method: 'get',
        headers: driveHeaders_(),
        muteHttpExceptions: true,
      }
    );
    if (metaRes.getResponseCode() !== 200) return;
    const meta = JSON.parse(metaRes.getContentText());
    if (!meta || !meta.name || meta.name.indexOf(FILE_NAME_PREFIX) !== 0 || meta.name.slice(-5) !== '.json') {
      return;
    }
    UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId), {
      method: 'delete',
      headers: driveHeaders_(),
      muteHttpExceptions: true,
    });
  } catch (e) {
    // Already removed
  }
}

function getAllJobMetas_() {
  const all = PropertiesService.getScriptProperties().getProperties();
  const list = [];
  for (const key in all) {
    if (key.indexOf(JOB_PREFIX) === 0) {
      try {
        list.push(JSON.parse(all[key]));
      } catch (e) {
        // Ignore malformed entry
      }
    }
  }
  return list;
}

function sanitizeMeta_(meta) {
  return {
    id: meta.id,
    scheduledAt: meta.scheduledAt,
    status: meta.status,
    totalCount: meta.totalCount || 0,
    sentCount: meta.sentCount || 0,
    failedCount: meta.failedCount || 0,
    completedAt: meta.completedAt,
    lastError: meta.lastError,
  };
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
}
