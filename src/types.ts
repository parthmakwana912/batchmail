export interface Recipient {
  id: string;
  name: string;
  email: string;
  extra: Record<string, string>;
  valid: boolean;
  validationError?: string;
  selected: boolean;
}

export interface ParsedCsvData {
  headers: string[];
  rows: Record<string, string>[];
  fileName: string;
  sheetNames?: string[];
  activeSheet?: string;
  sheetMatrices?: Record<string, string[][]>;
}

export interface ColumnMapping {
  nameColumn: string;
  emailColumn: string;
}

export interface EmailTemplate {
  id: string;
  title: string;
  subject: string;
  body: string;
  format: 'plain' | 'html';
  fallbackName: string;
  updatedAt: string;
}

export type DeliveryStatus =
  | 'pending'
  | 'sending'
  | 'sent'
  | 'dry-run-ok'
  | 'failed'
  | 'skipped';

export interface DeliveryLogEntry {
  recipientId: string;
  name: string;
  email: string;
  status: DeliveryStatus;
  sentAt?: string;
  messageId?: string;
  error?: string;
  previewSubject?: string;
  previewBody?: string;
  payloadBytes?: number;
}

export type AppTab = 'recipients' | 'compose' | 'send' | 'templates';

export interface GmailUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export interface EmailAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  base64Data: string;
}

export type ScheduledCampaignStatus =
  | 'scheduled'
  | 'dispatching'
  | 'completed'
  | 'missed'
  | 'auth-required';

export type ScheduledDispatchMode = 'browser' | 'cloud';

export interface ScheduledCampaign {
  id: string;
  scheduledAt: number;
  createdAt: number;
  senderEmail: string;
  subject: string;
  body: string;
  format: 'plain' | 'html';
  fallbackName: string;
  replyTo: string;
  delayMs: number;
  recipients: Recipient[];
  attachments: EmailAttachment[];
  recipientCount?: number;
  attachmentCount?: number;
  status: ScheduledCampaignStatus;
  statusNote?: string;
  dispatchMode?: ScheduledDispatchMode;
  sentCount?: number;
  failedCount?: number;
  completedAt?: number;
  lastError?: string;
  outcomeNotified?: boolean;
}

export interface CloudSchedulerConfig {
  webAppUrl: string;
  secret: string;
  connectedEmail: string;
  remainingQuota: number;
  connectedAt: number;
  lastSyncedAt?: number;
}

