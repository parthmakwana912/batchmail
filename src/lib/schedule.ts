import type { ScheduledCampaign } from '../types';

const SCHEDULED_STORAGE_KEY = 'dispatch_scheduled_campaigns_v1';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toTimeInputValue(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function combineLocalDateTime(dateStr: string, timeStr: string): number | null {
  if (!dateStr || !timeStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (
    !Number.isFinite(y) ||
    !Number.isFinite(m) ||
    !Number.isFinite(d) ||
    !Number.isFinite(hh) ||
    !Number.isFinite(mm)
  ) {
    return null;
  }
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  const ms = dt.getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function getLocalTimezoneLabel(): string {
  try {
    const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(
      new Date()
    );
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (tzPart) return tzPart;
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'Local time';
  }
}

export function formatScheduledTimestamp(timestampMs: number): string {
  const date = new Date(timestampMs);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    date.getFullYear() === tomorrow.getFullYear() &&
    date.getMonth() === tomorrow.getMonth() &&
    date.getDate() === tomorrow.getDate();

  const timeLabel = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (isToday) return `Today · ${timeLabel}`;
  if (isTomorrow) return `Tomorrow · ${timeLabel}`;

  const dateLabel = date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return `${dateLabel} · ${timeLabel}`;
}

export function formatCountdown(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (diffSec === 0) return 'Starting now';

  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${pad2(minutes)}m`;
  }
  if (hours > 0) {
    return `${hours}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  }
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

export function formatTimeValueLabel(timeStr: string): string {
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return timeStr;
  const period = hh >= 12 ? 'PM' : 'AM';
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${hour12}:${pad2(mm)} ${period}`;
}

export function getTimeDropdownOptions(
  selectedTime?: string
): Array<{ value: string; label: string }> {
  const options: Array<{ value: string; label: string }> = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += 15) {
      const value = `${pad2(h)}:${pad2(m)}`;
      options.push({ value, label: formatTimeValueLabel(value) });
    }
  }
  if (selectedTime && /^\d{2}:\d{2}$/.test(selectedTime)) {
    const exists = options.some((opt) => opt.value === selectedTime);
    if (!exists) {
      options.push({
        value: selectedTime,
        label: formatTimeValueLabel(selectedTime),
      });
      options.sort((a, b) => a.value.localeCompare(b.value));
    }
  }
  return options;
}

export interface SchedulePreset {
  id: string;
  label: string;
  getDate: (now: Date) => Date;
}

export function getSchedulePresets(): SchedulePreset[] {
  return [
    {
      id: '15m',
      label: 'In 15 min',
      getDate: (now) => new Date(now.getTime() + 15 * 60 * 1000),
    },
    {
      id: '30m',
      label: 'In 30 min',
      getDate: (now) => new Date(now.getTime() + 30 * 60 * 1000),
    },
    {
      id: '1h',
      label: 'In 1 hour',
      getDate: (now) => new Date(now.getTime() + 60 * 60 * 1000),
    },
    {
      id: 'tomorrow-9am',
      label: 'Tomorrow 9:00 AM',
      getDate: (now) => {
        const d = new Date(now);
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
        return d;
      },
    },
  ];
}

export function loadScheduledCampaigns(): ScheduledCampaign[] {
  try {
    const raw = localStorage.getItem(SCHEDULED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return (parsed as ScheduledCampaign[]).map((item) => {
      if (item.dispatchMode === 'cloud') {
        return item;
      }
      if (
        (item.status === 'scheduled' || item.status === 'dispatching') &&
        item.scheduledAt <= now
      ) {
        return {
          ...item,
          status: 'missed' as const,
          statusNote: 'Scheduled window passed while tab was closed. Send now or reschedule.',
        };
      }
      if (item.status === 'dispatching') {
        return {
          ...item,
          status: 'scheduled' as const,
        };
      }
      return item;
    });
  } catch {
    return [];
  }
}

export function persistScheduledCampaigns(campaigns: ScheduledCampaign[]): boolean {
  // Cloud-scheduled jobs sync strictly through authenticated Firestore — never write their recipient PII or attachments to localStorage
  const browserOnly = campaigns.filter((c) => c.dispatchMode !== 'cloud');
  try {
    if (browserOnly.length === 0) {
      localStorage.removeItem(SCHEDULED_STORAGE_KEY);
      return true;
    }
    localStorage.setItem(SCHEDULED_STORAGE_KEY, JSON.stringify(browserOnly));
    return true;
  } catch {
    // If large attachments exceed localStorage quota, persist without crashing
    try {
      const compact = browserOnly.map((c) => ({ ...c, attachments: [] }));
      localStorage.setItem(SCHEDULED_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota failure; in-memory queue stays active
    }
    return false;
  }
}

export function clearLocalScheduledCampaignsForAccount(accountEmail?: string | null): void {
  const key = (accountEmail || '').trim().toLowerCase();
  if (!key || typeof localStorage === 'undefined') return;
  try {
    const existing = loadScheduledCampaigns();
    const remaining = existing.filter(
      (c) => c.dispatchMode !== 'cloud' && c.senderEmail.trim().toLowerCase() !== key
    );
    if (remaining.length === 0) {
      localStorage.removeItem(SCHEDULED_STORAGE_KEY);
    } else {
      localStorage.setItem(SCHEDULED_STORAGE_KEY, JSON.stringify(remaining));
    }
  } catch {
    // Ignore storage errors
  }
}
