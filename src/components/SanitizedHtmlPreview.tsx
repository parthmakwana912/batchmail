import { useEffect, useRef } from 'react';
import { sanitizeHtmlToFragment } from '../lib/html';

interface SanitizedHtmlPreviewProps {
  html: string;
  className?: string;
}

/**
 * Safely renders formatted email HTML by mounting only strictly allowlisted
 * DOM nodes from sanitizeHtmlToFragment (never using raw HTML injection).
 */
export function SanitizedHtmlPreview({ html, className = '' }: SanitizedHtmlPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const fragment = sanitizeHtmlToFragment(html, document);
    el.replaceChildren(fragment);
  }, [html]);

  return <div ref={containerRef} className={`rich-email-content ${className}`} />;
}
