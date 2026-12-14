/**
 * Safe HTML sanitization, URL validation, and Plain <-> Rich HTML utilities
 * for both in-browser email previews and Gmail RFC-2822 HTML delivery.
 */

const ALLOWED_TAGS = new Set([
  'p',
  'div',
  'br',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'del',
  'mark',
  'font',
  'h1',
  'h2',
  'h3',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'hr',
]);

const DROP_ENTIRE_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'meta',
  'link',
  'base',
  'svg',
  'math',
]);

const ALLOWED_STYLE_PROPERTIES = new Set([
  'color',
  'background-color',
  'background',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-align',
  'line-height',
  'margin',
  'margin-top',
  'margin-bottom',
  'padding-left',
  'border-left',
]);

const FONT_SIZE_MAP: Record<string, string> = {
  '1': '11px',
  '2': '13px',
  '3': '14.5px',
  '4': '16px',
  '5': '20px',
  '6': '24px',
  '7': '30px',
};

export function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeLinkUrl(rawUrl: string): string | null {
  // Strip ASCII control characters (prevents control-char protocol obfuscation)
  const trimmed = rawUrl.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!trimmed || trimmed.startsWith('//')) return null;

  // Allow mailto: or http(s): only; auto-prefix bare domains safely
  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

function isSafeCssValue(prop: string, value: string): boolean {
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > 160) return false;
  // Block CSS injection vectors
  if (/url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behavior:|\\|;|{|}/i.test(cleaned)) {
    return false;
  }
  if (prop === 'background') {
    // Only allow solid colors on shorthand background
    return /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|[a-z]+)$/i.test(cleaned);
  }
  return true;
}

function sanitizeInlineStyle(rawStyle: string): string {
  const declarations = rawStyle.split(';');
  const safeParts: string[] = [];

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const value = decl.slice(colonIdx + 1).trim();

    if (!ALLOWED_STYLE_PROPERTIES.has(prop)) continue;
    if (!isSafeCssValue(prop, value)) continue;

    // Normalize shorthand background -> background-color for email compatibility
    const normalizedProp = prop === 'background' ? 'background-color' : prop;
    safeParts.push(`${normalizedProp}: ${value}`);
  }

  return safeParts.join('; ');
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent ?? '');
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (DROP_ENTIRE_TAGS.has(tag)) {
    return null;
  }

  // Unwrap disallowed container tags while preserving their sanitized children
  if (!ALLOWED_TAGS.has(tag)) {
    const fragment = doc.createDocumentFragment();
    for (const child of Array.from(el.childNodes)) {
      const cleanChild = sanitizeNode(child, doc);
      if (cleanChild) fragment.appendChild(cleanChild);
    }
    return fragment;
  }

  // Convert legacy <font> tags (emitted by execCommand) into Gmail-safe <span> with inline styles
  let outTag = tag;
  const extraStyles: string[] = [];

  if (tag === 'font') {
    outTag = 'span';
    const colorAttr = el.getAttribute('color');
    const faceAttr = el.getAttribute('face');
    const sizeAttr = el.getAttribute('size');
    if (colorAttr && isSafeCssValue('color', colorAttr)) {
      extraStyles.push(`color: ${colorAttr.trim()}`);
    }
    if (faceAttr && isSafeCssValue('font-family', faceAttr)) {
      extraStyles.push(`font-family: ${faceAttr.trim()}`);
    }
    if (sizeAttr && FONT_SIZE_MAP[sizeAttr.trim()]) {
      extraStyles.push(`font-size: ${FONT_SIZE_MAP[sizeAttr.trim()]}`);
    }
  } else if (tag === 'strike') {
    outTag = 's';
  }

  const cleanEl = doc.createElement(outTag);

  const rawStyle = el.getAttribute('style') ?? '';
  const mergedStyle = [sanitizeInlineStyle(rawStyle), ...extraStyles]
    .filter(Boolean)
    .join('; ');
  if (mergedStyle) {
    cleanEl.setAttribute('style', mergedStyle);
  }

  if (outTag === 'a') {
    const href = el.getAttribute('href') ?? '';
    const safeHref = sanitizeLinkUrl(href);
    if (safeHref) {
      cleanEl.setAttribute('href', safeHref);
      cleanEl.setAttribute('target', '_blank');
      cleanEl.setAttribute('rel', 'noopener noreferrer');
    }
  }

  // Allow alignment attribute on block elements by normalizing to text-align style
  const alignAttr = el.getAttribute('align')?.toLowerCase();
  if (alignAttr && ['left', 'center', 'right', 'justify'].includes(alignAttr)) {
    const existing = cleanEl.getAttribute('style') ?? '';
    if (!existing.includes('text-align')) {
      cleanEl.setAttribute(
        'style',
        existing ? `${existing}; text-align: ${alignAttr}` : `text-align: ${alignAttr}`
      );
    }
  }

  for (const child of Array.from(el.childNodes)) {
    const cleanChild = sanitizeNode(child, doc);
    if (cleanChild) cleanEl.appendChild(cleanChild);
  }

  return cleanEl;
}

/**
 * Parses HTML via DOMParser and returns a DocumentFragment containing only
 * allowlisted tags, safe URLs, and safe inline CSS styles.
 */
export function sanitizeHtmlToFragment(html: string, targetDoc: Document): DocumentFragment {
  const fragment = targetDoc.createDocumentFragment();
  if (!html || typeof DOMParser === 'undefined') {
    return fragment;
  }
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, 'text/html');
  for (const child of Array.from(parsed.body.childNodes)) {
    const clean = sanitizeNode(child, targetDoc);
    if (clean) fragment.appendChild(clean);
  }
  return fragment;
}

/**
 * Sanitizes HTML using the browser DOMParser with a strict allowlist of email-safe tags,
 * URL schemes, and CSS properties. Falls back to stripped text in non-DOM environments.
 */
export function sanitizeEmailHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    // Non-browser fail-safe: escape everything rather than relying on regex HTML filtering
    return escapeHtmlText(html);
  }

  const outDoc = document.implementation.createHTMLDocument('');
  const container = outDoc.createElement('div');
  container.appendChild(sanitizeHtmlToFragment(html, outDoc));
  return container.innerHTML;
}

/**
 * Converts plain text with newlines into clean paragraph HTML for the rich editor.
 */
export function plainTextToHtml(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '<p><br></p>';

  return text
    .split(/\r?\n\r?\n/)
    .map((block) => `<p>${escapeHtmlText(block).replace(/\r?\n/g, '<br>')}</p>`)
    .join('');
}

/**
 * Extracts readable plain text from rich HTML (for switching modes, char counts, and empty checks).
 */
export function stripHtmlToText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    return html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h1|h2|h3|li|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, 'text/html');

  const lines: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      lines.push(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (DROP_ENTIRE_TAGS.has(tag)) return;

    if (tag === 'br') {
      lines.push('\n');
      return;
    }
    if (tag === 'hr') {
      lines.push('\n---\n');
      return;
    }
    if (tag === 'li') {
      lines.push('• ');
    }

    for (const child of Array.from(el.childNodes)) {
      walk(child);
    }

    if (['p', 'div', 'h1', 'h2', 'h3', 'blockquote', 'li', 'ul', 'ol'].includes(tag)) {
      lines.push('\n');
    }
  };

  walk(parsed.body);
  return lines
    .join('')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function looksLikeHtmlContent(value: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(value);
}
