import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { CloudSchedulerConfig, ScheduledCampaign, ScheduledCampaignStatus } from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isValidAppsScriptUrl, normalizeAppsScriptUrl } from './cloudScheduler';

const SETTINGS_DOC_ID = 'cloudScheduler';
const VALID_STATUSES = new Set<ScheduledCampaignStatus>([
  'scheduled',
  'dispatching',
  'completed',
  'missed',
  'auth-required',
]);

function clampInt(value: unknown, min: number, max: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : min;
  return Math.min(Math.max(num, min), max);
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.slice(0, maxLen);
}

function getSettingsDocRef(uid: string) {
  return doc(db, 'users', uid, 'settings', SETTINGS_DOC_ID);
}

function getCampaignDocRef(uid: string, campaignId: string) {
  return doc(db, 'users', uid, 'scheduledCampaigns', campaignId);
}

export async function loadAccountCloudConfig(
  uid: string
): Promise<CloudSchedulerConfig | null> {
  const path = `users/${uid}/settings/${SETTINGS_DOC_ID}`;
  try {
    const snap = await getDoc(getSettingsDocRef(uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    const webAppUrl = typeof data.webAppUrl === 'string' ? normalizeAppsScriptUrl(data.webAppUrl) : '';
    const secret = typeof data.secret === 'string' ? data.secret.trim() : '';
    if (!webAppUrl || !secret || !isValidAppsScriptUrl(webAppUrl)) {
      return null;
    }
    return {
      webAppUrl,
      secret,
      connectedEmail: typeof data.connectedEmail === 'string' ? data.connectedEmail : '',
      remainingQuota: clampInt(data.remainingQuota, 0, 10000),
      connectedAt: clampInt(data.connectedAt, 1, Number.MAX_SAFE_INTEGER),
      lastSyncedAt: typeof data.lastSyncedAt === 'number' && data.lastSyncedAt > 0
        ? data.lastSyncedAt
        : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAccountCloudConfig(
  uid: string,
  config: CloudSchedulerConfig
): Promise<void> {
  const path = `users/${uid}/settings/${SETTINGS_DOC_ID}`;
  const cleanUrl = normalizeAppsScriptUrl(config.webAppUrl);
  const cleanSecret = config.secret.trim();
  const cleanEmail = config.connectedEmail.trim();
  if (!isValidAppsScriptUrl(cleanUrl) || cleanSecret.length < 16 || !cleanEmail) {
    return;
  }

  try {
    const ref = getSettingsDocRef(uid);
    const existingSnap = await getDoc(ref);
    const payloadBase = {
      webAppUrl: cleanUrl,
      secret: cleanSecret.slice(0, 128),
      connectedEmail: cleanEmail.slice(0, 320),
      remainingQuota: clampInt(config.remainingQuota, 0, 10000),
      connectedAt: clampInt(config.connectedAt || Date.now(), 1, Number.MAX_SAFE_INTEGER),
      lastSyncedAt: clampInt(config.lastSyncedAt ?? Date.now(), 0, Number.MAX_SAFE_INTEGER),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, payloadBase);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...payloadBase,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAccountCloudQuota(
  uid: string,
  connectedEmail: string,
  remainingQuota: number,
  lastSyncedAt: number
): Promise<void> {
  const path = `users/${uid}/settings/${SETTINGS_DOC_ID}`;
  try {
    const ref = getSettingsDocRef(uid);
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) return;
    await updateDoc(ref, {
      connectedEmail: connectedEmail.trim().slice(0, 320),
      remainingQuota: clampInt(remainingQuota, 0, 10000),
      lastSyncedAt: clampInt(lastSyncedAt, 0, Number.MAX_SAFE_INTEGER),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccountCloudConfig(uid: string): Promise<void> {
  const path = `users/${uid}/settings/${SETTINGS_DOC_ID}`;
  try {
    const ref = getSettingsDocRef(uid);
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) return;
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAccountScheduledCampaigns(
  uid: string
): Promise<ScheduledCampaign[]> {
  const path = `users/${uid}/scheduledCampaigns`;
  try {
    const q = query(
      collection(db, 'users', uid, 'scheduledCampaigns'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snapshot = await getDocs(q);
    const results: ScheduledCampaign[] = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const status: ScheduledCampaignStatus = VALID_STATUSES.has(
        data.status as ScheduledCampaignStatus
      )
        ? (data.status as ScheduledCampaignStatus)
        : 'scheduled';

      results.push({
        id: typeof data.id === 'string' ? data.id : docSnap.id,
        scheduledAt: clampInt(data.scheduledAt, 1, Number.MAX_SAFE_INTEGER),
        createdAt: clampInt(data.createdAtMs, 1, Number.MAX_SAFE_INTEGER),
        senderEmail: clampString(data.senderEmail, 320),
        subject: clampString(data.subject, 500),
        body: '',
        format: 'plain',
        fallbackName: 'there',
        replyTo: '',
        delayMs: 1500,
        recipients: [],
        attachments: [],
        recipientCount: clampInt(data.recipientCount, 0, 5000),
        attachmentCount: clampInt(data.attachmentCount, 0, 50),
        status,
        statusNote: clampString(data.statusNote, 500) || undefined,
        dispatchMode: 'cloud',
        sentCount: clampInt(data.sentCount, 0, 5000),
        failedCount: clampInt(data.failedCount, 0, 5000),
        completedAt:
          typeof data.completedAt === 'number' && data.completedAt > 0
            ? data.completedAt
            : undefined,
        lastError: clampString(data.lastError, 500) || undefined,
        outcomeNotified: Boolean(data.outcomeNotified),
      });
    });

    return results.sort((a, b) => a.scheduledAt - b.scheduledAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAccountScheduledCampaign(
  uid: string,
  job: ScheduledCampaign
): Promise<void> {
  if (job.dispatchMode !== 'cloud') return;
  const path = `users/${uid}/scheduledCampaigns/${job.id}`;
  try {
    const ref = getCampaignDocRef(uid, job.id);
    await setDoc(ref, {
      id: job.id,
      ownerId: uid,
      senderEmail: job.senderEmail.trim().slice(0, 320),
      subject: clampString(job.subject, 500),
      scheduledAt: clampInt(job.scheduledAt, 1, Number.MAX_SAFE_INTEGER),
      createdAtMs: clampInt(job.createdAt || Date.now(), 1, Number.MAX_SAFE_INTEGER),
      recipientCount: clampInt(job.recipientCount ?? job.recipients.length, 0, 5000),
      attachmentCount: clampInt(job.attachmentCount ?? job.attachments.length, 0, 50),
      dispatchMode: 'cloud',
      status: job.status,
      statusNote: clampString(job.statusNote ?? '', 500),
      sentCount: clampInt(job.sentCount ?? 0, 0, 5000),
      failedCount: clampInt(job.failedCount ?? 0, 0, 5000),
      completedAt: clampInt(job.completedAt ?? 0, 0, Number.MAX_SAFE_INTEGER),
      lastError: clampString(job.lastError ?? '', 500),
      outcomeNotified: Boolean(job.outcomeNotified),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function rescheduleAccountScheduledCampaign(
  uid: string,
  jobId: string,
  nextScheduledAt: number,
  statusNote: string
): Promise<void> {
  const path = `users/${uid}/scheduledCampaigns/${jobId}`;
  try {
    const ref = getCampaignDocRef(uid, jobId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    if (snap.data().status === 'completed') return;
    await updateDoc(ref, {
      scheduledAt: clampInt(nextScheduledAt, 1, Number.MAX_SAFE_INTEGER),
      status: 'scheduled',
      statusNote: clampString(statusNote, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncAccountScheduledCampaignStatus(
  uid: string,
  job: ScheduledCampaign
): Promise<void> {
  if (job.dispatchMode !== 'cloud') return;
  const path = `users/${uid}/scheduledCampaigns/${job.id}`;
  try {
    const ref = getCampaignDocRef(uid, job.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await createAccountScheduledCampaign(uid, job);
      return;
    }
    // Terminal state lock: never mutate already-completed records via status sync
    if (snap.data().status === 'completed') return;

    await updateDoc(ref, {
      scheduledAt: clampInt(job.scheduledAt, 1, Number.MAX_SAFE_INTEGER),
      status: job.status,
      statusNote: clampString(job.statusNote ?? '', 500),
      sentCount: clampInt(job.sentCount ?? 0, 0, 5000),
      failedCount: clampInt(job.failedCount ?? 0, 0, 5000),
      completedAt: clampInt(job.completedAt ?? 0, 0, Number.MAX_SAFE_INTEGER),
      lastError: clampString(job.lastError ?? '', 500),
      outcomeNotified: Boolean(job.outcomeNotified),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function acknowledgeAccountCampaignOutcome(
  uid: string,
  jobId: string
): Promise<void> {
  const path = `users/${uid}/scheduledCampaigns/${jobId}`;
  try {
    const ref = getCampaignDocRef(uid, jobId);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().outcomeNotified === true) return;
    await updateDoc(ref, {
      outcomeNotified: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccountScheduledCampaign(
  uid: string,
  jobId: string
): Promise<void> {
  const path = `users/${uid}/scheduledCampaigns/${jobId}`;
  try {
    const ref = getCampaignDocRef(uid, jobId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
