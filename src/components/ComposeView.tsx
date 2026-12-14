import { useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileText,
  Paperclip,
  Type,
  X,
} from 'lucide-react';
import type { EmailAttachment, Recipient } from '../types';
import { getAvailablePlaceholders, renderTemplateString } from '../lib/template';
import { formatFileSize, MAX_TOTAL_ATTACHMENT_BYTES } from '../lib/gmail';
import { looksLikeHtmlContent, plainTextToHtml, stripHtmlToText } from '../lib/html';
import { EASE_OUT_EXPO, GlassReveal, StaggerView } from './MotionPrimitives';
import { RichEmailEditor, type RichEmailEditorHandle } from './RichEmailEditor';
import { SanitizedHtmlPreview } from './SanitizedHtmlPreview';

interface ComposeViewProps {
  subject: string;
  body: string;
  format: 'plain' | 'html';
  fallbackName: string;
  replyTo: string;
  attachments: EmailAttachment[];
  extraColumns: string[];
  recipients: Recipient[];
  senderEmail: string | null;
  onSubjectChange: (value: string) => void;
  onBodyChange: (value: string) => void;
  onFormatChange: (value: 'plain' | 'html') => void;
  onFallbackNameChange: (value: string) => void;
  onReplyToChange: (value: string) => void;
  onAddAttachments: (files: EmailAttachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  onSaveTemplate: (title: string) => void;
  onContinueToSend: () => void;
}

export function ComposeView({
  subject,
  body,
  format,
  fallbackName,
  replyTo,
  attachments,
  extraColumns,
  recipients,
  senderEmail,
  onSubjectChange,
  onBodyChange,
  onFormatChange,
  onFallbackNameChange,
  onReplyToChange,
  onAddAttachments,
  onRemoveAttachment,
  onSaveTemplate,
  onContinueToSend,
}: ComposeViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const subjectInputRef = useRef<HTMLInputElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const richEditorRef = useRef<RichEmailEditorHandle>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const [activeField, setActiveField] = useState<'subject' | 'body'>('body');
  const [showHtmlSource, setShowHtmlSource] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const [showSavePrompt, setShowSavePrompt] = useState(false);
  const [templateTitle, setTemplateTitle] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const totalAttachmentBytes = attachments.reduce((sum, a) => sum + a.size, 0);

  const handleSwitchFormat = (nextFormat: 'plain' | 'html') => {
    if (nextFormat === format) {
      if (nextFormat === 'html') setShowHtmlSource(false);
      return;
    }

    if (nextFormat === 'plain') {
      setShowHtmlSource(false);
      if (looksLikeHtmlContent(body)) {
        onBodyChange(stripHtmlToText(body));
      }
      onFormatChange('plain');
      return;
    }

    // Switching from Plain -> Rich Text (HTML)
    setShowHtmlSource(false);
    if (!looksLikeHtmlContent(body)) {
      onBodyChange(plainTextToHtml(body));
    }
    onFormatChange('html');
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setAttachmentError(null);

    const files = Array.from(fileList);
    const incomingBytes = files.reduce((sum, f) => sum + f.size, 0);
    if (totalAttachmentBytes + incomingBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      setAttachmentError(
        `Total attachments cannot exceed ${formatFileSize(MAX_TOTAL_ATTACHMENT_BYTES)} for Gmail delivery.`
      );
      return;
    }

    try {
      const readPromises = files.map(
        (file) =>
          new Promise<EmailAttachment>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const dataUrl = String(reader.result ?? '');
              const commaIndex = dataUrl.indexOf(',');
              const base64Data = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : '';
              resolve({
                id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                name: file.name,
                mimeType: file.type || 'application/octet-stream',
                size: file.size,
                base64Data,
              });
            };
            reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
            reader.readAsDataURL(file);
          })
      );

      const loaded = await Promise.all(readPromises);
      onAddAttachments(loaded);
    } catch (err: unknown) {
      setAttachmentError(
        err instanceof Error ? err.message : 'Unable to attach the selected file.'
      );
    }
  };

  const validRecipients = recipients.filter((r) => r.valid && r.selected);
  const previewPool: Recipient[] =
    validRecipients.length > 0
      ? validRecipients
      : [
          {
            id: 'preview-placeholder',
            name: 'Aarav Sharma',
            email: 'aarav.sharma@example.com',
            extra: Object.fromEntries(extraColumns.map((c) => [c, `Sample ${c}`])),
            valid: true,
            selected: true,
          },
        ];

  const safeIndex = Math.min(previewIndex, Math.max(0, previewPool.length - 1));
  const previewRecipient = previewPool[safeIndex];

  const placeholders = getAvailablePlaceholders(extraColumns);

  const subjectPreview = renderTemplateString(subject, previewRecipient, fallbackName);
  const bodyPreview = renderTemplateString(body, previewRecipient, fallbackName, {
    escapeHtml: format === 'html',
  });
  const unresolvedTokens = Array.from(
    new Set([...subjectPreview.unresolvedTokens, ...bodyPreview.unresolvedTokens])
  );

  const visibleBodyText = format === 'html' ? stripHtmlToText(body) : body;
  const visiblePreviewText =
    format === 'html' ? stripHtmlToText(bodyPreview.rendered) : bodyPreview.rendered;

  const insertPlaceholder = (token: string) => {
    if (activeField === 'subject' && subjectInputRef.current) {
      const el = subjectInputRef.current;
      const start = el.selectionStart ?? subject.length;
      const end = el.selectionEnd ?? subject.length;
      const next = subject.slice(0, start) + token + subject.slice(end);
      onSubjectChange(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
      return;
    }

    if (format === 'html' && !showHtmlSource && richEditorRef.current) {
      richEditorRef.current.insertToken(token);
      return;
    }

    if (bodyTextareaRef.current) {
      const el = bodyTextareaRef.current;
      const start = el.selectionStart ?? body.length;
      const end = el.selectionEnd ?? body.length;
      const next = body.slice(0, start) + token + body.slice(end);
      onBodyChange(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
    }
  };

  const handleSaveTemplateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateTitle.trim()) return;
    onSaveTemplate(templateTitle.trim());
    setTemplateTitle('');
    setShowSavePrompt(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <StaggerView className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
      {/* Left: Paper & Ink Mail Composer */}
      <GlassReveal className="xl:col-span-7">
        <section className="fg-box fg-shadow-green overflow-hidden">
          {/* Composer Toolbar */}
          <div className="fg-subsurface flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-[var(--ink)] px-5 py-3.5">
            <div className="flex items-center gap-2 text-xs text-[var(--mute)]">
              <span className="font-display text-[14px] font-extrabold text-[var(--ink)]">
                Template editor
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px]">
                Inserting into {activeField === 'subject' ? 'subject' : 'body'}
              </span>
            </div>

            <div className="fg-seg" role="group" aria-label="Editor format">
              <button
                type="button"
                aria-pressed={format === 'html' && !showHtmlSource}
                onClick={() => handleSwitchFormat('html')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                <Type className="h-3.5 w-3.5" />
                Rich Text
              </button>
              <button
                type="button"
                aria-pressed={format === 'html' && showHtmlSource}
                onClick={() => {
                  if (format !== 'html') handleSwitchFormat('html');
                  setShowHtmlSource(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                <Code2 className="h-3.5 w-3.5" />
                HTML
              </button>
              <button
                type="button"
                aria-pressed={format === 'plain'}
                onClick={() => handleSwitchFormat('plain')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                <FileText className="h-3.5 w-3.5" />
                Plain
              </button>
            </div>
          </div>

          {/* Variable Insertion Ribbon */}
          <div className="border-b-[1.5px] border-[var(--ink)] bg-[var(--paper)] px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]">
                Variables
              </span>
              {placeholders.map((p) => (
                <button
                  key={p.token}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertPlaceholder(p.token)}
                  className="btn-token-kinetic inline-flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] whitespace-nowrap shrink-0"
                >
                  <span className="font-mono font-semibold text-[var(--indigo-ink)]">{p.token}</span>
                  <span className="text-[var(--ink-soft)]">{p.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Subject Row */}
          <div className="flex items-center gap-3 border-b-[1.5px] border-[var(--ink)] bg-[var(--card)] px-5 py-3.5">
            <label
              htmlFor="email-subject"
              className="w-16 shrink-0 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]"
            >
              Subject
            </label>
            <input
              ref={subjectInputRef}
              id="email-subject"
              type="text"
              value={subject}
              onFocus={() => setActiveField('subject')}
              onChange={(e) => onSubjectChange(e.target.value)}
              placeholder="Quick hello, {{first_name}}"
              className="w-full bg-transparent text-[14.5px] font-semibold text-[var(--ink)] placeholder:font-normal placeholder:text-[var(--mute)] focus:outline-none"
            />
          </div>

          {/* Rich Text Editor OR HTML Source / Plain Textarea */}
          {format === 'html' && !showHtmlSource ? (
            <div className="bg-[var(--card)]">
              <RichEmailEditor
                ref={richEditorRef}
                value={body}
                onChange={onBodyChange}
                onFocus={() => setActiveField('body')}
                placeholder="Hi {{name}}, write and style your personalized email here…"
              />
              <div className="px-5 pb-2.5 flex justify-end font-mono text-[11px] text-[var(--mute)] tabular-nums">
                {visibleBodyText.length} chars
              </div>
            </div>
          ) : (
            <div className="bg-[var(--card)] px-5 pt-4 pb-3">
              <textarea
                ref={bodyTextareaRef}
                id="email-body"
                aria-label={showHtmlSource ? 'HTML source code' : 'Plain text message body'}
                rows={13}
                value={body}
                onFocus={() => setActiveField('body')}
                onChange={(e) => onBodyChange(e.target.value)}
                placeholder={
                  showHtmlSource
                    ? '<p>Hi <strong>{{name}}</strong>,</p>'
                    : `Hi {{name}},\n\nWrite your personalized message here...`
                }
                className={`w-full resize-y bg-transparent text-[14px] leading-[1.65] text-[var(--ink)] placeholder:text-[var(--mute)] focus:outline-none ${
                  showHtmlSource ? 'font-mono text-[12.5px]' : ''
                }`}
              />
              <div className="mt-1 flex justify-end font-mono text-[11px] text-[var(--mute)] tabular-nums">
                {visibleBodyText.length} chars
              </div>
            </div>
          )}

          {/* Fixed Attachments Tray */}
          <div className="border-t-[1.5px] border-[var(--ink)] bg-[var(--card)] px-5 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display text-[13.5px] font-extrabold text-[var(--ink)]">
                  Fixed attachments
                </div>
                <p className="mt-0.5 text-xs text-[var(--mute)] tabular-nums">
                  {attachments.length > 0
                    ? `${attachments.length} ${attachments.length === 1 ? 'file' : 'files'} attached to every email · ${formatFileSize(totalAttachmentBytes)} / ${formatFileSize(MAX_TOTAL_ATTACHMENT_BYTES)}`
                    : `Included on all emails · up to ${formatFileSize(MAX_TOTAL_ATTACHMENT_BYTES)} total`}
                </p>
              </div>
              <div>
                <input
                  ref={attachmentInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => attachmentInputRef.current?.click()}
                  className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Paperclip className="h-3.5 w-3.5 text-[var(--indigo)]" />
                  <span>Attach file</span>
                </button>
              </div>
            </div>

            {attachmentError && (
              <div className="fg-call fg-call-err flex items-center gap-2 text-xs">
                <AlertCircle className="h-4 w-4 shrink-0 text-[var(--red-ink)]" />
                <span>
                  <span className="fg-call-k">Limit</span>
                  {attachmentError}
                </span>
              </div>
            )}

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex max-w-full items-center gap-2 rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--indigo-soft)] px-3 py-1 text-xs text-[var(--indigo-ink)]"
                  >
                    <Paperclip className="h-3 w-3 shrink-0" />
                    <span className="truncate max-w-[190px] font-semibold text-[var(--ink)]">
                      {att.name}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums">
                      {formatFileSize(att.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachmentError(null);
                        onRemoveAttachment(att.id);
                      }}
                      aria-label={`Remove attachment ${att.name}`}
                      className="rounded-full p-0.5 text-[var(--ink)] transition-colors hover:bg-[var(--red-soft)] hover:text-[var(--red-ink)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Compact Settings Strip (Fallback + Reply-To) */}
          <div className="grid grid-cols-1 gap-4 border-t-[1.5px] border-[var(--ink)] bg-[var(--card)] px-5 py-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="fallback-name"
                className="block font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]"
              >
                Fallback if name is blank
              </label>
              <input
                id="fallback-name"
                type="text"
                value={fallbackName}
                onChange={(e) => onFallbackNameChange(e.target.value)}
                placeholder="there"
                className="fg-input h-8 w-full rounded-lg px-2.5 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="reply-to"
                className="block font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]"
              >
                Reply-To address (optional)
              </label>
              <input
                id="reply-to"
                type="email"
                value={replyTo}
                onChange={(e) => onReplyToChange(e.target.value)}
                placeholder={senderEmail || 'replies@yourdomain.com'}
                className="fg-input h-8 w-full rounded-lg px-2.5 font-mono text-xs placeholder:text-[var(--mute)]"
              />
            </div>
          </div>

          {/* Save Template inline bar */}
          {showSavePrompt && (
            <form
              onSubmit={handleSaveTemplateSubmit}
              className="fg-subsurface flex flex-wrap items-center gap-2 border-t-[1.5px] border-[var(--ink)] px-5 py-3"
            >
              <input
                type="text"
                required
                value={templateTitle}
                onChange={(e) => setTemplateTitle(e.target.value)}
                placeholder="Template name (e.g. Q4 Client Follow-Up)"
                className="fg-input h-8 min-w-[200px] flex-1 rounded-lg px-3 text-xs"
              />
              <button
                type="submit"
                className="btn-primary-kinetic h-8 px-4 text-xs font-bold whitespace-nowrap shrink-0"
              >
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSavePrompt(false)}
                className="btn-glass-kinetic h-8 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <span>Cancel</span>
              </button>
            </form>
          )}

          {/* Composer Footer */}
          <div className="fg-subsurface flex flex-wrap items-center justify-between gap-3 border-t-[1.5px] border-[var(--ink)] px-5 py-3.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowSavePrompt((v) => !v)}
                className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-[var(--indigo)]" />
                <span>Save as template</span>
              </button>
              {savedNotice && (
                <span className="fg-st fg-st-ok">
                  <Check className="h-3 w-3" />
                  Saved
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onContinueToSend}
              className="btn-primary-kinetic group inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap shrink-0"
            >
              <span>Review &amp; Send</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>
        </section>
      </GlassReveal>

      {/* Right: Field Guide Browser-Chrome Mock Screen Preview */}
      <GlassReveal className="xl:col-span-5 xl:sticky xl:top-20">
        <section className="fg-box fg-shadow-indigo overflow-hidden">
          {/* Mock Browser Chrome Bar */}
          <div className="fg-chrome justify-between">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="fg-chrome-dots shrink-0" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
              <div className="truncate rounded-full border border-[var(--ink)] bg-[var(--card)] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--mute)]">
                inbox://preview/{previewRecipient.email}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={safeIndex === 0}
                onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                aria-label="Previous recipient"
                className="btn-glass-kinetic inline-flex h-7 w-7 items-center justify-center"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={safeIndex >= previewPool.length - 1}
                onClick={() => setPreviewIndex((i) => Math.min(previewPool.length - 1, i + 1))}
                aria-label="Next recipient"
                className="btn-glass-kinetic inline-flex h-7 w-7 items-center justify-center"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Preview Meta & Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-[var(--ink)] bg-[var(--card)] px-4 py-2.5">
            <span className="font-display text-[13px] font-extrabold text-[var(--ink)]">
              Live recipient preview
            </span>
            <span className="font-mono text-[11px] font-semibold text-[var(--indigo-ink)] tabular-nums">
              {validRecipients.length > 0
                ? `${safeIndex + 1} / ${validRecipients.length} selected`
                : 'Sample preview'}
            </span>
          </div>

          {validRecipients.length > 1 && (
            <div className="fg-subsurface border-b-[1.5px] border-[var(--ink)] px-4 py-2">
              <select
                aria-label="Choose recipient to preview"
                value={safeIndex}
                onChange={(e) => setPreviewIndex(Number(e.target.value))}
                className="fg-input h-8 w-full rounded-lg px-2.5 text-xs font-medium"
              >
                {validRecipients.map((r, idx) => (
                  <option key={r.id} value={idx}>
                    {r.name || 'Unnamed'} — {r.email}
                  </option>
                ))}
              </select>
            </div>
          )}

          {unresolvedTokens.length > 0 && (
            <div className="border-b-[1.5px] border-[var(--ink)] bg-[var(--paper)] px-4 py-2.5">
              <div className="fg-call fg-call-warn flex items-start gap-2 text-xs">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--amber-ink)]" />
                <div>
                  <span className="fg-call-k">Caution</span>
                  <span>Unmatched variable: </span>
                  <span className="font-mono font-semibold">{unresolvedTokens.join(', ')}</span>
                </div>
              </div>
            </div>
          )}

          {/* Warm Paper Stage Framing the Rendered Email Card */}
          <div className="bg-[var(--paper)] p-4">
            <AnimatePresence mode="wait">
              <motion.div
                key={previewRecipient.id}
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="overflow-hidden rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--card)]"
              >
                {/* Envelope Header */}
                <div className="space-y-1.5 border-b-[1.5px] border-[var(--line)] px-4 py-3.5 text-xs">
                  <div className="font-display text-[15px] font-extrabold tracking-[-0.02em] text-[var(--ink)]">
                    {subjectPreview.rendered || (
                      <span className="font-sans font-normal italic text-[var(--mute)]">
                        (No subject)
                      </span>
                    )}
                  </div>
                  <div className="pt-1 space-y-1 text-[11.5px]">
                    <div className="flex items-baseline gap-2">
                      <span className="w-14 shrink-0 font-mono text-[10.5px] uppercase text-[var(--mute)]">
                        From
                      </span>
                      <span className="truncate font-mono text-[var(--ink-soft)]">
                        {senderEmail || 'Connected Gmail account'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="w-14 shrink-0 font-mono text-[10.5px] uppercase text-[var(--mute)]">
                        To
                      </span>
                      <span className="truncate font-medium text-[var(--ink)]">
                        {previewRecipient.name ? `${previewRecipient.name} ` : ''}
                        <span className="font-mono font-normal text-[var(--mute)]">
                          &lt;{previewRecipient.email}&gt;
                        </span>
                      </span>
                    </div>
                    {replyTo.trim() && (
                      <div className="flex items-baseline gap-2">
                        <span className="w-14 shrink-0 font-mono text-[10.5px] uppercase text-[var(--mute)]">
                          Reply-To
                        </span>
                        <span className="truncate font-mono text-[var(--ink-soft)]">
                          {replyTo.trim()}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Rendered Formatted or Plain Body */}
                <div className="min-h-[240px] px-4 py-4">
                  {visiblePreviewText.trim() ? (
                    format === 'html' ? (
                      <SanitizedHtmlPreview
                        html={bodyPreview.rendered}
                        className="text-[13.5px] text-[var(--ink)]"
                      />
                    ) : (
                      <div className="whitespace-pre-wrap text-[13.5px] leading-[1.65] text-[var(--ink)]">
                        {bodyPreview.rendered}
                      </div>
                    )
                  ) : (
                    <p className="text-xs italic text-[var(--mute)]">
                      Your personalized message will preview here as you type.
                    </p>
                  )}
                </div>

                {/* Attached Files Preview */}
                {attachments.length > 0 && (
                  <div className="fg-subsurface border-t-[1.5px] border-[var(--line)] px-4 py-3">
                    <div className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)] tabular-nums">
                      Attachments · {attachments.length}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--ink)] bg-[var(--card)] px-2.5 py-0.5 text-[11.5px] text-[var(--ink)]"
                        >
                          <Paperclip className="h-3 w-3 shrink-0 text-[var(--indigo)]" />
                          <span className="truncate max-w-[160px] font-medium">{att.name}</span>
                          <span className="font-mono text-[10.5px] text-[var(--mute)] tabular-nums">
                            {formatFileSize(att.size)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
      </GlassReveal>
    </StaggerView>
  );
}
