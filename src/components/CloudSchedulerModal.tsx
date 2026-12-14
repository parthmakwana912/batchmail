import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unplug,
  X,
} from 'lucide-react';
import type { CloudSchedulerConfig } from '../types';
import {
  generateAppsScriptManifest,
  generateAppsScriptSource,
  getOrCreateDraftSecret,
  isValidAppsScriptUrl,
  normalizeAppsScriptUrl,
  pingCloudScheduler,
  resetDraftSecret,
} from '../lib/cloudScheduler';

interface CloudSchedulerModalProps {
  open: boolean;
  accountEmail: string | null;
  config: CloudSchedulerConfig | null;
  onClose: () => void;
  onSaveConfig: (next: CloudSchedulerConfig) => void;
  onDisconnect: () => void;
}

export function CloudSchedulerModal({
  open,
  accountEmail,
  config,
  onClose,
  onSaveConfig,
  onDisconnect,
}: CloudSchedulerModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [secret, setSecret] = useState(() => config?.secret || getOrCreateDraftSecret());
  const [webAppUrl, setWebAppUrl] = useState(() => config?.webAppUrl || '');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedManifest, setCopiedManifest] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSuccessMessage(null);
    if (config) {
      setSecret(config.secret);
      setWebAppUrl(config.webAppUrl);
    } else {
      setSecret(getOrCreateDraftSecret());
    }
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const scriptSource = useMemo(() => generateAppsScriptSource(secret), [secret]);
  const manifestSource = useMemo(() => generateAppsScriptManifest(), []);

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptSource);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      setError('Clipboard access was blocked. Copy Code.gs manually.');
    }
  };

  const handleCopyManifest = async () => {
    try {
      await navigator.clipboard.writeText(manifestSource);
      setCopiedManifest(true);
      window.setTimeout(() => setCopiedManifest(false), 2200);
    } catch {
      setError('Clipboard access was blocked. Copy appsscript.json manually.');
    }
  };

  const handleTestAndConnect = async () => {
    const cleanUrl = normalizeAppsScriptUrl(webAppUrl);
    if (!isValidAppsScriptUrl(cleanUrl)) {
      setError(
        'Paste your Apps Script Web App URL starting with https://script.google.com/macros/s/… and ending in /exec'
      );
      return;
    }

    setIsTesting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const result = await pingCloudScheduler(cleanUrl, secret);
      const remoteEmail = (result.email || '').trim().toLowerCase();
      const expectedEmail = (accountEmail || '').trim().toLowerCase();
      if (expectedEmail && remoteEmail && remoteEmail !== expectedEmail) {
        setError(
          `This Apps Script is deployed under ${result.email}, which does not match your signed-in account (${accountEmail}). Deploy the script under ${accountEmail} or switch accounts.`
        );
        return;
      }

      const nextConfig: CloudSchedulerConfig = {
        webAppUrl: cleanUrl,
        secret,
        connectedEmail: result.email || accountEmail || config?.connectedEmail || 'Your Gmail',
        remainingQuota: result.remainingQuota,
        connectedAt: config?.connectedAt || Date.now(),
        lastSyncedAt: Date.now(),
      };
      onSaveConfig(nextConfig);
      setSuccessMessage(
        `Connected to ${nextConfig.connectedEmail} · ${result.remainingQuota} cloud sends remaining today.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to connect to Apps Script.');
    } finally {
      setIsTesting(false);
    }
  };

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
          aria-labelledby="cloud-scheduler-title"
          onClick={onClose}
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
            className="fg-box fg-shadow-green flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="fg-subsurface flex items-start justify-between gap-4 border-b-[1.5px] border-[var(--ink)] px-6 py-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--green)] text-white shadow-[2.5px_2.5px_0_var(--ink)] dark:text-[#0b0d10]">
                  <Cloud className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2
                    id="cloud-scheduler-title"
                    className="font-display text-[16px] font-extrabold text-[var(--ink)]"
                  >
                    Cloud Auto-Send (PC-Off Scheduling)
                  </h2>
                  <p className="text-xs text-[var(--mute)]">
                    Runs in your own Google account—zero OAuth expiry, works with laptop shut down.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Cloud Auto-Send setup"
                className="rounded-lg border-[1.5px] border-[var(--ink)] bg-[var(--card)] p-1.5 text-[var(--ink)] transition-colors hover:bg-[var(--row-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto bg-[var(--card)] px-6 py-5 space-y-5">
              {/* Connected Status Card */}
              {config && (
                <div className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--green-soft)] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--green-ink)]">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      Connected to Google Cloud
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[var(--green-ink)] tabular-nums">
                      {config.remainingQuota} sends left today
                    </span>
                  </div>
                  <div className="text-xs text-[var(--ink)]">
                    Scheduled emails dispatch automatically from{' '}
                    <span className="font-mono font-bold">{config.connectedEmail}</span> on Google’s
                    servers—even if you close BatchMail or turn off your computer.
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={handleTestAndConnect}
                      className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold"
                    >
                      {isTesting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      <span>Refresh quota</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDisconnect();
                        resetDraftSecret();
                        setSecret(getOrCreateDraftSecret());
                        setWebAppUrl('');
                        setSuccessMessage(null);
                      }}
                      className="btn-danger-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                      <span>Disconnect</span>
                    </button>
                  </div>
                </div>
              )}

              {/* One-Time 3-Step Setup */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]">
                    {config ? 'Re-deploy or update script' : 'One-time 60-second setup (Free)'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-[var(--green-ink)]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Private to your Gmail
                  </span>
                </div>

                {/* Step 1 */}
                <div className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--paper)] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--ink)]">
                      1. Paste Code.gs &amp; locked appsscript.json into Apps Script
                    </span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-[var(--mute)]">
                    Create a <b>New project</b> in Google Apps Script, paste <b>Code.gs</b>, then
                    open <b>Project Settings</b> (gear icon) → check{' '}
                    <b>Show “appsscript.json” manifest file in editor</b> and paste{' '}
                    <b>appsscript.json</b> (this locks Google Drive access strictly to files
                    BatchMail itself creates).
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyScript}
                      className="btn-indigo-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-bold"
                    >
                      {copiedCode ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedCode ? 'Code.gs copied!' : 'Copy Code.gs'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyManifest}
                      className="btn-primary-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-bold"
                    >
                      {copiedManifest ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedManifest ? 'appsscript.json copied!' : 'Copy appsscript.json'}
                      </span>
                    </button>
                    <a
                      href="https://script.google.com/home/start"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold"
                    >
                      <span>Open script.google.com</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--paper)] p-3.5 space-y-1.5">
                  <div className="text-xs font-bold text-[var(--ink)]">
                    2. Deploy once as a Web app
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-[var(--mute)]">
                    Click <b>Deploy → New deployment</b>, select type <b>Web app</b>, set{' '}
                    <b>Execute as: Me</b> and <b>Who has access: Anyone</b>, then click{' '}
                    <b>Deploy</b> and approve Google’s one-time permission prompt.
                  </p>
                </div>

                {/* Step 3 */}
                <div className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--paper)] p-3.5 space-y-2.5">
                  <label htmlFor="cloud-webapp-url" className="block text-xs font-bold text-[var(--ink)]">
                    3. Paste your Web app URL &amp; connect
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="cloud-webapp-url"
                      type="url"
                      value={webAppUrl}
                      onChange={(e) => {
                        setWebAppUrl(e.target.value);
                        setError(null);
                      }}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className="fg-input h-9 flex-1 rounded-lg px-3 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={isTesting || !webAppUrl.trim()}
                      onClick={handleTestAndConnect}
                      className="btn-primary-kinetic inline-flex h-9 items-center justify-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      {isTesting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>{isTesting ? 'Connecting…' : 'Test & Connect'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {error && (
                <div className="fg-call fg-call-err flex items-start gap-2 text-xs">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--red-ink)]" />
                  <span>
                    <span className="fg-call-k">Error</span>
                    {error}
                  </span>
                </div>
              )}

              {successMessage && (
                <div className="rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--green-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--green-ink)]">
                  {successMessage}
                </div>
              )}

              <p className="text-[11px] leading-relaxed text-[var(--mute)]">
                <b>Strict least-privilege permissions:</b> Uses send-only{' '}
                <span className="font-mono">MailApp</span> (cannot read or delete Inbox, Starred,
                or Drafts) and per-file <span className="font-mono">drive.file</span> scope
                (cannot see, edit, or delete any of your other Google Drive files—only its own
                temporary <span className="font-mono">batchmail-*.json</span> queue files). Quota:
                100/day on free Gmail, 1,500/day on Google Workspace.
              </p>
            </div>

            {/* Footer */}
            <div className="fg-subsurface flex items-center justify-end gap-2.5 border-t-[1.5px] border-[var(--ink)] px-6 py-3.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="btn-glass-kinetic h-9 px-4 text-xs font-semibold"
              >
                <span>{config ? 'Done' : 'Close'}</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
