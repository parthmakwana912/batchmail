import { ArrowUpRight, Copy, Trash2 } from 'lucide-react';
import type { EmailTemplate } from '../types';
import { STARTER_TEMPLATES } from '../lib/template';
import { stripHtmlToText } from '../lib/html';
import { GlassReveal, StaggerView } from './MotionPrimitives';

interface TemplatesViewProps {
  savedTemplates: EmailTemplate[];
  onLoadTemplate: (template: EmailTemplate) => void;
  onDuplicateTemplate: (template: EmailTemplate) => void;
  onDeleteTemplate: (id: string) => void;
}

export function TemplatesView({
  savedTemplates,
  onLoadTemplate,
  onDuplicateTemplate,
  onDeleteTemplate,
}: TemplatesViewProps) {
  return (
    <StaggerView className="space-y-8">
      {/* User-Saved Templates */}
      <GlassReveal>
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2 className="font-display text-[17px] font-extrabold text-[var(--ink)]">
                Saved in this browser
              </h2>
              <p className="mt-0.5 text-xs text-[var(--mute)]">
                Your reusable custom templates ready for one-click loading.
              </p>
            </div>
            <span className="fg-tag fg-tag-g tabular-nums">{savedTemplates.length} saved</span>
          </div>

          {savedTemplates.length === 0 ? (
            <div className="fg-box px-6 py-12 text-center">
              <p className="font-display text-[15px] font-extrabold text-[var(--ink)]">
                No saved templates yet
              </p>
              <p className="mt-1 text-xs text-[var(--mute)]">
                Draft a message in Compose and click &ldquo;Save as template&rdquo; to build your
                personal library.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {savedTemplates.map((tpl) => (
                <article
                  key={tpl.id}
                  className="fg-box fg-shadow-green fg-box-hover flex flex-col justify-between p-5"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-[15px] font-extrabold text-[var(--ink)]">
                        {tpl.title}
                      </h3>
                      <span className="fg-st fg-st-ok">
                        {tpl.format === 'html' ? 'Rich' : 'Plain'} · {tpl.updatedAt}
                      </span>
                    </div>
                    <div className="truncate border-b border-[var(--line)] pb-2 text-xs font-bold text-[var(--ink-soft)]">
                      {tpl.subject || '(No subject)'}
                    </div>
                    <p className="line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-[var(--mute)]">
                      {tpl.format === 'html' ? stripHtmlToText(tpl.body) : tpl.body}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[var(--line)] pt-3.5">
                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => onDuplicateTemplate(tpl)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--mute)] transition-colors hover:text-[var(--indigo)]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTemplate(tpl.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--mute)] transition-colors hover:text-[var(--red)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLoadTemplate(tpl)}
                      className="btn-primary-kinetic group inline-flex h-8 items-center gap-1 px-3.5 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      <span>Use template</span>
                      <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </GlassReveal>

      {/* Built-In Starter Templates */}
      <GlassReveal>
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-[17px] font-extrabold text-[var(--ink)]">
              Starter layouts
            </h2>
            <p className="mt-0.5 text-xs text-[var(--mute)]">
              Clean starting points pre-wired with{' '}
              <span className="font-mono font-semibold text-[var(--indigo)]">{'{{name}}'}</span>{' '}
              and{' '}
              <span className="font-mono font-semibold text-[var(--indigo)]">
                {'{{first_name}}'}
              </span>{' '}
              placeholders.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {STARTER_TEMPLATES.map((tpl) => (
              <article
                key={tpl.id}
                className="fg-box fg-shadow-indigo fg-box-hover fg-box-hover-indigo flex flex-col justify-between p-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-[15px] font-extrabold text-[var(--ink)]">
                      {tpl.title}
                    </h3>
                    <span className="fg-st fg-st-info">Starter</span>
                  </div>
                  <div className="truncate border-b border-[var(--line)] pb-2 text-xs font-bold text-[var(--ink-soft)]">
                    {tpl.subject}
                  </div>
                  <p className="line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-[var(--mute)]">
                    {tpl.format === 'html' ? stripHtmlToText(tpl.body) : tpl.body}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-end border-t border-[var(--line)] pt-3.5">
                  <button
                    type="button"
                    onClick={() => onLoadTemplate(tpl)}
                    className="btn-indigo-kinetic group inline-flex h-8 items-center gap-1 px-3.5 text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    <span>Load into composer</span>
                    <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </GlassReveal>
    </StaggerView>
  );
}
