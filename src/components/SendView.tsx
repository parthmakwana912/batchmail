import { Fragment, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Download,
  FlaskConical,
  Loader2,
  Paperclip,
  Pencil,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Square,
  TestTube2,
  Trash2,
} from 'lucide-react';
import type {
  CloudSchedulerConfig,
  DeliveryLogEntry,
  EmailAttachment,
  GmailUser,
  Recipient,
  ScheduledCampaign,
} from '../types';
import { exportDeliveryReportCsv } from '../lib/csv';
import {
  formatFileSize,
  getDailyLimitForEmail,
  isPersonalGmailAddress,
} from '../lib/gmail';
import {
  combineLocalDateTime,
  formatCountdown,
  formatScheduledTimestamp,
  getLocalTimezoneLabel,
  getSchedulePresets,
  toDateInputValue,
  toTimeInputValue,
} from '../lib/schedule';
import { GoogleSignInButton } from './GoogleSignInButton';
import { GlassReveal, StaggerView } from './MotionPrimitives';
import { stripHtmlToText } from '../lib/html';
import { SanitizedHtmlPreview } from './SanitizedHtmlPreview';
import { TimeComboInput } from './TimeComboInput';

interface SendViewProps {
  user: GmailUser | null;
  isAuthenticating: boolean;
  authError: string | null;
  selectedRecipients: Recipient[];
  subject: string;
  body: string;
  format: 'plain' | 'html';
  attachments: EmailAttachment[];
  delayMs: number;
  sentLast24h: number;
  isSending: boolean;
  isDryRunLogs: boolean;
  logs: DeliveryLogEntry[];
  scheduledCampaigns: ScheduledCampaign[];
  cloudConfig: CloudSchedulerConfig | null;
  isCloudBusy: boolean;
  isSyncingCloud: boolean;
  cloudError: string | null;
  nowMs: number;
  onDelayChange: (ms: number) => void;
  onSignIn: () => void;
  onSwitchAccount: () => void;
  onOpenCloudSetup: () => void;
  onSyncCloudStatuses: () => void;
  onRunDryRun: () => void;
  onRequestTestSend: () => void;
  onRequestBulkSend: () => void;
  onRequestScheduleSend: (scheduledAt: number) => void;
  onCancelScheduled: (id: string) => void;
  onRescheduleCampaign: (id: string, nextScheduledAt: number) => void;
  onSendScheduledNow: (id: string) => void;
  onClearCompletedScheduled: () => void;
  onRequestRetryFailed: () => void;
  onStopSending: () => void;
  onResetLogs: () => void;
  onNavigateTab: (tab: 'recipients' | 'compose') => void;
}

function getDefaultScheduleValues() {
  const target = new Date(Date.now() + 15 * 60 * 1000);
  target.setSeconds(0, 0);
  return {
    date: toDateInputValue(target),
    time: toTimeInputValue(target),
  };
}

export function SendView({
  user,
  isAuthenticating,
  authError,
  selectedRecipients,
  subject,
  body,
  format,
  attachments,
  delayMs,
  sentLast24h,
  isSending,
  isDryRunLogs,
  logs,
  scheduledCampaigns,
  cloudConfig,
  isCloudBusy,
  isSyncingCloud,
  cloudError,
  nowMs,
  onDelayChange,
  onSignIn,
  onSwitchAccount,
  onOpenCloudSetup,
  onSyncCloudStatuses,
  onRunDryRun,
  onRequestTestSend,
  onRequestBulkSend,
  onRequestScheduleSend,
  onCancelScheduled,
  onRescheduleCampaign,
  onSendScheduledNow,
  onClearCompletedScheduled,
  onRequestRetryFailed,
  onStopSending,
  onResetLogs,
  onNavigateTab,
}: SendViewProps) {
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [dispatchTiming, setDispatchTiming] = useState<'now' | 'schedule'>('now');

  const initialSchedule = useMemo(() => getDefaultScheduleValues(), []);
  const [scheduleDate, setScheduleDate] = useState(initialSchedule.date);
  const [scheduleTime, setScheduleTime] = useState(initialSchedule.time);
  const [activePresetId, setActivePresetId] = useState<string | null>('15m');

  // Inline reschedule editor state for scheduled queue items
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const presets = useMemo(() => getSchedulePresets(), []);
  const tzLabel = useMemo(() => getLocalTimezoneLabel(), []);

  const scheduledTimestamp = combineLocalDateTime(scheduleDate, scheduleTime);
  const isScheduleInFuture = Boolean(scheduledTimestamp && scheduledTimestamp > nowMs + 30 * 1000);
  const isLongLeadSchedule = Boolean(
    scheduledTimestamp && scheduledTimestamp - nowMs > 50 * 60 * 1000
  );

  const dailyLimit = getDailyLimitForEmail(user?.email);
  const remainingDailyQuota = Math.max(0, dailyLimit - sentLast24h);
  const quotaRatio = Math.min(100, Math.round((sentLast24h / dailyLimit) * 100));
  const exceedsDailyLimit = selectedRecipients.length > remainingDailyQuota;

  const hasRecipients = selectedRecipients.length > 0;
  const hasSubject = subject.trim().length > 0;
  const hasBody =
    format === 'html' ? stripHtmlToText(body).trim().length > 0 : body.trim().length > 0;
  const canDryRun = hasRecipients && hasSubject && hasBody && !isSending;
  const canSend = Boolean(
    user && hasRecipients && hasSubject && hasBody && !exceedsDailyLimit && !isSending
  );
  const canSchedule = Boolean(
    user &&
      hasRecipients &&
      hasSubject &&
      hasBody &&
      !exceedsDailyLimit &&
      !isSending &&
      !isCloudBusy &&
      isScheduleInFuture
  );

  const sentCount = logs.filter((l) => l.status === 'sent').length;
  const dryRunOkCount = logs.filter((l) => l.status === 'dry-run-ok').length;
  const failedCount = logs.filter((l) => l.status === 'failed').length;
  const skippedCount = logs.filter((l) => l.status === 'skipped').length;
  const completedCount = sentCount + dryRunOkCount + failedCount + skippedCount;
  const totalInRun = logs.length;
  const progressPercent = totalInRun > 0 ? Math.round((completedCount / totalInRun) * 100) : 0;

  const totalAttachmentBytes = attachments.reduce((sum, a) => sum + a.size, 0);
  const armedScheduledCount = scheduledCampaigns.filter((c) => c.status === 'scheduled').length;
  const completedScheduledCount = scheduledCampaigns.filter((c) => c.status === 'completed').length;
  const hasCloudScheduledJobs = scheduledCampaigns.some((c) => c.dispatchMode === 'cloud');

  const applyPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    if (!found) return;
    const nextDate = found.getDate(new Date());
    setScheduleDate(toDateInputValue(nextDate));
    setScheduleTime(toTimeInputValue(nextDate));
    setActivePresetId(presetId);
  };

  const startRescheduling = (campaign: ScheduledCampaign) => {
    const baseMs =
      campaign.scheduledAt > Date.now() + 60 * 1000
        ? campaign.scheduledAt
        : Date.now() + 15 * 60 * 1000;
    const dt = new Date(baseMs);
    setEditingScheduleId(campaign.id);
    setEditDate(toDateInputValue(dt));
    setEditTime(toTimeInputValue(dt));
    setEditError(null);
  };

  const handleSaveReschedule = (id: string) => {
    const nextMs = combineLocalDateTime(editDate, editTime);
    if (!nextMs || nextMs <= Date.now() + 30 * 1000) {
      setEditError('Choose a date and time at least 1 minute in the future.');
      return;
    }
    onRescheduleCampaign(id, nextMs);
    setEditingScheduleId(null);
    setEditError(null);
  };

  return (
    <StaggerView className="space-y-6">
      {/* Field Guide 3-Card Fact Strip */}
      <GlassReveal>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="fg-box px-4 py-3.5">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--green-ink)]">
              Selected audience
            </div>
            <div className="mt-1 font-display text-[30px] font-black leading-none tracking-[-0.035em] text-[var(--ink)] tabular-nums">
              {selectedRecipients.length}
            </div>
            <div className="mt-1 text-xs text-[var(--mute)]">
              {selectedRecipients.length === 1 ? 'Valid recipient queued' : 'Valid recipients queued'}
            </div>
          </div>

          <div className="fg-box px-4 py-3.5">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--indigo-ink)]">
              Fixed attachments
            </div>
            <div className="mt-1 font-display text-[30px] font-black leading-none tracking-[-0.035em] text-[var(--ink)] tabular-nums">
              {attachments.length}
            </div>
            <div className="mt-1 text-xs text-[var(--mute)] tabular-nums">
              {attachments.length > 0
                ? `${formatFileSize(totalAttachmentBytes)} on every email`
                : 'No files attached'}
            </div>
          </div>

          <div className="fg-box px-4 py-3.5">
            <div
              className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
                exceedsDailyLimit ? 'text-[var(--red-ink)]' : 'text-[var(--mute)]'
              }`}
            >
              24h Gmail remaining
            </div>
            <div
              className={`mt-1 font-display text-[30px] font-black leading-none tracking-[-0.035em] tabular-nums ${
                exceedsDailyLimit ? 'text-[var(--red)]' : 'text-[var(--ink)]'
              }`}
            >
              {remainingDailyQuota}
            </div>
            <div className="mt-1 text-xs text-[var(--mute)] tabular-nums">
              of {dailyLimit} daily allowance
            </div>
          </div>
        </div>
      </GlassReveal>

      {/* Top 2-Column Readiness & Console Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Paper & Ink Pre-flight Checklist */}
        <GlassReveal className="lg:col-span-7">
          <section className="fg-box overflow-hidden">
            <div className="fg-subsurface flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-[var(--ink)] px-5 py-3.5">
              <h2 className="font-display text-[15px] font-extrabold text-[var(--ink)]">
                Pre-flight checklist
              </h2>
              {user && (
                <button
                  type="button"
                  disabled={isSending || isAuthenticating}
                  onClick={onSwitchAccount}
                  className="font-mono text-[11.5px] font-semibold text-[var(--green)] underline-offset-4 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Switch Gmail account
                </button>
              )}
            </div>

            <div className="divide-y divide-[var(--line)]">
              {/* Row 1: Sender Gmail */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="flex items-start gap-3">
                  {user || cloudConfig ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--green)]" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber-ink)]" />
                  )}
                  <div>
                    <div className="text-[13.5px] font-bold text-[var(--ink)]">Gmail sender</div>
                    <div className="mt-0.5 text-xs text-[var(--mute)]">
                      {user ? (
                        <>
                          <span className="font-mono font-semibold text-[var(--ink)]">
                            {user.email}
                          </span>
                          <span className="mx-1.5">·</span>
                          <span>
                            {isPersonalGmailAddress(user.email)
                              ? 'Personal Gmail'
                              : 'Google Workspace'}
                          </span>
                        </>
                      ) : cloudConfig ? (
                        <>
                          <span className="font-mono font-semibold text-[var(--green-ink)]">
                            Cloud Auto-Send ({cloudConfig.connectedEmail})
                          </span>
                          <span className="mx-1.5">·</span>
                          <span>Sign in for immediate sending</span>
                        </>
                      ) : (
                        'Sign in for live sending or enable Cloud Auto-Send for overnight scheduling'
                      )}
                    </div>
                  </div>
                </div>
                {!user && (
                  <GoogleSignInButton
                    onClick={onSignIn}
                    disabled={isAuthenticating}
                    label={isAuthenticating ? 'Connecting…' : 'Sign in with Google'}
                  />
                )}
              </div>

              {/* Row 2: Recipients */}
              <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="flex items-start gap-3">
                  {hasRecipients ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--green)]" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber-ink)]" />
                  )}
                  <div>
                    <div className="text-[13.5px] font-bold text-[var(--ink)]">Audience</div>
                    <div className="mt-0.5 text-xs text-[var(--mute)] tabular-nums">
                      {selectedRecipients.length} valid{' '}
                      {selectedRecipients.length === 1 ? 'recipient' : 'recipients'} selected
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('recipients')}
                  className="font-mono text-[11.5px] font-semibold text-[var(--mute)] transition-colors hover:text-[var(--green)] whitespace-nowrap shrink-0"
                >
                  {hasRecipients ? 'Review list' : 'Import file'}
                </button>
              </div>

              {/* Row 3: 24h Gmail Allowance */}
              <div className="px-5 py-3.5 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {!exceedsDailyLimit ? (
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--green)]" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--red)]" />
                    )}
                    <div>
                      <div className="text-[13.5px] font-bold text-[var(--ink)]">
                        Gmail 24-hour allowance
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--mute)] tabular-nums">
                        {sentLast24h} of {dailyLimit} used in this browser · {remainingDailyQuota}{' '}
                        remaining
                      </div>
                    </div>
                  </div>
                  {exceedsDailyLimit && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('recipients')}
                      className="font-mono text-[11.5px] font-semibold text-[var(--red)] hover:underline whitespace-nowrap shrink-0"
                    >
                      Trim selection
                    </button>
                  )}
                </div>
                <div className="ml-7 h-2 w-full max-w-xs overflow-hidden rounded-full border border-[var(--ink)] bg-[var(--paper)]">
                  <div
                    className={`h-full transition-all duration-300 ${
                      exceedsDailyLimit ? 'bg-[var(--red)]' : 'bg-[var(--green)]'
                    }`}
                    style={{ width: `${Math.max(quotaRatio, sentLast24h > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </div>

              {/* Row 4: Template Content */}
              <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="flex items-start gap-3">
                  {hasSubject && hasBody ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--green)]" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber-ink)]" />
                  )}
                  <div>
                    <div className="text-[13.5px] font-bold text-[var(--ink)]">
                      Message template
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--mute)]">
                      {hasSubject && hasBody
                        ? `Ready · ${format === 'html' ? 'Rich text (HTML)' : 'Plain text'}`
                        : !hasSubject
                          ? 'Subject line is required'
                          : 'Message body is required'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('compose')}
                  className="font-mono text-[11.5px] font-semibold text-[var(--mute)] transition-colors hover:text-[var(--green)] whitespace-nowrap shrink-0"
                >
                  Edit
                </button>
              </div>

              {/* Row 5: Fixed Attachments */}
              <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="flex min-w-0 items-start gap-3">
                  <Paperclip
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      attachments.length > 0 ? 'text-[var(--indigo)]' : 'text-[var(--mute)]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-[var(--ink)]">
                      Fixed attachments
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--mute)] tabular-nums">
                      {attachments.length > 0
                        ? `${attachments.length} ${attachments.length === 1 ? 'file' : 'files'} (${formatFileSize(
                            totalAttachmentBytes
                          )}) attached to every email`
                        : 'No attachments added'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('compose')}
                  className="font-mono text-[11.5px] font-semibold text-[var(--mute)] transition-colors hover:text-[var(--green)] whitespace-nowrap shrink-0"
                >
                  {attachments.length > 0 ? 'Manage' : 'Add'}
                </button>
              </div>
            </div>

            {exceedsDailyLimit && (
              <div className="border-t-[1.5px] border-[var(--ink)] p-4">
                <div className="fg-call fg-call-err flex items-start gap-2 text-xs">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--red-ink)]" />
                  <span>
                    <span className="fg-call-k">Limit</span>
                    This batch ({selectedRecipients.length}) exceeds your remaining 24-hour
                    allowance ({remainingDailyQuota}). Select a smaller batch to keep your Gmail
                    account healthy.
                  </span>
                </div>
              </div>
            )}

            {(authError || cloudError) && (
              <div className="border-t-[1.5px] border-[var(--ink)] p-4">
                <div className="fg-call fg-call-err flex items-start gap-2 text-xs">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--red-ink)]" />
                  <span>
                    <span className="fg-call-k">{cloudError ? 'Cloud' : 'Gmail'}</span>
                    {cloudError || authError}
                  </span>
                </div>
              </div>
            )}
          </section>
        </GlassReveal>

        {/* Right: Paper & Ink Dispatch Console (Immediate or Scheduled) */}
        <GlassReveal className="lg:col-span-5">
          <section
            className={`fg-box p-5 space-y-4 ${
              dispatchTiming === 'schedule' ? 'fg-shadow-indigo' : 'fg-shadow-green'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-[16px] font-extrabold text-[var(--ink)]">
                  Dispatch controls
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--mute)]">
                  Send immediately or schedule a future dispatch window.
                </p>
              </div>
            </div>

            {/* Send Now vs Schedule Later Segmented Switch */}
            <div
              className="fg-seg fg-seg-full"
              role="group"
              aria-label="Dispatch timing"
            >
              <button
                type="button"
                aria-pressed={dispatchTiming === 'now'}
                disabled={isSending}
                onClick={() => setDispatchTiming('now')}
                className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>Send now</span>
              </button>
              <button
                type="button"
                aria-pressed={dispatchTiming === 'schedule'}
                disabled={isSending}
                onClick={() => setDispatchTiming('schedule')}
                className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs whitespace-nowrap"
              >
                <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                <span>Schedule later</span>
              </button>
            </div>

            {/* Schedule Date & Time Picker Panel */}
            {dispatchTiming === 'schedule' && (
              <div className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--paper)] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--indigo-ink)]">
                    Schedule send time
                  </span>
                  <span className="font-mono text-[10.5px] text-[var(--mute)]">{tzLabel}</span>
                </div>

                {/* Balanced 2x2 Quick Presets */}
                <div className="grid grid-cols-2 gap-2">
                  {presets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold text-center transition-all duration-150 ${
                        activePresetId === preset.id
                          ? 'border-[var(--ink)] bg-[var(--indigo-soft)] text-[var(--indigo-ink)] shadow-[2px_2px_0_var(--ink)]'
                          : 'border-[var(--line-strong)] bg-[var(--card)] text-[var(--mute)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* Custom Date Picker + Time Dropdown */}
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                      Date
                    </span>
                    <input
                      type="date"
                      value={scheduleDate}
                      min={toDateInputValue(new Date())}
                      onChange={(e) => {
                        setScheduleDate(e.target.value);
                        setActivePresetId(null);
                      }}
                      className="fg-input h-9 w-full rounded-lg px-2.5 font-mono text-xs font-semibold"
                    />
                  </label>
                  <div className="space-y-1">
                    <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                      Time
                    </span>
                    <TimeComboInput
                      ariaLabel="Schedule time"
                      value={scheduleTime}
                      onChange={(nextTime) => {
                        setScheduleTime(nextTime);
                        setActivePresetId(null);
                      }}
                    />
                  </div>
                </div>

                {!isScheduleInFuture ? (
                  <p className="text-[11.5px] font-semibold text-[var(--red)]">
                    Pick a time at least 1 minute in the future.
                  </p>
                ) : (
                  <div className="flex items-center justify-between rounded-lg border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-xs">
                    <span className="text-[var(--mute)]">Starts in</span>
                    <span className="font-mono font-bold text-[var(--indigo-ink)] tabular-nums">
                      {formatCountdown(scheduledTimestamp!, nowMs)}
                    </span>
                  </div>
                )}

                {!user ? (
                  <div className="fg-call fg-call-warn text-[11.5px] leading-snug">
                    <span className="fg-call-k">Sign in</span>
                    Sign in with Google to view and schedule batches for your account.
                  </div>
                ) : cloudConfig ? (
                  <div className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--green-soft)] px-3 py-2.5 text-[11.5px] leading-snug text-[var(--ink)]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="fg-call-k text-[var(--green-ink)]">Cloud Auto-Send</span>
                        Sends automatically from{' '}
                        <span className="font-mono font-semibold">{cloudConfig.connectedEmail}</span>{' '}
                        even when your PC is off—no OAuth expiry.
                      </div>
                      <button
                        type="button"
                        onClick={onOpenCloudSetup}
                        className="font-mono text-[10.5px] font-bold text-[var(--green-ink)] underline underline-offset-2 hover:opacity-80 shrink-0"
                      >
                        Manage
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="fg-call fg-call-warn text-[11.5px] leading-snug space-y-2">
                    <div>
                      <span className="fg-call-k">Browser tab</span>
                      Keep this tab open for automatic dispatch.
                      {isLongLeadSchedule &&
                        ' Google OAuth tokens expire after ~1 hour.'}
                    </div>
                    <button
                      type="button"
                      onClick={onOpenCloudSetup}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[var(--amber-ink)] underline underline-offset-2 hover:opacity-80"
                    >
                      <Cloud className="h-3.5 w-3.5 shrink-0" />
                      <span>Schedule overnight with PC off? Enable free Cloud Auto-Send →</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="send-pacing"
                className="block font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]"
              >
                Delay between emails
              </label>
              <select
                id="send-pacing"
                disabled={isSending}
                value={delayMs}
                onChange={(e) => onDelayChange(Number(e.target.value))}
                className="fg-input h-9 w-full rounded-lg px-3 text-xs font-semibold disabled:opacity-60"
              >
                <option value={1000}>1.0 second — Standard</option>
                <option value={1500}>1.5 seconds — Recommended</option>
                <option value={2500}>2.5 seconds — Gentle pacing</option>
                <option value={4000}>4.0 seconds — Conservative</option>
              </select>
            </div>

            <div className="space-y-2.5 pt-1">
              {isSending ? (
                <button
                  type="button"
                  onClick={onStopSending}
                  className="btn-danger-kinetic flex h-10 w-full items-center justify-center gap-2 px-4 text-xs font-bold whitespace-nowrap"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop Remaining Queue</span>
                </button>
              ) : dispatchTiming === 'schedule' ? (
                <button
                  type="button"
                  disabled={!canSchedule}
                  onClick={() => {
                    if (scheduledTimestamp) onRequestScheduleSend(scheduledTimestamp);
                  }}
                  className="btn-indigo-kinetic group flex h-10 w-full items-center justify-center gap-2 px-4 text-xs font-bold whitespace-nowrap"
                >
                  {isCloudBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CalendarClock className="h-3.5 w-3.5 transition-transform duration-200 group-hover:scale-110" />
                  )}
                  <span>
                    {isCloudBusy
                      ? 'Queueing on Google Cloud…'
                      : `Schedule for ${selectedRecipients.length} ${
                          selectedRecipients.length === 1 ? 'Recipient' : 'Recipients'
                        }`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canSend}
                  onClick={onRequestBulkSend}
                  className="btn-primary-kinetic group flex h-10 w-full items-center justify-center gap-2 px-4 text-xs font-bold whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  <span>
                    Send to {selectedRecipients.length}{' '}
                    {selectedRecipients.length === 1 ? 'Recipient' : 'Recipients'}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={!canDryRun}
                onClick={onRunDryRun}
                className="btn-indigo-kinetic flex h-9 w-full items-center justify-center gap-2 px-4 text-xs font-bold whitespace-nowrap"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span>Run Dry Run (Simulate {selectedRecipients.length})</span>
              </button>

              <button
                type="button"
                disabled={!user || !hasSubject || !hasBody || isSending}
                onClick={onRequestTestSend}
                className="btn-glass-kinetic flex h-9 w-full items-center justify-center gap-2 px-4 text-xs font-semibold whitespace-nowrap"
              >
                <TestTube2 className="h-3.5 w-3.5 text-[var(--indigo)]" />
                <span className="truncate">
                  Send test email to {user?.email ? user.email : 'myself'}
                </span>
              </button>
            </div>
          </section>
        </GlassReveal>
      </div>

      {/* Scheduled Campaigns Queue (shown whenever 1+ scheduled batches exist) */}
      {scheduledCampaigns.length > 0 && (
        <GlassReveal>
          <section className="fg-box fg-shadow-indigo overflow-hidden">
            <div className="fg-subsurface flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-[var(--ink)] px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-[15.5px] font-extrabold text-[var(--ink)]">
                  Scheduled Queue
                </h2>
                {armedScheduledCount > 0 && (
                  <span className="fg-tag fg-tag-i tabular-nums">
                    {armedScheduledCount} armed
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {hasCloudScheduledJobs && cloudConfig && (
                  <button
                    type="button"
                    disabled={isSyncingCloud}
                    onClick={onSyncCloudStatuses}
                    className="btn-glass-kinetic inline-flex h-7 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isSyncingCloud ? 'animate-spin' : ''}`}
                    />
                    <span>{isSyncingCloud ? 'Syncing…' : 'Sync cloud status'}</span>
                  </button>
                )}
                {completedScheduledCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearCompletedScheduled}
                    className="btn-glass-kinetic h-7 px-3 text-xs font-semibold whitespace-nowrap"
                  >
                    Clear completed
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-[var(--line)]">
              {scheduledCampaigns.map((job) => {
                const isEditing = editingScheduleId === job.id;
                const canModify =
                  job.status === 'scheduled' ||
                  job.status === 'missed' ||
                  job.status === 'auth-required';

                return (
                  <div key={job.id} className="px-5 py-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-[14px] font-extrabold text-[var(--ink)] truncate max-w-md">
                            {job.subject || '(No subject)'}
                          </span>
                          {job.dispatchMode === 'cloud' && (
                            <span className="fg-st fg-st-ok font-mono">
                              <Cloud className="h-3 w-3 shrink-0" />
                              Cloud · PC-off
                            </span>
                          )}
                          {job.status === 'scheduled' && (
                            <span className="fg-st fg-st-info font-mono tabular-nums">
                              <Clock className="h-3 w-3 shrink-0" />
                              Starts in {formatCountdown(job.scheduledAt, nowMs)}
                            </span>
                          )}
                          {job.status === 'dispatching' && (
                            <span className="fg-st fg-st-info">
                              <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                              Dispatching
                            </span>
                          )}
                          {job.status === 'completed' && (
                            <span className="fg-st fg-st-ok">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              Completed
                            </span>
                          )}
                          {job.status === 'missed' && (
                            <span className="fg-st fg-st-cool">
                              <AlertCircle className="h-3 w-3 shrink-0" />
                              Missed window
                            </span>
                          )}
                          {job.status === 'auth-required' && (
                            <span className="fg-st fg-st-err">
                              <AlertCircle className="h-3 w-3 shrink-0" />
                              Reconnect Gmail
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11.5px] text-[var(--mute)] tabular-nums">
                          <span className="font-semibold text-[var(--ink-soft)]">
                            {formatScheduledTimestamp(job.scheduledAt)} ({tzLabel})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {job.recipientCount ?? job.recipients.length}{' '}
                            {(job.recipientCount ?? job.recipients.length) === 1
                              ? 'recipient'
                              : 'recipients'}
                          </span>
                          {(job.attachmentCount ?? job.attachments.length) > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {job.attachmentCount ?? job.attachments.length}{' '}
                                {(job.attachmentCount ?? job.attachments.length) === 1
                                  ? 'attachment'
                                  : 'attachments'}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{job.senderEmail}</span>
                        </div>

                        {job.statusNote && (
                          <p
                            className={`text-xs font-medium ${
                              job.status === 'completed'
                                ? 'text-[var(--green-ink)]'
                                : 'text-[var(--amber-ink)]'
                            }`}
                          >
                            {job.statusNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canModify && (
                          <>
                            <button
                              type="button"
                              disabled={isSending}
                              onClick={() => onSendScheduledNow(job.id)}
                              className="btn-primary-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-bold whitespace-nowrap"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              <span>{job.status === 'auth-required' ? 'Reconnect & Send' : 'Send now'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                isEditing ? setEditingScheduleId(null) : startRescheduling(job)
                              }
                              className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Reschedule</span>
                            </button>
                          </>
                        )}
                        {job.status !== 'dispatching' && (
                          <button
                            type="button"
                            onClick={() => onCancelScheduled(job.id)}
                            aria-label={`Remove scheduled batch ${job.subject}`}
                            className="btn-danger-kinetic inline-flex h-8 items-center gap-1 px-2.5 text-xs font-semibold whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{job.status === 'completed' ? 'Dismiss' : 'Cancel'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline Reschedule Bar */}
                    {isEditing && (
                      <div className="fg-subsurface flex flex-wrap items-end gap-2.5 rounded-[10px] border-[1.5px] border-[var(--ink)] p-3">
                        <label className="space-y-1">
                          <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                            New date
                          </span>
                          <input
                            type="date"
                            value={editDate}
                            min={toDateInputValue(new Date())}
                            onChange={(e) => {
                              setEditDate(e.target.value);
                              setEditError(null);
                            }}
                            className="fg-input h-8 rounded-lg px-2.5 font-mono text-xs font-semibold"
                          />
                        </label>
                        <div className="w-[144px] space-y-1">
                          <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                            New time
                          </span>
                          <TimeComboInput
                            size="sm"
                            ariaLabel="New schedule time"
                            value={editTime}
                            onChange={(nextTime) => {
                              setEditTime(nextTime);
                              setEditError(null);
                            }}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveReschedule(job.id)}
                            className="btn-indigo-kinetic h-8 px-3.5 text-xs font-bold"
                          >
                            Save time
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingScheduleId(null)}
                            className="btn-glass-kinetic h-8 px-3 text-xs font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                        {editError && (
                          <p className="w-full text-xs font-semibold text-[var(--red)]">
                            {editError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </GlassReveal>
      )}

      {/* Field Guide Signature Dark "Truth" Callout */}
      <GlassReveal>
        <div className="fg-truth">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--truth-accent)]">
            How BatchMail sends · The honest part
          </div>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--truth-text)]">
            Immediate sends dispatch <b>sequentially through your own Gmail API</b>. With{' '}
            <b>Cloud Auto-Send</b> connected, scheduled batches run directly inside your own Google
            Apps Script relay on Google’s servers—so they go out on time even with your computer
            shut down and without OAuth expiry.
          </p>
        </div>
      </GlassReveal>

      {/* Paper & Ink Delivery & Dry-Run Log Table */}
      <GlassReveal>
        <section className="fg-box overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b-[1.5px] border-[var(--ink)] px-5 py-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-[16px] font-extrabold text-[var(--ink)]">
                  {isDryRunLogs ? 'Dry Run Simulation Log' : 'Delivery Log'}
                </h2>
                {isDryRunLogs && totalInRun > 0 && (
                  <span className="fg-tag fg-tag-i">0 real emails sent</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-[var(--mute)] tabular-nums">
                {totalInRun === 0 ? (
                  <span>No dry run or dispatch run started yet</span>
                ) : (
                  <>
                    <span>
                      {completedCount} of {totalInRun} processed ({progressPercent}%)
                    </span>
                    {dryRunOkCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[var(--indigo-ink)]">
                          {dryRunOkCount} simulated OK
                        </span>
                      </>
                    )}
                    {sentCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[var(--green-ink)]">
                          {sentCount} sent
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={failedCount > 0 ? 'font-semibold text-[var(--red-ink)]' : ''}>
                      {failedCount} failed
                    </span>
                    {skippedCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[var(--amber-ink)]">
                          {skippedCount} stopped
                        </span>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {totalInRun > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {!isSending && !isDryRunLogs && failedCount > 0 && (
                  <button
                    type="button"
                    onClick={onRequestRetryFailed}
                    className="btn-primary-kinetic inline-flex h-8 items-center gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Retry failed ({failedCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => exportDeliveryReportCsv(logs)}
                  className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
                {!isSending && (
                  <button
                    type="button"
                    onClick={onResetLogs}
                    className="btn-glass-kinetic h-8 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <span>Clear</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Crisp Progress Bar */}
          {totalInRun > 0 && (
            <div className="h-2 w-full border-b-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
              <div
                className={`h-full transition-all duration-300 ${
                  isDryRunLogs ? 'bg-[var(--indigo)]' : 'bg-[var(--green)]'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          )}

          {totalInRun === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="font-display text-[15px] font-extrabold text-[var(--ink)]">
                Delivery activity will appear here
              </p>
              <p className="mt-1 text-xs text-[var(--mute)]">
                Run a Dry Run to validate every personalized MIME payload, schedule a batch for
                later, or send immediately through Gmail.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="fg-table text-left text-[13px]">
                <thead>
                  <tr>
                    <th className="px-5 py-2.5">Recipient</th>
                    <th className="px-5 py-2.5">Email</th>
                    <th className="px-5 py-2.5">Status</th>
                    <th className="px-5 py-2.5">Time</th>
                    <th className="px-5 py-2.5">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((entry) => {
                    const isExpanded = expandedRowId === entry.recipientId;
                    const canInspect = Boolean(entry.previewSubject || entry.previewBody);
                    return (
                      <Fragment key={entry.recipientId}>
                        <tr>
                          <td className="px-5 py-2.5 font-semibold text-[var(--ink)]">
                            {entry.name || (
                              <span className="font-normal italic text-[var(--mute)]">Unnamed</span>
                            )}
                          </td>
                          <td className="px-5 py-2.5 font-mono text-[12.5px] text-[var(--ink-soft)]">
                            {entry.email}
                          </td>
                          <td className="px-5 py-2.5 text-xs">
                            {entry.status === 'sent' && (
                              <span className="fg-st fg-st-ok">
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                Sent
                              </span>
                            )}
                            {entry.status === 'dry-run-ok' && (
                              <span className="fg-st fg-st-info">
                                <FlaskConical className="h-3 w-3 shrink-0" />
                                Dry Run OK
                              </span>
                            )}
                            {entry.status === 'sending' && (
                              <span className="fg-st fg-st-info">
                                <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                                Sending
                              </span>
                            )}
                            {entry.status === 'pending' && (
                              <span className="fg-st bg-[var(--card-alt)] text-[var(--mute)]">
                                <Clock className="h-3 w-3 shrink-0" />
                                Queued
                              </span>
                            )}
                            {entry.status === 'failed' && (
                              <span className="fg-st fg-st-err">
                                <AlertCircle className="h-3 w-3 shrink-0" />
                                Failed
                              </span>
                            )}
                            {entry.status === 'skipped' && (
                              <span className="fg-st fg-st-cool">
                                <Clock className="h-3 w-3 shrink-0" />
                                Stopped
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-2.5 font-mono text-xs text-[var(--mute)] tabular-nums">
                            {entry.sentAt || '—'}
                          </td>
                          <td className="px-5 py-2.5 text-xs text-[var(--ink-soft)]">
                            <div className="flex items-center justify-between gap-3">
                              <span>
                                {entry.error ? (
                                  <span className="font-semibold text-[var(--red)]">
                                    {entry.error}
                                  </span>
                                ) : entry.messageId ? (
                                  <span className="font-mono text-[var(--mute)]">
                                    ID: {entry.messageId}
                                  </span>
                                ) : entry.payloadBytes ? (
                                  <span className="font-mono text-[var(--mute)] tabular-nums">
                                    Valid MIME · {(entry.payloadBytes / 1024).toFixed(1)} KB
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </span>
                              {canInspect && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedRowId(isExpanded ? null : entry.recipientId)
                                  }
                                  className="inline-flex items-center gap-1 font-mono text-[11.5px] font-semibold text-[var(--indigo)] hover:underline whitespace-nowrap shrink-0"
                                >
                                  {isExpanded ? 'Hide' : 'Inspect'}
                                  {isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isExpanded && canInspect && (
                          <tr className="fg-subsurface hover:!bg-[var(--card-alt)]">
                            <td colSpan={5} className="px-5 py-4">
                              <div className="space-y-2.5 text-xs">
                                <div>
                                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                                    Rendered Subject:{' '}
                                  </span>
                                  <span className="font-bold text-[var(--ink)]">
                                    {entry.previewSubject}
                                  </span>
                                </div>
                                <div className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--card)] p-4 text-[var(--ink)] leading-relaxed">
                                  {format === 'html' && entry.previewBody ? (
                                    <SanitizedHtmlPreview html={entry.previewBody} />
                                  ) : (
                                    <div className="whitespace-pre-wrap">{entry.previewBody}</div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </GlassReveal>
    </StaggerView>
  );
}
