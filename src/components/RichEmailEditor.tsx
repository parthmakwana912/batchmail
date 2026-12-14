import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
  Unlink,
} from 'lucide-react';
import {
  escapeHtmlText,
  sanitizeEmailHtml,
  sanitizeHtmlToFragment,
  sanitizeLinkUrl,
} from '../lib/html';

export interface RichEmailEditorHandle {
  insertToken: (token: string) => void;
  focus: () => void;
}

interface RichEmailEditorProps {
  value: string;
  placeholder?: string;
  onChange: (html: string) => void;
  onFocus?: () => void;
}

const TEXT_COLORS = [
  { label: 'Ink Black', value: '#18181b' },
  { label: 'Slate Gray', value: '#52525b' },
  { label: 'Indigo', value: '#4f46e5' },
  { label: 'Violet', value: '#7c3aed' },
  { label: 'Royal Blue', value: '#2563eb' },
  { label: 'Teal', value: '#0d9488' },
  { label: 'Emerald', value: '#16a34a' },
  { label: 'Amber', value: '#d97706' },
  { label: 'Burnt Orange', value: '#ea580c' },
  { label: 'Crimson', value: '#dc2626' },
  { label: 'Rose', value: '#e11d48' },
  { label: 'White', value: '#ffffff' },
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: 'transparent' },
  { label: 'Sun Yellow', value: '#fef08a' },
  { label: 'Soft Mint', value: '#bbf7d0' },
  { label: 'Ice Sky', value: '#bae6fd' },
  { label: 'Lavender', value: '#e0e7ff' },
  { label: 'Soft Rose', value: '#fecdd3' },
  { label: 'Warm Peach', value: '#fed7aa' },
  { label: 'Mist Gray', value: '#e4e4e7' },
];

const FONT_FAMILIES = [
  { label: 'Default Sans', value: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia Serif', value: 'Georgia, Times New Roman, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Monospace', value: "'JetBrains Mono', 'Courier New', monospace" },
];

const FONT_SIZES = [
  { label: 'Small', px: '12px', cmdSize: '2' },
  { label: 'Normal', px: '14.5px', cmdSize: '3' },
  { label: 'Medium', px: '16px', cmdSize: '4' },
  { label: 'Large', px: '20px', cmdSize: '5' },
  { label: 'XL', px: '24px', cmdSize: '6' },
];

const BLOCK_FORMATS = [
  { label: 'Paragraph', tag: 'p' },
  { label: 'Heading 1', tag: 'h1' },
  { label: 'Heading 2', tag: 'h2' },
  { label: 'Heading 3', tag: 'h3' },
  { label: 'Quote', tag: 'blockquote' },
];

interface FormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  ul: boolean;
  ol: boolean;
  alignLeft: boolean;
  alignCenter: boolean;
  alignRight: boolean;
  inLink: boolean;
  blockTag: string;
}

const DEFAULT_FORMAT_STATE: FormatState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  ul: false,
  ol: false,
  alignLeft: false,
  alignCenter: false,
  alignRight: false,
  inLink: false,
  blockTag: 'p',
};

export const RichEmailEditor = forwardRef<RichEmailEditorHandle, RichEmailEditorProps>(
  function RichEmailEditor({ value, placeholder, onChange, onFocus }, ref) {
    const editorRef = useRef<HTMLDivElement>(null);
    const toolbarRef = useRef<HTMLDivElement>(null);
    const savedRangeRef = useRef<Range | null>(null);
    const lastEmittedRef = useRef<string>('');

    const [formatState, setFormatState] = useState<FormatState>(DEFAULT_FORMAT_STATE);
    const [activePopover, setActivePopover] = useState<'color' | 'highlight' | 'link' | null>(null);
    const [currentTextColor, setCurrentTextColor] = useState('#4f46e5');
    const [currentHighlight, setCurrentHighlight] = useState('#fef08a');
    const [linkUrl, setLinkUrl] = useState('');
    const [linkText, setLinkText] = useState('');
    const [linkError, setLinkError] = useState<string | null>(null);

    // Sync external template changes into the contentEditable DOM without disturbing typing caret
    useEffect(() => {
      const el = editorRef.current;
      if (!el) return;
      if (value !== lastEmittedRef.current) {
        const sanitized = sanitizeEmailHtml(value);
        if (el.innerHTML !== sanitized) {
          el.replaceChildren(sanitizeHtmlToFragment(sanitized, document));
        }
        lastEmittedRef.current = sanitized;
      }
    }, [value]);

    // Close popovers when clicking outside the toolbar
    useEffect(() => {
      if (!activePopover) return;
      const handleClickOutside = (e: MouseEvent) => {
        if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
          setActivePopover(null);
        }
      };
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [activePopover]);

    const saveSelection = useCallback(() => {
      const el = editorRef.current;
      const selection = window.getSelection();
      if (!el || !selection || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
      }
    }, []);

    const restoreSelection = useCallback(() => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      const selection = window.getSelection();
      if (!selection) return;
      if (savedRangeRef.current) {
        try {
          selection.removeAllRanges();
          selection.addRange(savedRangeRef.current);
          return;
        } catch {
          // Fallback to placing caret at end
        }
      }
      const fallbackRange = document.createRange();
      fallbackRange.selectNodeContents(el);
      fallbackRange.collapse(false);
      selection.removeAllRanges();
      selection.addRange(fallbackRange);
    }, []);

    const emitNormalizedHtml = useCallback(() => {
      const el = editorRef.current;
      if (!el) return;
      const clean = sanitizeEmailHtml(el.innerHTML);
      lastEmittedRef.current = clean;
      onChange(clean);
    }, [onChange]);

    const refreshFormatState = useCallback(() => {
      const el = editorRef.current;
      const selection = window.getSelection();
      if (!el || !selection || selection.rangeCount === 0) return;
      const anchorNode = selection.anchorNode;
      if (!anchorNode || !el.contains(anchorNode)) return;

      let node: Node | null = anchorNode;
      let inLink = false;
      let blockTag = 'p';
      while (node && node !== el) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const tag = (node as HTMLElement).tagName.toLowerCase();
          if (tag === 'a') inLink = true;
          if (['p', 'h1', 'h2', 'h3', 'blockquote'].includes(tag)) {
            blockTag = tag;
          }
        }
        node = node.parentNode;
      }

      try {
        setFormatState({
          bold: document.queryCommandState('bold'),
          italic: document.queryCommandState('italic'),
          underline: document.queryCommandState('underline'),
          strike: document.queryCommandState('strikeThrough'),
          ul: document.queryCommandState('insertUnorderedList'),
          ol: document.queryCommandState('insertOrderedList'),
          alignLeft: document.queryCommandState('justifyLeft'),
          alignCenter: document.queryCommandState('justifyCenter'),
          alignRight: document.queryCommandState('justifyRight'),
          inLink,
          blockTag,
        });
      } catch {
        // Ignore queryCommandState errors on detached ranges
      }
    }, []);

    const runCommand = useCallback(
      (command: string, commandValue?: string) => {
        restoreSelection();
        try {
          document.execCommand('styleWithCSS', false, 'true');
        } catch {
          // Some browsers ignore styleWithCSS
        }
        document.execCommand(command, false, commandValue);
        saveSelection();
        emitNormalizedHtml();
        refreshFormatState();
      },
      [restoreSelection, saveSelection, emitNormalizedHtml, refreshFormatState]
    );

    const applyFontSize = useCallback(
      (cmdSize: string, px: string) => {
        restoreSelection();
        const el = editorRef.current;
        if (!el) return;
        try {
          document.execCommand('styleWithCSS', false, 'false');
        } catch {
          // Ignore
        }
        document.execCommand('fontSize', false, cmdSize);
        // Convert emitted <font size="..."> into Gmail-compatible inline pixel spans
        const fonts = el.querySelectorAll(`font[size="${cmdSize}"]`);
        fonts.forEach((fontEl) => {
          const span = document.createElement('span');
          span.style.fontSize = px;
          while (fontEl.firstChild) {
            span.appendChild(fontEl.firstChild);
          }
          fontEl.replaceWith(span);
        });
        saveSelection();
        emitNormalizedHtml();
        refreshFormatState();
      },
      [restoreSelection, saveSelection, emitNormalizedHtml, refreshFormatState]
    );

    const applyHighlight = useCallback(
      (color: string) => {
        setCurrentHighlight(color);
        restoreSelection();
        try {
          document.execCommand('styleWithCSS', false, 'true');
        } catch {
          // Ignore
        }
        const ok = document.execCommand('hiliteColor', false, color);
        if (!ok) {
          document.execCommand('backColor', false, color);
        }
        saveSelection();
        emitNormalizedHtml();
        setActivePopover(null);
      },
      [restoreSelection, saveSelection, emitNormalizedHtml]
    );

    const applyTextColor = useCallback(
      (color: string) => {
        setCurrentTextColor(color);
        runCommand('foreColor', color);
        setActivePopover(null);
      },
      [runCommand]
    );

    const openLinkPopover = () => {
      saveSelection();
      setLinkError(null);
      const selection = window.getSelection();
      const selected = selection?.toString() ?? '';
      setLinkText(selected);

      // Prefill URL if cursor is inside an existing link
      let existingHref = '';
      let node: Node | null = selection?.anchorNode ?? null;
      while (node && node !== editorRef.current) {
        if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === 'A') {
          existingHref = (node as HTMLAnchorElement).getAttribute('href') ?? '';
          break;
        }
        node = node.parentNode;
      }
      setLinkUrl(existingHref);
      setActivePopover((prev) => (prev === 'link' ? null : 'link'));
    };

    const handleInsertLink = (e: React.FormEvent) => {
      e.preventDefault();
      const safeHref = sanitizeLinkUrl(linkUrl);
      if (!safeHref) {
        setLinkError('Enter a valid https://, http://, or mailto: link.');
        return;
      }

      restoreSelection();
      const selection = window.getSelection();
      const hasSelectedText = Boolean(selection && selection.toString().trim().length > 0);
      const displayLabel = linkText.trim() || safeHref;

      if (hasSelectedText && (!linkText.trim() || linkText.trim() === selection?.toString().trim())) {
        document.execCommand('createLink', false, safeHref);
      } else {
        const anchorHtml = `<a href="${escapeHtmlText(safeHref)}" target="_blank" rel="noopener noreferrer">${escapeHtmlText(displayLabel)}</a>`;
        document.execCommand('insertHTML', false, anchorHtml);
      }

      saveSelection();
      emitNormalizedHtml();
      refreshFormatState();
      setLinkUrl('');
      setLinkText('');
      setLinkError(null);
      setActivePopover(null);
    };

    const handleClearFormatting = () => {
      restoreSelection();
      document.execCommand('removeFormat', false);
      document.execCommand('unlink', false);
      saveSelection();
      emitNormalizedHtml();
      refreshFormatState();
    };

    useImperativeHandle(
      ref,
      () => ({
        insertToken: (token: string) => {
          restoreSelection();
          document.execCommand('insertText', false, token);
          saveSelection();
          emitNormalizedHtml();
          refreshFormatState();
        },
        focus: () => {
          editorRef.current?.focus();
        },
      }),
      [restoreSelection, saveSelection, emitNormalizedHtml, refreshFormatState]
    );

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const htmlData = e.clipboardData.getData('text/html');
      const textData = e.clipboardData.getData('text/plain');

      if (htmlData) {
        const cleanHtml = sanitizeEmailHtml(htmlData);
        document.execCommand('insertHTML', false, cleanHtml);
      } else if (textData) {
        document.execCommand('insertText', false, textData);
      }
      saveSelection();
      emitNormalizedHtml();
    };

    const toolbarBtnClass = (active = false) =>
      `inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-xs transition-all duration-150 active:scale-95 ${
        active
          ? 'border-[1.5px] border-[var(--ink)] bg-[var(--green-soft)] text-[var(--green-ink)] shadow-[1.5px_1.5px_0_var(--ink)]'
          : 'border border-transparent text-[var(--ink-soft)] hover:border-[var(--ink)] hover:bg-[var(--card)] hover:text-[var(--ink)]'
      }`;

    return (
      <div>
        {/* Full Professional Formatting Toolbar */}
        <div
          ref={toolbarRef}
          className="fg-subsurface relative flex flex-wrap items-center gap-1 border-b-[1.5px] border-[var(--ink)] px-4 py-2"
          role="toolbar"
          aria-label="Email formatting toolbar"
        >
          {/* Undo / Redo */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              title="Undo"
              aria-label="Undo"
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('undo');
              }}
              className={toolbarBtnClass()}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Redo"
              aria-label="Redo"
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('redo');
              }}
              className={toolbarBtnClass()}
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mx-1 h-4 w-[1.5px] bg-[var(--line-strong)]" />

          {/* Block Style, Font Family & Font Size */}
          <select
            aria-label="Text style"
            title="Paragraph or heading style"
            value={formatState.blockTag}
            onMouseDown={saveSelection}
            onChange={(e) => runCommand('formatBlock', e.target.value)}
            className="fg-input h-7 rounded-md px-2 text-[11.5px] font-semibold"
          >
            {BLOCK_FORMATS.map((b) => (
              <option key={b.tag} value={b.tag}>
                {b.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Font family"
            title="Font family"
            defaultValue=""
            onMouseDown={saveSelection}
            onChange={(e) => {
              if (e.target.value) runCommand('fontName', e.target.value);
            }}
            className="fg-input h-7 rounded-md px-2 text-[11.5px] font-semibold"
          >
            <option value="" disabled>
              Font
            </option>
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Font size"
            title="Font size"
            defaultValue=""
            onMouseDown={saveSelection}
            onChange={(e) => {
              const found = FONT_SIZES.find((s) => s.cmdSize === e.target.value);
              if (found) applyFontSize(found.cmdSize, found.px);
            }}
            className="fg-input h-7 rounded-md px-2 text-[11.5px] font-semibold"
          >
            <option value="" disabled>
              Size
            </option>
            {FONT_SIZES.map((s) => (
              <option key={s.cmdSize} value={s.cmdSize}>
                {s.label} ({s.px})
              </option>
            ))}
          </select>

          <div className="mx-1 h-4 w-[1.5px] bg-[var(--line-strong)]" />

          {/* Bold, Italic, Underline, Strikethrough */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              title="Bold (Ctrl+B)"
              aria-label="Bold"
              aria-pressed={formatState.bold}
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('bold');
              }}
              className={toolbarBtnClass(formatState.bold)}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Italic (Ctrl+I)"
              aria-label="Italic"
              aria-pressed={formatState.italic}
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('italic');
              }}
              className={toolbarBtnClass(formatState.italic)}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Underline (Ctrl+U)"
              aria-label="Underline"
              aria-pressed={formatState.underline}
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('underline');
              }}
              className={toolbarBtnClass(formatState.underline)}
            >
              <Underline className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Strikethrough"
              aria-label="Strikethrough"
              aria-pressed={formatState.strike}
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('strikeThrough');
              }}
              className={toolbarBtnClass(formatState.strike)}
            >
              <Strikethrough className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mx-1 h-4 w-[1.5px] bg-[var(--line-strong)]" />

          {/* Text Color & Highlight Popovers */}
          <div className="relative flex items-center gap-0.5">
            <button
              type="button"
              title="Text color"
              aria-label="Text color"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setActivePopover((prev) => (prev === 'color' ? null : 'color'));
              }}
              className={`${toolbarBtnClass(activePopover === 'color')} flex-col gap-0`}
            >
              <Baseline className="h-3.5 w-3.5" />
              <span
                className="h-[2.5px] w-3.5 rounded-full -mt-0.5"
                style={{ backgroundColor: currentTextColor }}
              />
            </button>

            <button
              type="button"
              title="Highlight color"
              aria-label="Highlight color"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setActivePopover((prev) => (prev === 'highlight' ? null : 'highlight'));
              }}
              className={`${toolbarBtnClass(activePopover === 'highlight')} flex-col gap-0`}
            >
              <Highlighter className="h-3.5 w-3.5" />
              <span
                className="h-[2.5px] w-3.5 rounded-full -mt-0.5 border border-[var(--ink)]/40"
                style={{
                  backgroundColor:
                    currentHighlight === 'transparent' ? '#fef08a' : currentHighlight,
                }}
              />
            </button>

            {/* Text Color Popover */}
            {activePopover === 'color' && (
              <div className="fg-box fg-shadow-sm absolute left-0 top-9 z-30 w-56 p-3 space-y-2.5">
                <div className="flex items-center justify-between font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                  <span>Text color</span>
                  <button
                    type="button"
                    onClick={() => applyTextColor('#18181b')}
                    className="text-[var(--green)] hover:underline"
                  >
                    Reset
                  </button>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {TEXT_COLORS.map((swatch) => (
                    <button
                      key={swatch.value}
                      type="button"
                      title={swatch.label}
                      aria-label={`Set text color ${swatch.label}`}
                      onClick={() => applyTextColor(swatch.value)}
                      className="h-6 w-6 rounded-md border-[1.5px] border-[var(--ink)] transition-transform hover:scale-110"
                      style={{ backgroundColor: swatch.value }}
                    />
                  ))}
                </div>
                <label className="flex items-center justify-between border-t border-[var(--line)] pt-2 text-[11px] font-medium text-[var(--mute)]">
                  <span>Custom hex</span>
                  <input
                    type="color"
                    value={currentTextColor}
                    onChange={(e) => applyTextColor(e.target.value)}
                    className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            )}

            {/* Highlight Color Popover */}
            {activePopover === 'highlight' && (
              <div className="fg-box fg-shadow-sm absolute left-0 top-9 z-30 w-56 p-3 space-y-2.5">
                <div className="flex items-center justify-between font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                  <span>Highlight</span>
                  <button
                    type="button"
                    onClick={() => applyHighlight('transparent')}
                    className="text-[var(--green)] hover:underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {HIGHLIGHT_COLORS.map((swatch) => (
                    <button
                      key={swatch.label}
                      type="button"
                      title={swatch.label}
                      aria-label={`Set highlight ${swatch.label}`}
                      onClick={() => applyHighlight(swatch.value)}
                      className="flex h-6 items-center justify-center rounded-md border-[1.5px] border-[var(--ink)] text-[10px] font-semibold text-[#15171b] transition-transform hover:scale-105"
                      style={{
                        backgroundColor:
                          swatch.value === 'transparent' ? '#ffffff' : swatch.value,
                      }}
                    >
                      {swatch.value === 'transparent' ? 'None' : ''}
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between border-t border-[var(--line)] pt-2 text-[11px] font-medium text-[var(--mute)]">
                  <span>Custom highlight</span>
                  <input
                    type="color"
                    value={currentHighlight === 'transparent' ? '#fef08a' : currentHighlight}
                    onChange={(e) => applyHighlight(e.target.value)}
                    className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="mx-1 h-4 w-[1.5px] bg-[var(--line-strong)]" />

          {/* Alignment */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              title="Align left"
              aria-label="Align left"
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('justifyLeft');
              }}
              className={toolbarBtnClass(formatState.alignLeft)}
            >
              <AlignLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Align center"
              aria-label="Align center"
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('justifyCenter');
              }}
              className={toolbarBtnClass(formatState.alignCenter)}
            >
              <AlignCenter className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Align right"
              aria-label="Align right"
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('justifyRight');
              }}
              className={toolbarBtnClass(formatState.alignRight)}
            >
              <AlignRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mx-1 h-4 w-[1.5px] bg-[var(--line-strong)]" />

          {/* Lists, Quote, Link, Divider & Clear Formatting */}
          <div className="relative flex items-center gap-0.5">
            <button
              type="button"
              title="Bulleted list"
              aria-label="Bulleted list"
              aria-pressed={formatState.ul}
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('insertUnorderedList');
              }}
              className={toolbarBtnClass(formatState.ul)}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Numbered list"
              aria-label="Numbered list"
              aria-pressed={formatState.ol}
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('insertOrderedList');
              }}
              className={toolbarBtnClass(formatState.ol)}
            >
              <ListOrdered className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Quote block"
              aria-label="Quote block"
              aria-pressed={formatState.blockTag === 'blockquote'}
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand(
                  'formatBlock',
                  formatState.blockTag === 'blockquote' ? 'p' : 'blockquote'
                );
              }}
              className={toolbarBtnClass(formatState.blockTag === 'blockquote')}
            >
              <Quote className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Insert or edit link"
              aria-label="Insert link"
              onMouseDown={(e) => {
                e.preventDefault();
                openLinkPopover();
              }}
              className={toolbarBtnClass(formatState.inLink || activePopover === 'link')}
            >
              <Link2 className="h-3.5 w-3.5" />
            </button>
            {formatState.inLink && (
              <button
                type="button"
                title="Remove link"
                aria-label="Remove link"
                onMouseDown={(e) => {
                  e.preventDefault();
                  runCommand('unlink');
                }}
                className={toolbarBtnClass()}
              >
                <Unlink className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              title="Insert horizontal divider"
              aria-label="Insert divider"
              onMouseDown={(e) => {
                e.preventDefault();
                runCommand('insertHorizontalRule');
              }}
              className={toolbarBtnClass()}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Clear formatting"
              aria-label="Clear formatting"
              onMouseDown={(e) => {
                e.preventDefault();
                handleClearFormatting();
              }}
              className={toolbarBtnClass()}
            >
              <RemoveFormatting className="h-3.5 w-3.5" />
            </button>

            {/* Insert Link Popover */}
            {activePopover === 'link' && (
              <form
                onSubmit={handleInsertLink}
                className="fg-box fg-shadow-sm absolute right-0 top-9 z-30 w-72 p-3.5 space-y-2.5"
              >
                <div className="font-display text-xs font-extrabold text-[var(--ink)]">
                  Insert link
                </div>
                <div className="space-y-1">
                  <label className="block font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                    Link URL
                  </label>
                  <input
                    type="text"
                    required
                    value={linkUrl}
                    onChange={(e) => {
                      setLinkUrl(e.target.value);
                      setLinkError(null);
                    }}
                    placeholder="https://example.com"
                    className="fg-input h-8 w-full rounded-lg px-2.5 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                    Display text (optional)
                  </label>
                  <input
                    type="text"
                    value={linkText}
                    onChange={(e) => setLinkText(e.target.value)}
                    placeholder="Click here"
                    className="fg-input h-8 w-full rounded-lg px-2.5 text-xs"
                  />
                </div>
                {linkError && (
                  <p className="text-[11px] font-semibold text-[var(--red)]">{linkError}</p>
                )}
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    className="btn-glass-kinetic h-7 px-3 text-xs font-semibold"
                  >
                    <span>Cancel</span>
                  </button>
                  <button
                    type="submit"
                    className="btn-primary-kinetic h-7 px-3.5 text-xs font-bold"
                  >
                    <span>Apply link</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Editable Rich-Text Surface */}
        <div className="px-5 pt-4 pb-3">
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Rich email message body"
            data-placeholder={placeholder || 'Hi {{name}}, write your personalized email here…'}
            onFocus={() => {
              onFocus?.();
              refreshFormatState();
            }}
            onInput={() => {
              saveSelection();
              emitNormalizedHtml();
              refreshFormatState();
            }}
            onKeyUp={() => {
              saveSelection();
              refreshFormatState();
            }}
            onMouseUp={() => {
              saveSelection();
              refreshFormatState();
            }}
            onBlur={saveSelection}
            onPaste={handlePaste}
            className="rich-email-content min-h-[270px] w-full text-[var(--ink)] focus:outline-none"
          />
        </div>
      </div>
    );
  }
);
