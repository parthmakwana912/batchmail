import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  FilePenLine,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Send,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type {
  AppTab,
  CloudSchedulerConfig,
  ColumnMapping,
  DeliveryLogEntry,
  EmailAttachment,
  EmailTemplate,
  GmailUser,
  ParsedCsvData,
  Recipient,
  ScheduledCampaign,
} from './types';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/auth';
import {
  buildRecipientsFromCsv,
  detectColumnMapping,
  parseCsvText,
  parseExcelArrayBuffer,
  revalidateRecipients,
  switchExcelSheet,
} from './lib/csv';
import {
  loadSavedTemplates,
  persistSavedTemplates,
  renderTemplateString,
  STARTER_TEMPLATES,
} from './lib/template';
import {
  formatHtmlBody,
  getSentCountLast24h,
  GmailApiError,
  sendGmailMessage,
  validateMimeDryRun,
} from './lib/gmail';
import { stripHtmlToText } from './lib/html';
import {
  clearLocalScheduledCampaignsForAccount,
  formatCountdown,
  loadScheduledCampaigns,
  persistScheduledCampaigns,
} from './lib/schedule';
import {
  cancelOnCloud,
  fetchCloudStatuses,
  popLegacyLocalCloudConfig,
  rescheduleOnCloud,
  resetDraftSecret,
  scheduleOnCloud,
  sendCloudJobNow,
  serializeAttachmentsForCloud,
  wipeAllLocalCloudSecrets,
} from './lib/cloudScheduler';
import {
  acknowledgeAccountCampaignOutcome,
  createAccountScheduledCampaign,
  deleteAccountCloudConfig,
  deleteAccountScheduledCampaign,
  loadAccountCloudConfig,
  loadAccountScheduledCampaigns,
  rescheduleAccountScheduledCampaign,
  saveAccountCloudConfig,
  syncAccountScheduledCampaignStatus,
  updateAccountCloudQuota,
} from './lib/firestoreSync';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { RecipientsView } from './components/RecipientsView';
import { ComposeView } from './components/ComposeView';
import { SendView } from './components/SendView';
import { TemplatesView } from './components/TemplatesView';
import { ConfirmSendModal } from './components/ConfirmSendModal';
import { CloudSchedulerModal } from './components/CloudSchedulerModal';
import { ScheduleOutcomeModal } from './components/ScheduleOutcomeModal';
import { HeaderMailFlight } from './components/HeaderMailFlight';
import {
  EASE_OUT_EXPO,
  pageSlideVariants,
  reducedPageVariants,
  TAB_ORDER,
} from './components/MotionPrimitives';

const DEFAULT_TEMPLATE = STARTER_TEMPLATES[0];
const THEME_STORAGE_KEY = 'dispatch_theme_v1';

const TAB_META: Record<
  AppTab,
  {
    tag: string;
    tagTone: 'g' | 'i';
    headlineLead: string;
    headlineItalic: string;
    breadcrumb: string;
    subtitle: string;
  }
> = {
  recipients: {
    tag: 'Step 01 · Audience',
    tagTone: 'g',
    headlineLead: 'Import your list.',
    headlineItalic: 'Ready in seconds.',
    breadcrumb: 'Recipients',
    subtitle: 'Import contacts from CSV or Excel and map personalization columns.',
  },
  compose: {
    tag: 'Step 02 · Editor',
    tagTone: 'g',
    headlineLead: 'Craft every message.',
    headlineItalic: 'Make it personal.',
    breadcrumb: 'Compose',
    subtitle: 'Write rich-formatted emails with dynamic variables and inspect every recipient live.',
  },
  send: {
    tag: 'Step 03 · Dispatch',
    tagTone: 'g',
    headlineLead: 'Check every detail.',
    headlineItalic: 'Send with confidence.',
    breadcrumb: 'Review & Send',
    subtitle: 'Validate with a zero-send dry run or dispatch through your connected Gmail.',
  },
  templates: {
    tag: 'Library · Templates',
    tagTone: 'i',
    headlineLead: 'Reuse what works.',
    headlineItalic: 'One-click layouts.',
    breadcrumb: 'Templates',
    subtitle: 'Reusable messages stored locally in this browser alongside starter layouts.',
  },
};

interface BatchSnapshot {
  subject: string;
  body: string;
  format: 'plain' | 'html';
  fallbackName: string;
  replyTo: string;
  attachments: EmailAttachment[];
  delayMs: number;
}

interface PendingConfirmState {
  mode: 'bulk' | 'test' | 'schedule';
  recipients: Recipient[];
  recipientCountOverride?: number;
  attachmentCountOverride?: number;
  isRetry?: boolean;
  scheduledAt?: number;
  scheduledJobId?: string;
  snapshot?: BatchSnapshot;
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage read error
  }
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatTimeNow(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function DispatchMark() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--green)] text-white shadow-[2.5px_2.5px_0_var(--ink)] dark:text-[#0b0d10]">
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 5 2 12.5l7 2.5" />
        <path d="M21 5 14.5 21 9 15" />
        <path d="M21 5 9 15" />
      </svg>
    </span>
  );
}

export default function App() {
  const prefersReducedMotion = useReducedMotion();
  const [navState, setNavState] = useState<{ tab: AppTab; direction: number }>({
    tab: 'recipients',
    direction: 1,
  });
  const activeTab = navState.tab;
  const navDirection = navState.direction;

  const navigateToTab = useCallback((nextTab: AppTab) => {
    setNavState((prev) => {
      if (prev.tab === nextTab) return prev;
      const direction = TAB_ORDER[nextTab] >= TAB_ORDER[prev.tab] ? 1 : -1;
      return { tab: nextTab, direction };
    });
  }, []);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);

  // Sync Tailwind v4 .dark class on <html> and browser theme-color meta tag
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#121417' : '#F9F8F3');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write error
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Auth state
  const [user, setUser] = useState<GmailUser | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // CSV / Excel & Recipients state
  const [parsedCsv, setParsedCsv] = useState<ParsedCsvData | null>(null);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>({
    nameColumn: '',
    emailColumn: '',
  });
  const [recipients, setRecipients] = useState<Recipient[]>([]);

  // Composer state
  const [subject, setSubject] = useState(DEFAULT_TEMPLATE.subject);
  const [body, setBody] = useState(DEFAULT_TEMPLATE.body);
  const [format, setFormat] = useState<'plain' | 'html'>(DEFAULT_TEMPLATE.format);
  const [fallbackName, setFallbackName] = useState(DEFAULT_TEMPLATE.fallbackName);
  const [replyTo, setReplyTo] = useState('');
  const [attachments, setAttachments] = useState<EmailAttachment[]>([]);

  // Saved templates
  const [savedTemplates, setSavedTemplates] = useState<EmailTemplate[]>(() =>
    loadSavedTemplates()
  );

  // Dispatch & scheduling state
  const [delayMs, setDelayMs] = useState(1500);
  const [isSending, setIsSending] = useState(false);
  const [isDryRunLogs, setIsDryRunLogs] = useState(false);
  const [logs, setLogs] = useState<DeliveryLogEntry[]>([]);
  const [sentLast24h, setSentLast24h] = useState(0);
  const [confirmState, setConfirmState] = useState<PendingConfirmState | null>(null);
  const [scheduledCampaigns, setScheduledCampaigns] = useState<ScheduledCampaign[]>(() =>
    loadScheduledCampaigns()
  );
  const [cloudConfig, setCloudConfig] = useState<CloudSchedulerConfig | null>(null);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const stopRequestedRef = useRef(false);
  const isSendingRef = useRef(false);
  const scheduledCampaignsRef = useRef<ScheduledCampaign[]>(scheduledCampaigns);

  const activeAccountEmail = user?.email?.trim().toLowerCase() ?? null;

  const visibleScheduledCampaigns = useMemo(() => {
    if (!activeAccountEmail) return [];
    return scheduledCampaigns.filter(
      (c) => c.senderEmail.trim().toLowerCase() === activeAccountEmail
    );
  }, [scheduledCampaigns, activeAccountEmail]);

  const updateScheduledCampaigns = useCallback(
    (updater: (prev: ScheduledCampaign[]) => ScheduledCampaign[]) => {
      setScheduledCampaigns((prev) => {
        const next = updater(prev);
        scheduledCampaignsRef.current = next;
        persistScheduledCampaigns(next);
        return next;
      });
    },
    []
  );

  useEffect(() => {
    isSendingRef.current = isSending;
  }, [isSending]);

  useEffect(() => {
    setSentLast24h(getSentCountLast24h(user?.email));
  }, [user?.email]);

  // Initialize Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (firebaseUser) => {
        setUser({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
          photoURL: firebaseUser.photoURL,
        });
        setAuthError(null);
      },
      () => {
        setUser(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleSignIn = useCallback(async () => {
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser({
          uid: result.user.uid,
          displayName: result.user.displayName,
          email: result.user.email,
          photoURL: result.user.photoURL,
        });
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      if (!message.includes('popup-closed-by-user')) {
        setAuthError(message);
      }
    } finally {
      setIsAuthenticating(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    if (isSending) return;
    const prevEmail = user?.email?.trim().toLowerCase() ?? null;
    await logout();
    wipeAllLocalCloudSecrets();
    resetDraftSecret();
    clearLocalScheduledCampaignsForAccount(prevEmail);
    setUser(null);
    setAuthError(null);
    setCloudConfig(null);
    setCloudError(null);
    setCloudModalOpen(false);
    setConfirmState(null);
    setParsedCsv(null);
    setColumnMapping({ nameColumn: '', emailColumn: '' });
    setRecipients([]);
    setAttachments([]);
    setLogs([]);
    setIsDryRunLogs(false);
    updateScheduledCampaigns((prev) =>
      prev.filter(
        (c) =>
          c.dispatchMode !== 'cloud' &&
          (!prevEmail || c.senderEmail.trim().toLowerCase() !== prevEmail)
      )
    );
  }, [isSending, user?.email, updateScheduledCampaigns]);

  // CSV / Excel Import & Recipient handlers
  const applyParsedData = useCallback((parsed: ParsedCsvData) => {
    const detected = detectColumnMapping(parsed.headers, parsed.rows);
    const built = buildRecipientsFromCsv(parsed, detected);
    setParsedCsv(parsed);
    setColumnMapping(detected);
    setRecipients(built);
  }, []);

  const handleImportCsvText = useCallback(
    (csvText: string, fileName: string) => {
      applyParsedData(parseCsvText(csvText, fileName));
    },
    [applyParsedData]
  );

  const handleImportExcelBuffer = useCallback(
    (buffer: ArrayBuffer, fileName: string) => {
      applyParsedData(parseExcelArrayBuffer(buffer, fileName));
    },
    [applyParsedData]
  );

  const handleSelectExcelSheet = useCallback(
    (sheetName: string) => {
      if (!parsedCsv) return;
      applyParsedData(switchExcelSheet(parsedCsv, sheetName));
    },
    [parsedCsv, applyParsedData]
  );

  const handleUpdateColumnMapping = useCallback(
    (nextMapping: ColumnMapping) => {
      setColumnMapping(nextMapping);
      if (parsedCsv) {
        setRecipients(buildRecipientsFromCsv(parsedCsv, nextMapping));
      }
    },
    [parsedCsv]
  );

  const handleToggleSelect = useCallback((id: string) => {
    setRecipients((prev) =>
      prev.map((r) => (r.id === id && r.valid ? { ...r, selected: !r.selected } : r))
    );
  }, []);

  const handleToggleSelectAllValid = useCallback((selectAll: boolean) => {
    setRecipients((prev) =>
      prev.map((r) => (r.valid ? { ...r, selected: selectAll } : r))
    );
  }, []);

  const handleUpdateRecipient = useCallback((id: string, name: string, email: string) => {
    setRecipients((prev) =>
      revalidateRecipients(
        prev.map((r) => (r.id === id ? { ...r, name, email, selected: true } : r))
      )
    );
  }, []);

  const handleAddRecipient = useCallback((name: string, email: string) => {
    const newItem: Recipient = {
      id: `rcpt-manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      email,
      extra: {},
      valid: true,
      selected: true,
    };
    setRecipients((prev) => revalidateRecipients([newItem, ...prev]));
  }, []);

  const handleDeleteRecipient = useCallback((id: string) => {
    setRecipients((prev) => revalidateRecipients(prev.filter((r) => r.id !== id)));
  }, []);

  const handleRemoveInvalid = useCallback(() => {
    setRecipients((prev) => prev.filter((r) => r.valid));
  }, []);

  const handleClearAll = useCallback(() => {
    setParsedCsv(null);
    setColumnMapping({ nameColumn: '', emailColumn: '' });
    setRecipients([]);
  }, []);

  // Derived recipient values
  const selectedRecipients = useMemo(
    () => recipients.filter((r) => r.valid && r.selected),
    [recipients]
  );

  const extraColumns = useMemo(() => {
    if (!parsedCsv) return [];
    return parsedCsv.headers.filter(
      (h) => h !== columnMapping.nameColumn && h !== columnMapping.emailColumn
    );
  }, [parsedCsv, columnMapping]);

  // Saved templates handlers
  const handleSaveTemplate = useCallback(
    (title: string) => {
      const next: EmailTemplate = {
        id: `tpl-${Date.now()}`,
        title,
        subject,
        body,
        format,
        fallbackName,
        updatedAt: new Date().toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        }),
      };
      setSavedTemplates((prev) => {
        const updated = [next, ...prev];
        persistSavedTemplates(updated);
        return updated;
      });
    },
    [subject, body, format, fallbackName]
  );

  const handleLoadTemplate = useCallback(
    (tpl: EmailTemplate) => {
      setSubject(tpl.subject);
      setBody(tpl.body);
      setFormat(tpl.format);
      setFallbackName(tpl.fallbackName || 'there');
      navigateToTab('compose');
    },
    [navigateToTab]
  );

  const handleDuplicateTemplate = useCallback((tpl: EmailTemplate) => {
    const copy: EmailTemplate = {
      ...tpl,
      id: `tpl-${Date.now()}`,
      title: `${tpl.title} (Copy)`,
      updatedAt: new Date().toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      }),
    };
    setSavedTemplates((prev) => {
      const updated = [copy, ...prev];
      persistSavedTemplates(updated);
      return updated;
    });
  }, []);

  const handleDeleteTemplate = useCallback((id: string) => {
    setSavedTemplates((prev) => {
      const updated = prev.filter((t) => t.id !== id);
      persistSavedTemplates(updated);
      return updated;
    });
  }, []);

  // Confirmation triggers (MANDATORY before Gmail mutations)
  const handleRequestTestSend = useCallback(() => {
    if (!user?.email) return;
    const sampleSource = selectedRecipients[0];
    const testRecipient: Recipient = {
      id: `test-${Date.now()}`,
      name: sampleSource?.name || user.displayName || 'Test Recipient',
      email: user.email,
      extra: sampleSource?.extra ?? {},
      valid: true,
      selected: true,
    };
    setConfirmState({ mode: 'test', recipients: [testRecipient] });
  }, [user, selectedRecipients]);

  const handleRequestBulkSend = useCallback(() => {
    if (selectedRecipients.length === 0) return;
    setConfirmState({ mode: 'bulk', recipients: selectedRecipients });
  }, [selectedRecipients]);

  const handleSaveCloudConfig = useCallback(
    (next: CloudSchedulerConfig) => {
      if (!activeAccountEmail || !user?.uid) return;
      if (next.connectedEmail.trim().toLowerCase() !== activeAccountEmail) {
        setCloudError(
          `Relay account mismatch: signed in as ${activeAccountEmail}, not ${next.connectedEmail}.`
        );
        return;
      }
      resetDraftSecret();
      setCloudConfig(next);
      setCloudError(null);
      void saveAccountCloudConfig(user.uid, next).catch(() => {
        setCloudError(
          'Connected for this session, but could not save Cloud Auto-Send settings to your account.'
        );
      });
    },
    [activeAccountEmail, user?.uid]
  );

  const handleDisconnectCloud = useCallback(() => {
    wipeAllLocalCloudSecrets();
    resetDraftSecret();
    if (user?.uid) {
      void deleteAccountCloudConfig(user.uid).catch(() => {
        // Best-effort remote cleanup
      });
    }
    setCloudConfig(null);
    setCloudError(null);
  }, [user?.uid]);

  const syncCloudStatuses = useCallback(
    async (
      overrideConfig?: CloudSchedulerConfig,
      overrideEmail?: string,
      overrideUid?: string
    ) => {
      const targetConfig = overrideConfig ?? cloudConfig;
      const targetEmail = (overrideEmail ?? activeAccountEmail ?? '').trim().toLowerCase();
      const targetUid = overrideUid ?? user?.uid ?? null;
      if (!targetConfig || !targetEmail) return;
      setIsSyncingCloud(true);
      setCloudError(null);
      try {
        const result = await fetchCloudStatuses(targetConfig);
        const syncedAt = Date.now();
        const verifiedEmail =
          result.email && result.email.trim().toLowerCase() === targetEmail
            ? result.email.trim()
            : targetConfig.connectedEmail;
        const updatedConfig: CloudSchedulerConfig = {
          ...targetConfig,
          connectedEmail: verifiedEmail,
          remainingQuota: result.remainingQuota,
          lastSyncedAt: syncedAt,
        };
        setCloudConfig(updatedConfig);

        if (targetUid && result.remainingQuota !== targetConfig.remainingQuota) {
          void updateAccountCloudQuota(
            targetUid,
            updatedConfig.connectedEmail,
            updatedConfig.remainingQuota,
            syncedAt
          ).catch(() => {
            // Non-blocking quota metadata sync
          });
        }

        const remoteMap = new Map(result.jobs.map((j) => [j.id, j]));
        const transformCloudJob = (job: ScheduledCampaign): ScheduledCampaign => {
          if (
            job.dispatchMode !== 'cloud' ||
            job.senderEmail.trim().toLowerCase() !== targetEmail
          ) {
            return job;
          }
          const remote = remoteMap.get(job.id);
          if (!remote) return job;

          if (remote.status === 'completed') {
            const parts = [`${remote.sentCount} sent`];
            if (remote.failedCount > 0) parts.push(`${remote.failedCount} failed`);
            const finishedAt = remote.completedAt
              ? new Date(remote.completedAt).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })
              : 'Google Cloud';
            const errSuffix = remote.lastError ? ` · ${remote.lastError}` : '';
            return {
              ...job,
              recipientCount: job.recipientCount ?? (remote.totalCount || job.recipients.length),
              status: 'completed' as const,
              sentCount: remote.sentCount,
              failedCount: remote.failedCount,
              completedAt: remote.completedAt ?? job.completedAt ?? Date.now(),
              lastError: remote.lastError,
              outcomeNotified: job.outcomeNotified ?? false,
              statusNote: `Sent via Google Cloud (${finishedAt}) · ${parts.join(' · ')}${errSuffix}`,
            };
          }
          if (remote.status === 'dispatching') {
            return {
              ...job,
              recipientCount: job.recipientCount ?? (remote.totalCount || job.recipients.length),
              status: 'dispatching' as const,
              sentCount: remote.sentCount,
              failedCount: remote.failedCount,
              statusNote: `Google Cloud sending (${remote.sentCount}/${remote.totalCount} sent)…`,
            };
          }
          return {
            ...job,
            recipientCount: job.recipientCount ?? (remote.totalCount || job.recipients.length),
            scheduledAt: remote.scheduledAt || job.scheduledAt,
            status: 'scheduled' as const,
            statusNote: 'Queued on Google Cloud · Safe to close browser or turn off PC',
          };
        };

        const changedJobsForFirestore: ScheduledCampaign[] = [];
        for (const job of scheduledCampaignsRef.current) {
          if (
            job.dispatchMode !== 'cloud' ||
            job.senderEmail.trim().toLowerCase() !== targetEmail ||
            job.status === 'completed'
          ) {
            continue;
          }
          const updatedJob = transformCloudJob(job);
          const hasMaterialChange =
            updatedJob.status !== job.status ||
            updatedJob.sentCount !== job.sentCount ||
            updatedJob.failedCount !== job.failedCount ||
            updatedJob.scheduledAt !== job.scheduledAt ||
            updatedJob.lastError !== job.lastError;
          if (hasMaterialChange) {
            changedJobsForFirestore.push(updatedJob);
          }
        }

        updateScheduledCampaigns((prev) => prev.map(transformCloudJob));

        if (targetUid && changedJobsForFirestore.length > 0) {
          for (const changed of changedJobsForFirestore) {
            void syncAccountScheduledCampaignStatus(targetUid, changed).catch(() => {
              // Non-blocking remote status mirror
            });
          }
        }
      } catch (err: unknown) {
        setCloudError(
          err instanceof Error ? err.message : 'Unable to sync status from Google Cloud.'
        );
      } finally {
        setIsSyncingCloud(false);
      }
    },
    [cloudConfig, activeAccountEmail, user?.uid, updateScheduledCampaigns]
  );

  // Sync account-specific Cloud Auto-Send config & scheduled queue from Firestore across devices
  useEffect(() => {
    if (!activeAccountEmail || !user?.uid) {
      setCloudConfig(null);
      setCloudError(null);
      setCloudModalOpen(false);
      return;
    }

    let cancelled = false;
    const currentUid = user.uid;
    const currentEmail = activeAccountEmail;

    // Reset immediately on account switch so another account's relay never flashes
    setCloudConfig(null);
    setCloudError(null);

    const hydrateAccountFromFirestore = async () => {
      let resolvedConfig: CloudSchedulerConfig | null = null;
      // Pop & immediately wipe any legacy localStorage relay entry so secrets never linger on disk
      const legacyLocalConfig = popLegacyLocalCloudConfig(currentEmail);

      try {
        const remoteConfig = await loadAccountCloudConfig(currentUid);
        if (cancelled) return;

        if (remoteConfig) {
          resolvedConfig = remoteConfig;
          setCloudConfig(remoteConfig);
        } else if (
          legacyLocalConfig &&
          legacyLocalConfig.connectedEmail.trim().toLowerCase() === currentEmail
        ) {
          // One-time secure migration of a pre-hardening local relay into authenticated Firestore
          resolvedConfig = legacyLocalConfig;
          setCloudConfig(legacyLocalConfig);
          void saveAccountCloudConfig(currentUid, legacyLocalConfig).catch(() => {
            // Non-blocking background migration
          });
        } else {
          resolvedConfig = null;
          setCloudConfig(null);
        }
      } catch {
        // Do not fall back to unencrypted browser storage if Firestore is unreachable
        if (
          !cancelled &&
          legacyLocalConfig &&
          legacyLocalConfig.connectedEmail.trim().toLowerCase() === currentEmail
        ) {
          resolvedConfig = legacyLocalConfig;
          setCloudConfig(legacyLocalConfig);
        }
      }

      let mergedHasUnfinishedCloudJobs = false;

      try {
        const remoteCampaigns = await loadAccountScheduledCampaigns(currentUid);
        if (cancelled) return;

        const remoteIds = new Set(remoteCampaigns.map((c) => c.id));
        const currentSnapshot = scheduledCampaignsRef.current;
        const localOnlyCloudJobsToUpload = currentSnapshot.filter(
          (c) =>
            c.senderEmail.trim().toLowerCase() === currentEmail &&
            c.dispatchMode === 'cloud' &&
            !remoteIds.has(c.id)
        );

        mergedHasUnfinishedCloudJobs =
          remoteCampaigns.some((c) => c.status !== 'completed') ||
          localOnlyCloudJobsToUpload.some((c) => c.status !== 'completed');

        updateScheduledCampaigns((prev) => {
          const localById = new Map(prev.map((c) => [c.id, c]));
          const mergedForAccount: ScheduledCampaign[] = [];

          // Keep all non-cloud jobs, jobs belonging to other accounts, and un-migrated local cloud jobs
          const retainedOther = prev.filter((c) => {
            const sameAccount = c.senderEmail.trim().toLowerCase() === currentEmail;
            if (!sameAccount || c.dispatchMode !== 'cloud') return true;
            return !remoteIds.has(c.id);
          });

          for (const remote of remoteCampaigns) {
            const localMatch = localById.get(remote.id);
            const merged: ScheduledCampaign = localMatch
              ? {
                  ...localMatch,
                  ...remote,
                  recipients: localMatch.recipients,
                  attachments: localMatch.attachments,
                  recipientCount: remote.recipientCount ?? localMatch.recipients.length,
                  attachmentCount: remote.attachmentCount ?? localMatch.attachments.length,
                  outcomeNotified: Boolean(remote.outcomeNotified || localMatch.outcomeNotified),
                }
              : remote;
            mergedForAccount.push(merged);
          }

          return [...retainedOther, ...mergedForAccount].sort(
            (a, b) => a.scheduledAt - b.scheduledAt
          );
        });

        for (const legacyJob of localOnlyCloudJobsToUpload) {
          void createAccountScheduledCampaign(currentUid, legacyJob).catch(() => {
            // Non-blocking background sync
          });
        }
      } catch {
        // Fallback to locally cached queue if Firestore list fails
        mergedHasUnfinishedCloudJobs = scheduledCampaignsRef.current.some(
          (c) =>
            c.dispatchMode === 'cloud' &&
            c.senderEmail.trim().toLowerCase() === currentEmail &&
            c.status !== 'completed'
        );
      }

      if (!cancelled && resolvedConfig && mergedHasUnfinishedCloudJobs) {
        void syncCloudStatuses(resolvedConfig, currentEmail, currentUid);
      }
    };

    void hydrateAccountFromFirestore();

    return () => {
      cancelled = true;
    };
    // Intentionally triggers on account login/logout/switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, activeAccountEmail]);

  const handleRequestScheduleSend = useCallback(
    (scheduledAt: number) => {
      if (selectedRecipients.length === 0 || !user?.email) return;
      setConfirmState({
        mode: 'schedule',
        recipients: selectedRecipients,
        scheduledAt,
      });
    },
    [selectedRecipients, user?.email]
  );

  const handleRequestRetryFailed = useCallback(() => {
    const failedIds = new Set(logs.filter((l) => l.status === 'failed').map((l) => l.recipientId));
    const toRetry = recipients.filter((r) => failedIds.has(r.id) && r.valid);
    if (toRetry.length === 0) return;
    setConfirmState({ mode: 'bulk', recipients: toRetry, isRetry: true });
  }, [logs, recipients]);

  // Zero-send Dry Run simulation: renders templates & validates RFC-2822 MIME without sending
  const handleRunDryRun = useCallback(() => {
    if (selectedRecipients.length === 0 || isSending) return;
    setAuthError(null);
    setIsDryRunLogs(true);
    const simulatedAt = formatTimeNow();

    const simulatedLogs: DeliveryLogEntry[] = selectedRecipients.map((recipient) => {
      const subjectResult = renderTemplateString(subject, recipient, fallbackName);
      const bodyResult = renderTemplateString(body, recipient, fallbackName, {
        escapeHtml: format === 'html',
      });
      const unresolved = Array.from(
        new Set([...subjectResult.unresolvedTokens, ...bodyResult.unresolvedTokens])
      );

      const mimeCheck = validateMimeDryRun({
        toEmail: recipient.email,
        toName: recipient.name,
        fromEmail: user?.email || 'sender@gmail.com',
        fromName: user?.displayName || 'Sender',
        replyTo: replyTo.trim() || undefined,
        subject: subjectResult.rendered,
        body: bodyResult.rendered,
        format,
        attachments,
      });

      const allIssues = [
        ...mimeCheck.issues,
        ...(unresolved.length > 0 ? [`Unresolved placeholders: ${unresolved.join(', ')}`] : []),
      ];

      return {
        recipientId: recipient.id,
        name: recipient.name,
        email: recipient.email,
        status: allIssues.length === 0 ? 'dry-run-ok' : 'failed',
        sentAt: simulatedAt,
        error: allIssues.length > 0 ? allIssues.join(' · ') : undefined,
        previewSubject: subjectResult.rendered,
        previewBody: bodyResult.rendered,
        payloadBytes: mimeCheck.payloadBytes,
      };
    });

    setLogs(simulatedLogs);
  }, [
    selectedRecipients,
    isSending,
    subject,
    body,
    fallbackName,
    user,
    replyTo,
    format,
    attachments,
  ]);

  // Shared sequential Gmail dispatch runner (supports immediate & scheduled snapshots)
  const runEmailBatch = useCallback(
    async ({
      mode,
      queue,
      isRetry,
      snapshot,
    }: {
      mode: 'bulk' | 'test';
      queue: Recipient[];
      isRetry?: boolean;
      snapshot: BatchSnapshot;
    }): Promise<{
      sentCount: number;
      failedCount: number;
      skippedCount: number;
      authExpired: boolean;
    }> => {
      const token = await getAccessToken();
      if (!token) {
        setUser(null);
        setAuthError('Your Gmail session expired. Please sign in with Google again to send.');
        return { sentCount: 0, failedCount: 0, skippedCount: queue.length, authExpired: true };
      }

      stopRequestedRef.current = false;
      isSendingRef.current = true;
      setIsSending(true);
      setIsDryRunLogs(false);
      setAuthError(null);

      if (isRetry) {
        const retryIds = new Set(queue.map((r) => r.id));
        setLogs((prev) =>
          prev.map((entry) =>
            retryIds.has(entry.recipientId)
              ? { ...entry, status: 'pending', error: undefined }
              : entry
          )
        );
      } else {
        const initialLogs: DeliveryLogEntry[] = queue.map((r) => ({
          recipientId: r.id,
          name: mode === 'test' ? `${r.name} (Test)` : r.name,
          email: r.email,
          status: 'pending',
        }));
        setLogs(mode === 'test' ? (prev) => [...initialLogs, ...prev] : initialLogs);
      }

      let sentCount = 0;
      let failedCount = 0;
      let skippedCount = 0;
      let authExpired = false;

      for (let i = 0; i < queue.length; i++) {
        const recipient = queue[i];

        if (stopRequestedRef.current) {
          const remaining = queue.slice(i);
          skippedCount += remaining.length;
          const remainingIds = new Set(remaining.map((r) => r.id));
          setLogs((prev) =>
            prev.map((entry) =>
              remainingIds.has(entry.recipientId) && entry.status === 'pending'
                ? { ...entry, status: 'skipped', error: 'Stopped by user' }
                : entry
            )
          );
          break;
        }

        setLogs((prev) =>
          prev.map((entry) =>
            entry.recipientId === recipient.id ? { ...entry, status: 'sending' } : entry
          )
        );

        const renderedSubject = renderTemplateString(
          snapshot.subject,
          recipient,
          snapshot.fallbackName
        ).rendered;
        const renderedBody = renderTemplateString(
          snapshot.body,
          recipient,
          snapshot.fallbackName,
          {
            escapeHtml: snapshot.format === 'html',
          }
        ).rendered;

        try {
          const result = await sendGmailMessage({
            accessToken: token,
            toEmail: recipient.email,
            toName: recipient.name,
            fromEmail: user?.email,
            fromName: user?.displayName,
            replyTo: snapshot.replyTo.trim() || undefined,
            subject: mode === 'test' ? `[Test] ${renderedSubject}` : renderedSubject,
            body: renderedBody,
            format: snapshot.format,
            attachments: snapshot.attachments,
          });

          sentCount += 1;
          setSentLast24h(getSentCountLast24h(user?.email));

          setLogs((prev) =>
            prev.map((entry) =>
              entry.recipientId === recipient.id
                ? {
                    ...entry,
                    status: 'sent',
                    sentAt: formatTimeNow(),
                    messageId: result.id,
                    error: undefined,
                  }
                : entry
            )
          );
        } catch (err: unknown) {
          failedCount += 1;
          const isExpired = err instanceof GmailApiError && err.isAuthExpired;
          const isRateLimited = err instanceof GmailApiError && err.isRateLimited;
          const message =
            err instanceof Error ? err.message : 'Unexpected error while sending via Gmail.';

          setLogs((prev) =>
            prev.map((entry) =>
              entry.recipientId === recipient.id
                ? { ...entry, status: 'failed', sentAt: formatTimeNow(), error: message }
                : entry
            )
          );

          if (isExpired || isRateLimited) {
            if (isExpired) {
              authExpired = true;
              clearAccessToken();
              setUser(null);
              setAuthError(
                'Your Gmail access token expired mid-send. Sign in with Google again and use "Retry failed" to finish.'
              );
            } else {
              setAuthError(
                'Gmail reported a sending rate limit. Remaining emails were paused automatically to protect your account—wait before retrying.'
              );
            }

            const remaining = queue.slice(i + 1);
            skippedCount += remaining.length;
            const remainingIds = new Set(remaining.map((r) => r.id));
            setLogs((prev) =>
              prev.map((entry) =>
                remainingIds.has(entry.recipientId) && entry.status === 'pending'
                  ? {
                      ...entry,
                      status: 'skipped',
                      error: isExpired ? 'Session expired' : 'Paused for Gmail rate limit',
                    }
                  : entry
              )
            );
            break;
          }
        }

        if (i < queue.length - 1 && !stopRequestedRef.current && snapshot.delayMs > 0) {
          await sleep(snapshot.delayMs);
        }
      }

      isSendingRef.current = false;
      setIsSending(false);
      return { sentCount, failedCount, skippedCount, authExpired };
    },
    [user]
  );

  // Dispatch a scheduled campaign snapshot automatically when due (or on manual trigger)
  const dispatchScheduledCampaign = useCallback(
    async (job: ScheduledCampaign) => {
      if (isSendingRef.current) return;

      const token = await getAccessToken();
      if (!token) {
        updateScheduledCampaigns((prev) =>
          prev.map((c) =>
            c.id === job.id
              ? {
                  ...c,
                  status: 'auth-required',
                  statusNote:
                    'Gmail session expired before scheduled time. Sign in and click Reconnect & Send.',
                }
              : c
          )
        );
        setAuthError(
          `Scheduled campaign "${job.subject || 'Untitled'}" paused because your Gmail token expired. Reconnect to send.`
        );
        return;
      }

      updateScheduledCampaigns((prev) =>
        prev.map((c) =>
          c.id === job.id
            ? { ...c, status: 'dispatching', statusNote: 'Dispatching scheduled batch now…' }
            : c
        )
      );

      const summary = await runEmailBatch({
        mode: 'bulk',
        queue: job.recipients,
        snapshot: {
          subject: job.subject,
          body: job.body,
          format: job.format,
          fallbackName: job.fallbackName,
          replyTo: job.replyTo,
          attachments: job.attachments,
          delayMs: job.delayMs,
        },
      });

      updateScheduledCampaigns((prev) =>
        prev.map((c) => {
          if (c.id !== job.id) return c;
          if (summary.authExpired && summary.sentCount === 0) {
            return {
              ...c,
              status: 'auth-required',
              sentCount: 0,
              failedCount: c.recipients.length,
              outcomeNotified: false,
              statusNote: 'Gmail session expired before sending. Reconnect to dispatch.',
            };
          }
          const parts = [`${summary.sentCount} sent`];
          if (summary.failedCount > 0) parts.push(`${summary.failedCount} failed`);
          if (summary.skippedCount > 0) parts.push(`${summary.skippedCount} stopped`);
          return {
            ...c,
            status: 'completed',
            sentCount: summary.sentCount,
            failedCount: summary.failedCount,
            completedAt: Date.now(),
            outcomeNotified: true,
            statusNote: `Finished at ${formatTimeNow()} · ${parts.join(' · ')}`,
          };
        })
      );
    },
    [runEmailBatch, updateScheduledCampaigns]
  );

  // Execute Gmail API send OR arm scheduled dispatch after explicit modal confirmation
  const executeConfirmedSend = useCallback(async () => {
    if (!confirmState) return;
    const {
      mode,
      recipients: queue,
      isRetry,
      scheduledAt,
      scheduledJobId,
      snapshot,
    } = confirmState;
    setConfirmState(null);

    const activeSnapshot: BatchSnapshot = snapshot ?? {
      subject,
      body,
      format,
      fallbackName,
      replyTo,
      attachments,
      delayMs,
    };

    if (mode === 'schedule' && scheduledAt) {
      const jobId = `sched-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      if (cloudConfig) {
        setIsCloudBusy(true);
        setCloudError(null);
        try {
          const preparedMessages = queue.map((recipient) => {
            const renderedSubject = renderTemplateString(
              activeSnapshot.subject,
              recipient,
              activeSnapshot.fallbackName
            ).rendered;
            const renderedBody = renderTemplateString(
              activeSnapshot.body,
              recipient,
              activeSnapshot.fallbackName,
              { escapeHtml: activeSnapshot.format === 'html' }
            ).rendered;

            return {
              to: recipient.email,
              subject: renderedSubject,
              textBody:
                activeSnapshot.format === 'html'
                  ? stripHtmlToText(renderedBody) || renderedBody
                  : renderedBody,
              htmlBody:
                activeSnapshot.format === 'html' ? formatHtmlBody(renderedBody) : undefined,
            };
          });

          const res = await scheduleOnCloud(cloudConfig, {
            id: jobId,
            scheduledAt,
            subject: activeSnapshot.subject,
            delayMs: activeSnapshot.delayMs,
            replyTo: activeSnapshot.replyTo.trim(),
            fromName: user?.displayName || '',
            attachments: serializeAttachmentsForCloud(activeSnapshot.attachments),
            messages: preparedMessages,
          });

          const syncedAt = Date.now();
          const updatedCloud: CloudSchedulerConfig = {
            ...cloudConfig,
            remainingQuota: res.remainingQuota,
            lastSyncedAt: syncedAt,
          };
          setCloudConfig(updatedCloud);

          const nextJob: ScheduledCampaign = {
            id: jobId,
            scheduledAt,
            createdAt: syncedAt,
            senderEmail: user?.email || cloudConfig.connectedEmail,
            subject: activeSnapshot.subject,
            body: activeSnapshot.body,
            format: activeSnapshot.format,
            fallbackName: activeSnapshot.fallbackName,
            replyTo: activeSnapshot.replyTo,
            delayMs: activeSnapshot.delayMs,
            recipients: queue.map((r) => ({ ...r, extra: { ...r.extra } })),
            attachments: [...activeSnapshot.attachments],
            recipientCount: queue.length,
            attachmentCount: activeSnapshot.attachments.length,
            status: 'scheduled',
            statusNote: 'Queued on Google Cloud · Safe to close browser or turn off PC',
            dispatchMode: 'cloud',
            outcomeNotified: false,
          };

          updateScheduledCampaigns((prev) =>
            [nextJob, ...prev].sort((a, b) => a.scheduledAt - b.scheduledAt)
          );
          if (user?.uid) {
            void createAccountScheduledCampaign(user.uid, nextJob).catch(() => {
              // Non-blocking Firestore mirror
            });
            void updateAccountCloudQuota(
              user.uid,
              updatedCloud.connectedEmail,
              updatedCloud.remainingQuota,
              syncedAt
            ).catch(() => {
              // Non-blocking quota update
            });
          }
          setNowMs(Date.now());
        } catch (err: unknown) {
          setCloudError(
            err instanceof Error
              ? err.message
              : 'Could not queue scheduled campaign on Google Cloud.'
          );
        } finally {
          setIsCloudBusy(false);
        }
        return;
      }

      const nextJob: ScheduledCampaign = {
        id: jobId,
        scheduledAt,
        createdAt: Date.now(),
        senderEmail: user?.email || '',
        subject: activeSnapshot.subject,
        body: activeSnapshot.body,
        format: activeSnapshot.format,
        fallbackName: activeSnapshot.fallbackName,
        replyTo: activeSnapshot.replyTo,
        delayMs: activeSnapshot.delayMs,
        recipients: queue.map((r) => ({ ...r, extra: { ...r.extra } })),
        attachments: [...activeSnapshot.attachments],
        status: 'scheduled',
        dispatchMode: 'browser',
      };
      updateScheduledCampaigns((prev) =>
        [nextJob, ...prev].sort((a, b) => a.scheduledAt - b.scheduledAt)
      );
      setNowMs(Date.now());
      return;
    }

    if (scheduledJobId) {
      const found = scheduledCampaigns.find((c) => c.id === scheduledJobId);
      if (found) {
        if (found.dispatchMode === 'cloud' && cloudConfig) {
          setIsCloudBusy(true);
          setCloudError(null);
          updateScheduledCampaigns((prev) =>
            prev.map((c) =>
              c.id === found.id
                ? {
                    ...c,
                    status: 'dispatching' as const,
                    statusNote: 'Triggering immediate send on Google Cloud…',
                  }
                : c
            )
          );
          try {
            const res = await sendCloudJobNow(cloudConfig, found.id);
            const remote = res.job;
            const nextJobState: ScheduledCampaign =
              remote && remote.status === 'completed'
                ? {
                    ...found,
                    status: 'completed' as const,
                    sentCount: remote.sentCount,
                    failedCount: remote.failedCount,
                    completedAt: remote.completedAt ?? Date.now(),
                    lastError: remote.lastError,
                    outcomeNotified: true,
                    statusNote: `Sent via Google Cloud · ${remote.sentCount} sent${
                      remote.failedCount > 0 ? ` · ${remote.failedCount} failed` : ''
                    }`,
                  }
                : {
                    ...found,
                    status: 'dispatching' as const,
                    statusNote:
                      'Dispatching on Google Cloud… Click Sync cloud status to refresh.',
                  };
            updateScheduledCampaigns((prev) =>
              prev.map((c) => (c.id === found.id ? nextJobState : c))
            );
            if (user?.uid) {
              void syncAccountScheduledCampaignStatus(user.uid, nextJobState).catch(() => {
                // Non-blocking remote status mirror
              });
            }
          } catch (err: unknown) {
            setCloudError(
              err instanceof Error ? err.message : 'Unable to trigger cloud dispatch.'
            );
            updateScheduledCampaigns((prev) =>
              prev.map((c) =>
                c.id === found.id ? { ...c, status: 'scheduled' as const } : c
              )
            );
          } finally {
            setIsCloudBusy(false);
          }
          return;
        }
        await dispatchScheduledCampaign(found);
        return;
      }
    }

    await runEmailBatch({
      mode: mode === 'test' ? 'test' : 'bulk',
      queue,
      isRetry,
      snapshot: activeSnapshot,
    });
  }, [
    confirmState,
    subject,
    body,
    format,
    fallbackName,
    replyTo,
    attachments,
    delayMs,
    user?.uid,
    user?.email,
    user?.displayName,
    cloudConfig,
    updateScheduledCampaigns,
    scheduledCampaigns,
    dispatchScheduledCampaign,
    runEmailBatch,
  ]);

  const handleCancelScheduled = useCallback(
    async (id: string) => {
      const target = scheduledCampaigns.find((c) => c.id === id);
      if (target?.dispatchMode === 'cloud' && target.status !== 'completed' && cloudConfig) {
        setCloudError(null);
        try {
          await cancelOnCloud(cloudConfig, id);
        } catch (err: unknown) {
          setCloudError(
            err instanceof Error
              ? err.message
              : 'Removed locally, but could not cancel the remote Google Cloud trigger.'
          );
        }
      }
      updateScheduledCampaigns((prev) => prev.filter((c) => c.id !== id));
      if (user?.uid && target?.dispatchMode === 'cloud') {
        void deleteAccountScheduledCampaign(user.uid, id).catch(() => {
          // Non-blocking remote cleanup
        });
      }
    },
    [scheduledCampaigns, cloudConfig, user?.uid, updateScheduledCampaigns]
  );

  const handleRescheduleCampaign = useCallback(
    async (id: string, nextScheduledAt: number) => {
      const target = scheduledCampaigns.find((c) => c.id === id);
      if (target?.dispatchMode === 'cloud' && cloudConfig) {
        setCloudError(null);
        try {
          await rescheduleOnCloud(cloudConfig, id, nextScheduledAt);
        } catch (err: unknown) {
          setCloudError(
            err instanceof Error
              ? err.message
              : 'Could not update the scheduled time on Google Cloud.'
          );
          return;
        }
      }
      const nextNote =
        target?.dispatchMode === 'cloud'
          ? 'Queued on Google Cloud · Safe to close browser or turn off PC'
          : undefined;
      updateScheduledCampaigns((prev) =>
        prev
          .map((c) =>
            c.id === id
              ? {
                  ...c,
                  scheduledAt: nextScheduledAt,
                  status: 'scheduled' as const,
                  statusNote:
                    c.dispatchMode === 'cloud'
                      ? 'Queued on Google Cloud · Safe to close browser or turn off PC'
                      : undefined,
                }
              : c
          )
          .sort((a, b) => a.scheduledAt - b.scheduledAt)
      );
      if (user?.uid && target?.dispatchMode === 'cloud') {
        void rescheduleAccountScheduledCampaign(
          user.uid,
          id,
          nextScheduledAt,
          nextNote ?? ''
        ).catch(() => {
          // Non-blocking remote sync
        });
      }
      setNowMs(Date.now());
    },
    [scheduledCampaigns, cloudConfig, user?.uid, updateScheduledCampaigns]
  );

  const handleSendScheduledNow = useCallback(
    async (id: string) => {
      const job = scheduledCampaigns.find((c) => c.id === id);
      if (!job || isSendingRef.current) return;

      if (job.dispatchMode === 'cloud' && cloudConfig) {
        setConfirmState({
          mode: 'bulk',
          recipients: job.recipients,
          recipientCountOverride: job.recipientCount ?? job.recipients.length,
          attachmentCountOverride: job.attachmentCount ?? job.attachments.length,
          scheduledJobId: job.id,
          snapshot: {
            subject: job.subject,
            body: job.body,
            format: job.format,
            fallbackName: job.fallbackName,
            replyTo: job.replyTo,
            attachments: job.attachments,
            delayMs: job.delayMs,
          },
        });
        return;
      }

      let token = await getAccessToken();
      if (!token) {
        setIsAuthenticating(true);
        setAuthError(null);
        try {
          const result = await googleSignIn();
          if (result) {
            setUser({
              uid: result.user.uid,
              displayName: result.user.displayName,
              email: result.user.email,
              photoURL: result.user.photoURL,
            });
            token = result.accessToken;
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unable to reconnect Gmail.';
          if (!msg.includes('popup-closed-by-user')) setAuthError(msg);
          return;
        } finally {
          setIsAuthenticating(false);
        }
      }

      if (!token) return;

      setConfirmState({
        mode: 'bulk',
        recipients: job.recipients,
        scheduledJobId: job.id,
        snapshot: {
          subject: job.subject,
          body: job.body,
          format: job.format,
          fallbackName: job.fallbackName,
          replyTo: job.replyTo,
          attachments: job.attachments,
          delayMs: job.delayMs,
        },
      });
    },
    [scheduledCampaigns, cloudConfig]
  );

  const handleClearCompletedScheduled = useCallback(() => {
    if (!activeAccountEmail) return;
    const completedCloudIds = scheduledCampaignsRef.current
      .filter(
        (c) =>
          c.status === 'completed' &&
          c.dispatchMode === 'cloud' &&
          c.senderEmail.trim().toLowerCase() === activeAccountEmail
      )
      .map((c) => c.id);

    updateScheduledCampaigns((prev) =>
      prev.filter(
        (c) =>
          !(
            c.status === 'completed' &&
            c.senderEmail.trim().toLowerCase() === activeAccountEmail
          )
      )
    );
    if (user?.uid && completedCloudIds.length > 0) {
      for (const jobId of completedCloudIds) {
        void deleteAccountScheduledCampaign(user.uid, jobId).catch(() => {
          // Non-blocking remote cleanup
        });
      }
    }
  }, [activeAccountEmail, user?.uid, updateScheduledCampaigns]);

  const handleDismissOutcomePopup = useCallback(
    (navigateToSendTab = false) => {
      if (!activeAccountEmail) return;
      const acknowledgedCloudIds = scheduledCampaignsRef.current
        .filter(
          (c) =>
            c.dispatchMode === 'cloud' &&
            c.senderEmail.trim().toLowerCase() === activeAccountEmail &&
            !c.outcomeNotified &&
            (c.status === 'completed' || c.status === 'missed' || c.status === 'auth-required')
        )
        .map((c) => c.id);

      updateScheduledCampaigns((prev) =>
        prev.map((c) => {
          if (
            c.senderEmail.trim().toLowerCase() === activeAccountEmail &&
            !c.outcomeNotified &&
            (c.status === 'completed' || c.status === 'missed' || c.status === 'auth-required')
          ) {
            return { ...c, outcomeNotified: true };
          }
          return c;
        })
      );
      if (user?.uid && acknowledgedCloudIds.length > 0) {
        for (const jobId of acknowledgedCloudIds) {
          void acknowledgeAccountCampaignOutcome(user.uid, jobId).catch(() => {
            // Non-blocking remote acknowledgment
          });
        }
      }
      if (navigateToSendTab) {
        navigateToTab('send');
      }
    },
    [activeAccountEmail, user?.uid, updateScheduledCampaigns, navigateToTab]
  );

  const pendingOutcomeCampaigns = useMemo(() => {
    if (!activeAccountEmail) return [];
    return visibleScheduledCampaigns.filter(
      (c) =>
        !c.outcomeNotified &&
        (c.status === 'completed' || c.status === 'missed' || c.status === 'auth-required')
    );
  }, [activeAccountEmail, visibleScheduledCampaigns]);

  const armedScheduledCampaigns = useMemo(
    () =>
      visibleScheduledCampaigns
        .filter((c) => c.status === 'scheduled')
        .sort((a, b) => a.scheduledAt - b.scheduledAt),
    [visibleScheduledCampaigns]
  );
  const armedBrowserCampaigns = useMemo(
    () => armedScheduledCampaigns.filter((c) => c.dispatchMode !== 'cloud'),
    [armedScheduledCampaigns]
  );
  const nextArmedCampaign = armedScheduledCampaigns[0] ?? null;
  const nextBrowserCampaign = armedBrowserCampaigns[0] ?? null;
  const hasActiveCloudJobs = useMemo(
    () =>
      visibleScheduledCampaigns.some(
        (c) => c.dispatchMode === 'cloud' && c.status !== 'completed'
      ),
    [visibleScheduledCampaigns]
  );

  const hasDueCloudJobs = useMemo(
    () =>
      visibleScheduledCampaigns.some(
        (c) =>
          c.dispatchMode === 'cloud' &&
          c.status !== 'completed' &&
          (c.status === 'dispatching' || c.scheduledAt <= nowMs)
      ),
    [visibleScheduledCampaigns, nowMs]
  );

  // Automatically sync remote cloud statuses when opening Review & Send
  useEffect(() => {
    if (activeTab === 'send' && cloudConfig && hasActiveCloudJobs) {
      void syncCloudStatuses();
    }
  }, [activeTab, cloudConfig?.webAppUrl, hasActiveCloudJobs]);

  // Gently poll Google Cloud every 30s while a cloud campaign is due or currently dispatching
  useEffect(() => {
    if (!cloudConfig || !hasDueCloudJobs) return;
    const id = window.setInterval(() => {
      void syncCloudStatuses();
    }, 30000);
    return () => window.clearInterval(id);
  }, [cloudConfig, hasDueCloudJobs, syncCloudStatuses]);

  // 1-second clock & automatic browser-tab scheduled dispatch trigger
  useEffect(() => {
    const needsTick = activeTab === 'send' || armedScheduledCampaigns.length > 0;
    if (!needsTick) return;

    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (
        !isSendingRef.current &&
        nextBrowserCampaign &&
        nextBrowserCampaign.scheduledAt <= current
      ) {
        void dispatchScheduledCampaign(nextBrowserCampaign);
      }
    };

    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [
    activeTab,
    armedScheduledCampaigns.length,
    nextBrowserCampaign,
    dispatchScheduledCampaign,
  ]);

  // Warn before closing tab ONLY if a browser-tab scheduled dispatch is armed (cloud jobs run with PC off)
  useEffect(() => {
    if (armedBrowserCampaigns.length === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [armedBrowserCampaigns.length]);

  const confirmSubjectPreview = useMemo(() => {
    const activeSubj = confirmState?.snapshot?.subject ?? subject;
    const activeFallback = confirmState?.snapshot?.fallbackName ?? fallbackName;
    if (!confirmState || confirmState.recipients.length === 0) return activeSubj;
    const first = confirmState.recipients[0];
    const rendered = renderTemplateString(activeSubj, first, activeFallback).rendered;
    return confirmState.mode === 'test' ? `[Test] ${rendered}` : rendered;
  }, [confirmState, subject, fallbackName]);

  const workflowItems: Array<{
    id: AppTab;
    step: string;
    label: string;
    icon: typeof Users;
    meta?: string;
  }> = [
    {
      id: 'recipients',
      step: '01',
      label: 'Recipients',
      icon: Users,
      meta: recipients.length > 0 ? String(selectedRecipients.length) : undefined,
    },
    {
      id: 'compose',
      step: '02',
      label: 'Compose',
      icon: FilePenLine,
      meta:
        attachments.length > 0
          ? `${attachments.length} file${attachments.length === 1 ? '' : 's'}`
          : undefined,
    },
    {
      id: 'send',
      step: '03',
      label: 'Review & Send',
      icon: Send,
      meta: armedScheduledCampaigns.length > 0 ? `${armedScheduledCampaigns.length} sched` : undefined,
    },
  ];

  const userInitial = (user?.displayName || user?.email || 'G')[0].toUpperCase();

  return (
    <div className="relative min-h-screen bg-[var(--paper)] text-[var(--ink)] flex overflow-x-clip">
      {/* Mobile Sidebar Backdrop */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-30 bg-[#15171b]/50 backdrop-blur-[2px] dark:bg-black/75 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Left Paper & Ink Sidebar Rail (262px) */}
      <aside
        className={`fg-sidebar fixed inset-y-0 left-0 z-40 flex w-[262px] flex-col transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Zone */}
        <div className="flex h-16 items-center justify-between border-b-[1.5px] border-[var(--ink)] px-5">
          <button
            type="button"
            onClick={() => navigateToTab('recipients')}
            className="group flex items-center gap-2.5 min-w-0 focus:outline-none"
          >
            <span className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105">
              <DispatchMark />
            </span>
            <span className="font-display text-[19px] font-black tracking-[-0.035em] text-[var(--ink)] whitespace-nowrap shrink-0">
              BatchMail
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg border-[1.5px] border-[var(--ink)] p-1 text-[var(--ink)] transition-colors hover:bg-[var(--row-hover)] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Workflow Navigation with Shared layoutId Spring Glide Pill */}
        <nav className="flex-1 overflow-y-auto px-3.5 py-5 space-y-6" aria-label="Workspace navigation">
          <div className="space-y-1.5">
            <div className="px-2.5 pb-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--mute)]">
              Campaign workflow
            </div>
            {workflowItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateToTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`group relative z-0 flex w-full items-center justify-between gap-2 rounded-[11px] px-3 py-2.5 text-[13.5px] font-semibold transition-all duration-150 whitespace-nowrap active:scale-[0.985] ${
                    active
                      ? 'text-[var(--ink)]'
                      : 'text-[var(--mute)] hover:bg-[var(--row-hover)] hover:text-[var(--ink)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="active-sidebar-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      aria-hidden="true"
                      className="absolute inset-0 -z-10 rounded-[11px] border-[1.5px] border-[var(--ink)] bg-[var(--green-soft)] shadow-[3px_3px_0_var(--ink)]"
                    />
                  )}
                  <span className="flex items-center gap-2.5 truncate">
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                        active
                          ? 'text-[var(--green-ink)]'
                          : 'text-[var(--mute)] group-hover:text-[var(--ink)]'
                      }`}
                    >
                      {item.step}
                    </span>
                    <Icon
                      className={`h-[15px] w-[15px] shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${
                        active ? 'text-[var(--green-ink)]' : 'opacity-80 group-hover:opacity-100'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.meta && (
                    <span
                      className={`rounded-full border border-[var(--ink)] px-2 py-0.5 font-mono text-[10.5px] font-semibold leading-none tabular-nums ${
                        active
                          ? 'bg-[var(--card)] text-[var(--ink)]'
                          : 'bg-[var(--card-alt)] text-[var(--mute)]'
                      }`}
                    >
                      {item.meta}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t-[1.5px] border-[var(--line)] pt-5 space-y-1.5">
            <div className="px-2.5 pb-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--mute)]">
              Library
            </div>
            <button
              type="button"
              onClick={() => {
                navigateToTab('templates');
                setMobileMenuOpen(false);
              }}
              className={`group relative z-0 flex w-full items-center justify-between gap-2 rounded-[11px] px-3 py-2.5 text-[13.5px] font-semibold transition-all duration-150 whitespace-nowrap active:scale-[0.985] ${
                activeTab === 'templates'
                  ? 'text-[var(--ink)]'
                  : 'text-[var(--mute)] hover:bg-[var(--row-hover)] hover:text-[var(--ink)]'
              }`}
            >
              {activeTab === 'templates' && (
                <motion.span
                  layoutId="active-sidebar-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-[11px] border-[1.5px] border-[var(--ink)] bg-[var(--indigo-soft)] shadow-[3px_3px_0_var(--indigo)]"
                />
              )}
              <span className="flex items-center gap-2.5 truncate">
                <Bookmark
                  className={`h-[15px] w-[15px] shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${
                    activeTab === 'templates'
                      ? 'text-[var(--indigo-ink)]'
                      : 'opacity-80 group-hover:opacity-100'
                  }`}
                />
                <span className="truncate">Saved Templates</span>
              </span>
              {savedTemplates.length > 0 && (
                <span
                  className={`rounded-full border border-[var(--ink)] px-2 py-0.5 font-mono text-[10.5px] font-semibold leading-none tabular-nums ${
                    activeTab === 'templates'
                      ? 'bg-[var(--card)] text-[var(--ink)]'
                      : 'bg-[var(--card-alt)] text-[var(--mute)]'
                  }`}
                >
                  {savedTemplates.length}
                </span>
              )}
            </button>
          </div>
        </nav>

        {/* Live Campaign Summary */}
        <div className="fg-subsurface border-t-[1.5px] border-[var(--ink)] px-4 py-3">
          <div className="space-y-1.5 text-[12px]">
            <div className="flex items-center justify-between text-[var(--mute)]">
              <span>Selected contacts</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                {selectedRecipients.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-[var(--mute)]">
              <span>Fixed attachments</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                {attachments.length}
              </span>
            </div>
            {armedScheduledCampaigns.length > 0 && (
              <div className="flex items-center justify-between text-[var(--indigo-ink)]">
                <span>Scheduled</span>
                <span className="font-mono font-semibold tabular-nums">
                  {armedScheduledCampaigns.length} armed
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Gmail Account Footer */}
        <div className="border-t-[1.5px] border-[var(--ink)] bg-[var(--card)] p-4">
          {user ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Gmail account'}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 shrink-0 rounded-full border-[1.5px] border-[var(--ink)] object-cover"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--green)] font-display text-xs font-black text-white dark:text-[#0b0d10]">
                    {userInitial}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-[var(--ink)]">
                    {user.displayName || 'Connected Gmail'}
                  </div>
                  <div className="truncate font-mono text-[11px] text-[var(--mute)]">
                    {user.email}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isSending || isAuthenticating}
                  onClick={handleSignIn}
                  className="btn-glass-kinetic inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Switch</span>
                </button>
                <button
                  type="button"
                  disabled={isSending}
                  onClick={handleSignOut}
                  className="btn-danger-kinetic inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-[12px] leading-snug text-[var(--mute)]">
                Connect any Gmail account to dispatch personalized emails.
              </p>
              <GoogleSignInButton
                onClick={handleSignIn}
                disabled={isAuthenticating}
                label={isAuthenticating ? 'Connecting…' : 'Sign in with Google'}
                fullWidth
              />
              {authError && activeTab !== 'send' && (
                <p role="alert" className="text-[12px] leading-snug text-[var(--red-ink)]">
                  {authError}
                </p>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Paper & Ink Header */}
        <header className="fg-header sticky top-0 z-20 flex h-16 items-center justify-between gap-6 px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="btn-glass-kinetic inline-flex h-9 w-9 items-center justify-center lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 font-mono text-xs">
              <span className="hidden font-semibold uppercase tracking-[0.08em] text-[var(--mute)] sm:inline">
                BatchMail
              </span>
              <span className="hidden text-[var(--mute)] sm:inline">/</span>
              <span className="truncate font-semibold text-[var(--ink)]">
                {TAB_META[activeTab].breadcrumb}
              </span>
              {parsedCsv && (
                <>
                  <span className="hidden text-[var(--mute)] md:inline">·</span>
                  <span className="hidden truncate rounded-full border border-[var(--ink)] bg-[var(--card)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink)] md:inline max-w-[220px]">
                    {parsedCsv.fileName}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {nextArmedCampaign && (
              <button
                type="button"
                onClick={() => navigateToTab('send')}
                title="View scheduled email queue"
                className="btn-indigo-kinetic hidden sm:inline-flex h-9 items-center gap-1.5 px-3 text-xs font-bold whitespace-nowrap shrink-0 tabular-nums"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                <span className="font-mono">
                  Next: {formatCountdown(nextArmedCampaign.scheduledAt, nowMs)}
                </span>
              </button>
            )}

            {!user ? (
              <GoogleSignInButton
                onClick={handleSignIn}
                disabled={isAuthenticating}
                label={isAuthenticating ? 'Connecting…' : 'Sign in with Google'}
              />
            ) : activeTab !== 'send' ? (
              <button
                type="button"
                onClick={() => navigateToTab('send')}
                className="btn-primary-kinetic group inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap shrink-0"
              >
                <span>Review &amp; Send</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="btn-glass-kinetic inline-flex h-9 w-9 items-center justify-center shrink-0"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  initial={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, rotate: -45, scale: 0.75 }
                  }
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, rotate: 45, scale: 0.75 }
                  }
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="inline-flex items-center justify-center"
                >
                  {theme === 'dark' ? (
                    <Sun className="h-4 w-4 text-[#f9cf74]" />
                  ) : (
                    <Moon className="h-4 w-4 text-[var(--indigo)]" />
                  )}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </header>

        {/* Active Workspace Viewport with Directional Horizontal Slide */}
        <main className="mx-auto w-full max-w-[1220px] flex-1 px-5 py-7 sm:px-6">
          <AnimatePresence mode="wait" custom={navDirection} initial={false}>
            <motion.div
              key={activeTab}
              custom={navDirection}
              variants={prefersReducedMotion ? reducedPageVariants : pageSlideVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              {/* Field Guide Editorial Page Header with subtle left-to-right flying mail animation */}
              <div className="relative mb-7 overflow-hidden rounded-[16px] py-2">
                <HeaderMailFlight tone={TAB_META[activeTab].tagTone} />
                <div className="relative z-10 space-y-2.5">
                  <span
                    className={`fg-tag ${
                      TAB_META[activeTab].tagTone === 'i' ? 'fg-tag-i' : 'fg-tag-g'
                    }`}
                  >
                    {TAB_META[activeTab].tag}
                  </span>
                  <h1 className="fg-heading text-[28px] sm:text-[36px]">
                    {TAB_META[activeTab].headlineLead}{' '}
                    <i>{TAB_META[activeTab].headlineItalic}</i>
                  </h1>
                  <p className="max-w-2xl text-[14.5px] text-[var(--mute)]">
                    {TAB_META[activeTab].subtitle}
                  </p>
                </div>
              </div>

              {activeTab === 'recipients' && (
                <RecipientsView
                  parsedCsv={parsedCsv}
                  columnMapping={columnMapping}
                  recipients={recipients}
                  onImportCsvText={handleImportCsvText}
                  onImportExcelBuffer={handleImportExcelBuffer}
                  onSelectExcelSheet={handleSelectExcelSheet}
                  onUpdateColumnMapping={handleUpdateColumnMapping}
                  onToggleSelect={handleToggleSelect}
                  onToggleSelectAllValid={handleToggleSelectAllValid}
                  onUpdateRecipient={handleUpdateRecipient}
                  onAddRecipient={handleAddRecipient}
                  onDeleteRecipient={handleDeleteRecipient}
                  onRemoveInvalid={handleRemoveInvalid}
                  onClearAll={handleClearAll}
                  onContinueToCompose={() => navigateToTab('compose')}
                />
              )}

              {activeTab === 'compose' && (
                <ComposeView
                  subject={subject}
                  body={body}
                  format={format}
                  fallbackName={fallbackName}
                  replyTo={replyTo}
                  attachments={attachments}
                  extraColumns={extraColumns}
                  recipients={recipients}
                  senderEmail={user?.email ?? null}
                  onSubjectChange={setSubject}
                  onBodyChange={setBody}
                  onFormatChange={setFormat}
                  onFallbackNameChange={setFallbackName}
                  onReplyToChange={setReplyTo}
                  onAddAttachments={(files) => setAttachments((prev) => [...prev, ...files])}
                  onRemoveAttachment={(id) =>
                    setAttachments((prev) => prev.filter((item) => item.id !== id))
                  }
                  onSaveTemplate={handleSaveTemplate}
                  onContinueToSend={() => navigateToTab('send')}
                />
              )}

              {activeTab === 'send' && (
                <SendView
                  user={user}
                  isAuthenticating={isAuthenticating}
                  authError={authError}
                  selectedRecipients={selectedRecipients}
                  subject={subject}
                  body={body}
                  format={format}
                  attachments={attachments}
                  delayMs={delayMs}
                  sentLast24h={sentLast24h}
                  isSending={isSending}
                  isDryRunLogs={isDryRunLogs}
                  logs={logs}
                  scheduledCampaigns={visibleScheduledCampaigns}
                  cloudConfig={cloudConfig}
                  isCloudBusy={isCloudBusy}
                  isSyncingCloud={isSyncingCloud}
                  cloudError={cloudError}
                  nowMs={nowMs}
                  onDelayChange={setDelayMs}
                  onSignIn={handleSignIn}
                  onSwitchAccount={handleSignIn}
                  onOpenCloudSetup={() => setCloudModalOpen(true)}
                  onSyncCloudStatuses={() => {
                    void syncCloudStatuses();
                  }}
                  onRunDryRun={handleRunDryRun}
                  onRequestTestSend={handleRequestTestSend}
                  onRequestBulkSend={handleRequestBulkSend}
                  onRequestScheduleSend={handleRequestScheduleSend}
                  onCancelScheduled={(id) => {
                    void handleCancelScheduled(id);
                  }}
                  onRescheduleCampaign={(id, nextMs) => {
                    void handleRescheduleCampaign(id, nextMs);
                  }}
                  onSendScheduledNow={handleSendScheduledNow}
                  onClearCompletedScheduled={handleClearCompletedScheduled}
                  onRequestRetryFailed={handleRequestRetryFailed}
                  onStopSending={() => {
                    stopRequestedRef.current = true;
                  }}
                  onResetLogs={() => {
                    setLogs([]);
                    setIsDryRunLogs(false);
                  }}
                  onNavigateTab={(tab) => navigateToTab(tab)}
                />
              )}

              {activeTab === 'templates' && (
                <TemplatesView
                  savedTemplates={savedTemplates}
                  onLoadTemplate={handleLoadTemplate}
                  onDuplicateTemplate={handleDuplicateTemplate}
                  onDeleteTemplate={handleDeleteTemplate}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Explicit Confirmation Modal before ANY Gmail API send or scheduled dispatch */}
      <ConfirmSendModal
        open={Boolean(confirmState)}
        mode={confirmState?.mode ?? 'bulk'}
        senderEmail={
          confirmState?.mode === 'schedule' && cloudConfig
            ? cloudConfig.connectedEmail
            : user?.email || cloudConfig?.connectedEmail || ''
        }
        recipients={confirmState?.recipients ?? []}
        recipientCountOverride={confirmState?.recipientCountOverride}
        sampleSubject={confirmSubjectPreview}
        attachments={confirmState?.snapshot?.attachments ?? attachments}
        attachmentCountOverride={confirmState?.attachmentCountOverride}
        scheduledAt={confirmState?.scheduledAt}
        isCloudSchedule={confirmState?.mode === 'schedule' && Boolean(cloudConfig)}
        onCancel={() => setConfirmState(null)}
        onConfirm={executeConfirmedSend}
      />

      {/* Personal Google Apps Script Cloud Auto-Send Setup Modal */}
      <CloudSchedulerModal
        open={cloudModalOpen}
        config={cloudConfig}
        accountEmail={user?.email ?? null}
        onClose={() => setCloudModalOpen(false)}
        onSaveConfig={handleSaveCloudConfig}
        onDisconnect={handleDisconnectCloud}
      />

      {/* Login Notification Popup for Scheduled Campaigns Finished/Failed While Away */}
      <ScheduleOutcomeModal
        campaigns={pendingOutcomeCampaigns}
        accountEmail={user?.email ?? ''}
        onDismiss={() => handleDismissOutcomePopup(false)}
        onViewQueue={() => handleDismissOutcomePopup(true)}
      />
    </div>
  );
}
