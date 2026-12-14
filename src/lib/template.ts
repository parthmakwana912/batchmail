import type { EmailTemplate, Recipient } from '../types';
import { escapeHtmlText } from './html';

export function normalizeTokenKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function getAvailablePlaceholders(
  extraColumns: string[]
): Array<{ token: string; label: string }> {
  const base = [
    { token: '{{name}}', label: 'Full Name' },
    { token: '{{first_name}}', label: 'First Name' },
    { token: '{{email}}', label: 'Email' },
  ];

  const seen = new Set(['name', 'first_name', 'last_name', 'email']);
  const extras: Array<{ token: string; label: string }> = [];

  for (const col of extraColumns) {
    const normalized = normalizeTokenKey(col);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      extras.push({
        token: `{{${normalized}}}`,
        label: col,
      });
    }
  }

  return [...base, ...extras];
}

export interface RenderedTemplateResult {
  rendered: string;
  unresolvedTokens: string[];
}

export function renderTemplateString(
  template: string,
  recipient: Recipient,
  fallbackName = 'there',
  options?: { escapeHtml?: boolean }
): RenderedTemplateResult {
  const fullName = recipient.name.trim() || fallbackName;
  const nameParts = recipient.name.trim().split(/\s+/).filter(Boolean);
  const firstName = nameParts[0] || fallbackName;
  const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

  const lookup: Record<string, string> = {
    name: fullName,
    full_name: fullName,
    fullname: fullName,
    recipient: fullName,
    first_name: firstName,
    firstname: firstName,
    last_name: lastName,
    lastname: lastName,
    email: recipient.email.trim(),
    email_id: recipient.email.trim(),
  };

  for (const [key, value] of Object.entries(recipient.extra)) {
    const normalized = normalizeTokenKey(key);
    if (normalized) {
      lookup[normalized] = value;
    }
    lookup[key.trim().toLowerCase()] = value;
  }

  const unresolvedSet = new Set<string>();
  const shouldEscape = Boolean(options?.escapeHtml);

  const rendered = template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, rawKey: string) => {
    const normalized = normalizeTokenKey(rawKey);
    const directLower = rawKey.trim().toLowerCase();

    if (normalized in lookup) {
      return shouldEscape ? escapeHtmlText(lookup[normalized]) : lookup[normalized];
    }
    if (directLower in lookup) {
      return shouldEscape ? escapeHtmlText(lookup[directLower]) : lookup[directLower];
    }

    unresolvedSet.add(match);
    return match;
  });

  return {
    rendered,
    unresolvedTokens: Array.from(unresolvedSet),
  };
}

export const STARTER_TEMPLATES: EmailTemplate[] = [
  {
    id: 'starter-outreach',
    title: 'Personalized Introduction',
    subject: 'Quick hello, {{first_name}}',
    body: `<p>Hi <strong>{{name}}</strong>,</p><p>I hope your week is going well. I wanted to reach out directly and share a quick update with you.</p><p>Let me know if you have a few minutes to connect later this week—I would love to hear your thoughts.</p><p>Best regards,</p>`,
    format: 'html',
    fallbackName: 'there',
    updatedAt: 'Built-in template',
  },
  {
    id: 'starter-event',
    title: 'Event Invitation',
    subject: "You're invited, {{first_name}} — upcoming session",
    body: `<p>Hello <strong>{{name}}</strong>,</p><p>We are hosting an upcoming session and would be delighted to have you join us.</p><ul><li><strong>Date:</strong> Thursday, 10:00 AM</li><li><strong>Location:</strong> Online (link provided upon RSVP)</li></ul><p>Reply directly to this email if you would like us to reserve a spot for you.</p><p>Warm regards,</p>`,
    format: 'html',
    fallbackName: 'there',
    updatedAt: 'Built-in template',
  },
  {
    id: 'starter-update',
    title: 'Product / Project Update',
    subject: 'Monthly update for {{name}}',
    body: `<p>Hi <strong>{{first_name}}</strong>,</p><p>Here is a brief summary of what we shipped this month and what is coming up next:</p><ol><li>Improved onboarding workflow and faster reporting</li><li>New export options based on your recent feedback</li><li>Expanded scheduling support for teams</li></ol><p>As always, hit reply if you have any questions or feedback.</p><p>Best,</p>`,
    format: 'html',
    fallbackName: 'there',
    updatedAt: 'Built-in template',
  },
  {
    id: 'starter-followup',
    title: 'Friendly Follow-Up',
    subject: 'Following up, {{first_name}}',
    body: `<p>Hi {{first_name}},</p><p>I wanted to gently follow up on my previous note in case it got buried in your inbox.</p><p>If now is not the right time, no worries at all—just let me know when would be better to reconnect.</p><p>Thanks,</p>`,
    format: 'html',
    fallbackName: 'there',
    updatedAt: 'Built-in template',
  },
];

const STORAGE_KEY = 'dispatch_saved_templates_v1';

export function loadSavedTemplates(): EmailTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistSavedTemplates(templates: EmailTemplate[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
  } catch {
    // Ignore storage quota issues gracefully
  }
}
