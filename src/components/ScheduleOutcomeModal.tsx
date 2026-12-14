import { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Cloud,
  X,
} from 'lucide-react';
import type { ScheduledCampaign } from '../types';
import { formatScheduledTimestamp, getLocalTimezoneLabel } from '../lib/schedule';

interface ScheduleOutcomeModalProps {
  campaigns: ScheduledCampaign[];
  accountEmail: string;
  onDismiss: () => void;
  onViewQueue: () => void;
}

function getOutcomeKind(job: ScheduledCampaign): 'success' | 'partial' | 'failed' | 'missed' {
  if (job.status === 'missed' || job.status === 'auth-required') return 'missed';
  const sent = job.sentCount ?? 0;
  const failed = job.failedCount ?? 0;
  if (failed > 0 && sent === 0) return 'failed';
  if (failed > 0 && sent > 0) return 'partial';
  return 'success';
}

export function ScheduleOutcomeModal({
  campaigns,
  accountEmail,
  onDismiss,
  onViewQueue,
}: ScheduleOutcomeModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const open = campaigns.length > 0;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onDismiss]);

  const tzLabel = getLocalTimezoneLabel();
  const kinds = campaigns.map(getOutcomeKind);
  const hasFailure = kinds.includes('failed') || kinds.includes('partial');
  const hasMissed = kinds.includes('missed');
  const allSucceeded = !hasFailure && !hasMissed;

  const headerTitle =
    campaigns.length === 1
      ? allSucceeded
        ? 'Scheduled batch sent successfully'
        : hasFailure
          ? 'Scheduled batch completed with issues'
          : 'Scheduled batch needs attention'
      : allSucceeded
        ? `${campaigns.length} scheduled batches sent`
        : `Updates on ${campaigns.length} scheduled batches`;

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
          aria-labelledby="schedule-outcome-title"
          onClick={onDismiss}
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
              allSucceeded ? 'fg-shadow-green' : 'fg-shadow-indigo'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="fg-subsurface flex items-start justify-between gap-4 border-b-[1.5px] border-[var(--ink)] px-6 py-4">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[var(--ink)] shadow-[2.5px_2.5px_0_var(--ink)] ${
                    allSucceeded
                      ? 'bg-[var(--green)] text-white dark:text-[#0b0d10]'
                      : hasFailure
                        ? 'bg-[var(--red)] text-white'
                        : 'bg-[var(--amber)] text-[var(--amber-ink)]'
                  }`}
                >
                  {allSucceeded ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : hasFailure ? (
                    <AlertCircle className="h-5 w-5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2
                    id="schedule-outcome-title"
                    className="font-display text-[16px] font-extrabold text-[var(--ink)]"
                  >
                    {headerTitle}
                  </h2>
                  <p className="text-xs text-[var(--mute)]">
                    Account{' '}
                    <span className="font-mono font-semibold text-[var(--ink)]">
                      {accountEmail}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss notification"
                className="rounded-lg border-[1.5px] border-[var(--ink)] bg-[var(--card)] p-1.5 text-[var(--ink)] transition-colors hover:bg-[var(--row-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="max-h-[55vh] overflow-y-auto bg-[var(--card)] px-6 py-5 space-y-3">
              {campaigns.map((job) => {
                const kind = getOutcomeKind(job);
                const totalRecipients = job.recipientCount ?? job.recipients.length;
                const sent = job.sentCount ?? (kind === 'success' ? totalRecipients : 0);
                const failed = job.failedCount ?? 0;

                return (
                  <div
                    key={job.id}
                    className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--paper)] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-[13.5px] font-extrabold text-[var(--ink)] truncate max-w-[270px]">
                        {job.subject || '(No subject)'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {job.dispatchMode === 'cloud' && (
                          <span className="fg-st fg-st-info font-mono">
                            <Cloud className="h-3 w-3 shrink-0" />
                            Cloud
                          </span>
                        )}
                        {kind === 'success' && (
                          <span className="fg-st fg-st-ok">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            Sent ({sent})
                          </span>
                        )}
                        {kind === 'partial' && (
                          <span className="fg-st fg-st-cool">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            {sent} sent · {failed} failed
                          </span>
                        )}
                        {kind === 'failed' && (
                          <span className="fg-st fg-st-err">
                            <AlertCircle className="h-3 w-3 shrink-0" />
                            Failed ({failed})
                          </span>
                        )}
                        {kind === 'missed' && (
                          <span className="fg-st fg-st-cool">
                            <CalendarClock className="h-3 w-3 shrink-0" />
                            {job.status === 'auth-required' ? 'Auth expired' : 'Missed window'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="font-mono text-[11px] text-[var(--mute)] tabular-nums">
                      Scheduled for {formatScheduledTimestamp(job.scheduledAt)} ({tzLabel}) ·{' '}
                      {totalRecipients}{' '}
                      {totalRecipients === 1 ? 'recipient' : 'recipients'}
                    </div>

                    {(job.lastError || job.statusNote) && (
                      <p
                        className={`text-xs leading-snug ${
                          kind === 'failed'
                            ? 'font-semibold text-[var(--red-ink)]'
                            : kind === 'success'
                              ? 'text-[var(--green-ink)]'
                              : 'text-[var(--amber-ink)]'
                        }`}
                      >
                        {job.lastError || job.statusNote}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="fg-subsurface flex items-center justify-end gap-2.5 border-t-[1.5px] border-[var(--ink)] px-6 py-3.5">
              <button
                type="button"
                onClick={onDismiss}
                className="btn-glass-kinetic h-9 px-4 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <span>Dismiss</span>
              </button>
              <button
                type="button"
                onClick={onViewQueue}
                className="btn-primary-kinetic h-9 px-4 text-xs font-bold whitespace-nowrap shrink-0"
              >
                <span>View Scheduled Queue</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
