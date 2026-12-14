import { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, CalendarClock, Mail, Paperclip, X } from 'lucide-react';
import type { EmailAttachment, Recipient } from '../types';
import { formatFileSize } from '../lib/gmail';
import { formatScheduledTimestamp, getLocalTimezoneLabel } from '../lib/schedule';

interface ConfirmSendModalProps {
  open: boolean;
  mode: 'bulk' | 'test' | 'schedule';
  senderEmail: string;
  recipients: Recipient[];
  recipientCountOverride?: number;
  sampleSubject: string;
  attachments: EmailAttachment[];
  attachmentCountOverride?: number;
  scheduledAt?: number;
  isCloudSchedule?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmSendModal({
  open,
  mode,
  senderEmail,
  recipients,
  recipientCountOverride,
  sampleSubject,
  attachments,
  attachmentCountOverride,
  scheduledAt,
  isCloudSchedule = false,
  onCancel,
  onConfirm,
}: ConfirmSendModalProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  const isTest = mode === 'test';
  const isSchedule = mode === 'schedule';
  const count = recipientCountOverride ?? recipients.length;
  const attachmentCount = attachmentCountOverride ?? attachments.length;
  const previewList = recipients.slice(0, 6);
  const remaining = Math.max(0, count - previewList.length);
  const tzLabel = getLocalTimezoneLabel();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#15171b]/55 p-4 backdrop-blur-[2px] dark:bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-send-title"
          onClick={onCancel}
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.12 }
                : { type: 'spring', stiffness: 420, damping: 30 }
            }
            className={`fg-box w-full max-w-lg overflow-hidden ${
              isSchedule ? 'fg-shadow-indigo' : 'fg-shadow-green'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="fg-subsurface flex items-start justify-between gap-4 border-b-[1.5px] border-[var(--ink)] px-6 py-4">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[var(--ink)] shadow-[2.5px_2.5px_0_var(--ink)] ${
                    isSchedule
                      ? 'bg-[var(--indigo)] text-white'
                      : 'bg-[var(--green)] text-white dark:text-[#0b0d10]'
                  }`}
                >
                  {isSchedule ? (
                    <CalendarClock className="h-4.5 w-4.5" />
                  ) : (
                    <Mail className="h-4.5 w-4.5" />
                  )}
                </div>
                <div>
                  <h2
                    id="confirm-send-title"
                    className="font-display text-[16px] font-extrabold text-[var(--ink)]"
                  >
                    {isTest
                      ? 'Send 1 test email via Gmail?'
                      : isSchedule
                        ? `Schedule ${count} personalized ${count === 1 ? 'email' : 'emails'}?`
                        : `Send ${count} personalized ${count === 1 ? 'email' : 'emails'} via Gmail?`}
                  </h2>
                  <p className="text-xs text-[var(--mute)]">
                    From{' '}
                    <span className="font-mono font-semibold text-[var(--ink)]">{senderEmail}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Close confirmation dialog"
                className="rounded-lg border-[1.5px] border-[var(--ink)] bg-[var(--card)] p-1.5 text-[var(--ink)] transition-colors hover:bg-[var(--row-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 bg-[var(--card)] px-6 py-5">
              {isSchedule && scheduledAt && (
                <div className="space-y-1.5">
                  <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--indigo-ink)]">
                    Scheduled dispatch time
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--indigo-soft)] px-3.5 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-2 font-bold text-[var(--indigo-ink)]">
                      <CalendarClock className="h-4 w-4 shrink-0" />
                      <span>{formatScheduledTimestamp(scheduledAt)}</span>
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[var(--indigo-ink)] opacity-80">
                      {tzLabel}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]">
                  Subject preview
                </div>
                <div className="truncate rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--paper)] px-3 py-2 text-xs font-bold text-[var(--ink)]">
                  {sampleSubject || '(No subject)'}
                </div>
              </div>

              {attachmentCount > 0 && (
                <div className="space-y-1.5">
                  <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)] tabular-nums">
                    Fixed attachments included on every email ({attachmentCount})
                  </div>
                  <div className="divide-y divide-[var(--line)] rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
                    {attachments.length > 0 ? (
                      attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-[var(--ink)]"
                        >
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--indigo)]" />
                            <span className="truncate font-semibold">{att.name}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[var(--mute)] tabular-nums">
                            {formatFileSize(att.size)}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="flex items-center gap-2 px-3 py-2 text-xs text-[var(--mute)]">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--indigo)]" />
                        <span>
                          {attachmentCount}{' '}
                          {attachmentCount === 1 ? 'attachment' : 'attachments'} stored in your
                          Google Cloud queue
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]">
                  <span>{isTest ? 'Test recipient' : 'Recipients'}</span>
                  <span className="tabular-nums text-[var(--ink)]">
                    {count} {count === 1 ? 'recipient' : 'recipients'}
                  </span>
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-[var(--line)] rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
                  {previewList.length > 0 ? (
                    <>
                      {previewList.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                        >
                          <span className="truncate font-semibold text-[var(--ink)]">
                            {r.name || (
                              <span className="font-normal italic text-[var(--mute)]">
                                Unnamed recipient
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 font-mono text-[var(--mute)]">{r.email}</span>
                        </div>
                      ))}
                      {remaining > 0 && (
                        <div className="fg-subsurface px-3 py-2 font-mono text-[11px] font-semibold text-[var(--mute)] tabular-nums">
                          + {remaining} more {remaining === 1 ? 'recipient' : 'recipients'}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="fg-subsurface px-3 py-2.5 font-mono text-[11px] font-semibold text-[var(--mute)] tabular-nums">
                      {count} {count === 1 ? 'recipient' : 'recipients'} stored in your Google Cloud
                      queue
                    </div>
                  )}
                </div>
              </div>

              <div
                className={`${
                  isSchedule && isCloudSchedule
                    ? 'rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--green-soft)] px-3.5 py-2.5 text-[var(--ink)]'
                    : 'fg-call fg-call-warn'
                } flex items-start gap-2.5 text-xs`}
              >
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    isSchedule && isCloudSchedule
                      ? 'text-[var(--green-ink)]'
                      : 'text-[var(--amber-ink)]'
                  }`}
                />
                <p className="leading-relaxed">
                  <span
                    className={`fg-call-k ${
                      isSchedule && isCloudSchedule ? 'text-[var(--green-ink)]' : ''
                    }`}
                  >
                    {isSchedule ? (isCloudSchedule ? 'Cloud Auto-Send' : 'Heads up') : 'Caution'}
                  </span>
                  {isSchedule
                    ? isCloudSchedule
                      ? 'This batch will be queued in your personal Google Apps Script relay and sent automatically from your Gmail at the scheduled time—even if you close this tab or shut down your computer.'
                      : 'Keep this browser tab open so BatchMail can dispatch automatically through your Gmail session at the scheduled time. You can reschedule or cancel anytime before it starts.'
                    : 'This will immediately send real emails through your connected Gmail account. Sent messages cannot be recalled once delivered.'}
                </p>
              </div>
            </div>

            <div className="fg-subsurface flex items-center justify-end gap-2.5 border-t-[1.5px] border-[var(--ink)] px-6 py-3.5">
              <button
                type="button"
                onClick={onCancel}
                className="btn-glass-kinetic h-9 px-4 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <span>Cancel</span>
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className={`${
                  isSchedule ? 'btn-indigo-kinetic' : 'btn-primary-kinetic'
                } h-9 px-4 text-xs font-bold whitespace-nowrap shrink-0`}
              >
                <span>
                  {isTest
                    ? 'Confirm & Send Test'
                    : isSchedule
                      ? `Confirm & Schedule ${count}`
                      : `Confirm & Send ${count}`}
                </span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
