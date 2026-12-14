import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ColumnMapping, ParsedCsvData, Recipient } from '../types';
import { downloadSampleCsv } from '../lib/csv';
import { GlassReveal, StaggerView } from './MotionPrimitives';

interface RecipientsViewProps {
  parsedCsv: ParsedCsvData | null;
  columnMapping: ColumnMapping;
  recipients: Recipient[];
  onImportCsvText: (csvText: string, fileName: string) => void;
  onImportExcelBuffer: (buffer: ArrayBuffer, fileName: string) => void;
  onSelectExcelSheet: (sheetName: string) => void;
  onUpdateColumnMapping: (mapping: ColumnMapping) => void;
  onToggleSelect: (id: string) => void;
  onToggleSelectAllValid: (selectAll: boolean) => void;
  onUpdateRecipient: (id: string, name: string, email: string) => void;
  onAddRecipient: (name: string, email: string) => void;
  onDeleteRecipient: (id: string) => void;
  onRemoveInvalid: () => void;
  onClearAll: () => void;
  onContinueToCompose: () => void;
}

type StatusFilter = 'all' | 'valid' | 'invalid';

export function RecipientsView({
  parsedCsv,
  columnMapping,
  recipients,
  onImportCsvText,
  onImportExcelBuffer,
  onSelectExcelSheet,
  onUpdateColumnMapping,
  onToggleSelect,
  onToggleSelectAllValid,
  onUpdateRecipient,
  onAddRecipient,
  onDeleteRecipient,
  onRemoveInvalid,
  onClearAll,
  onContinueToCompose,
}: RecipientsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteValue, setPasteValue] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [showAddRow, setShowAddRow] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');

  const validCount = recipients.filter((r) => r.valid).length;
  const invalidCount = recipients.length - validCount;
  const selectedCount = recipients.filter((r) => r.valid && r.selected).length;
  const allValidSelected = validCount > 0 && selectedCount === validCount;

  const extraHeaders = parsedCsv
    ? parsedCsv.headers.filter(
        (h) => h !== columnMapping.nameColumn && h !== columnMapping.emailColumn
      )
    : [];

  const filteredRecipients = recipients.filter((r) => {
    if (statusFilter === 'valid' && !r.valid) return false;
    if (statusFilter === 'invalid' && r.valid) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      Object.values(r.extra).some((v) => v.toLowerCase().includes(q))
    );
  });

  const handleFile = (file: File) => {
    setImportError(null);
    const lowerName = file.name.toLowerCase();
    const isExcel =
      lowerName.endsWith('.xlsx') ||
      lowerName.endsWith('.xls') ||
      file.type.includes('spreadsheetml') ||
      file.type.includes('ms-excel');
    const isCsv =
      lowerName.endsWith('.csv') ||
      file.type.includes('csv') ||
      file.type.includes('text/plain');

    if (!isExcel && !isCsv) {
      setImportError('Please upload an Excel (.xlsx, .xls) or CSV (.csv) file.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => setImportError('Failed to read the selected file.');

    if (isExcel) {
      reader.onload = () => {
        const buffer = reader.result;
        if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0) {
          setImportError('The selected Excel file is empty.');
          return;
        }
        try {
          onImportExcelBuffer(buffer, file.name);
          setShowPasteBox(false);
        } catch (err: unknown) {
          setImportError(
            err instanceof Error && err.message
              ? err.message
              : 'Could not parse this Excel workbook. Please verify the file is a valid .xlsx workbook and not password-protected.'
          );
        }
      };
      reader.readAsArrayBuffer(file);
      return;
    }

    reader.onload = () => {
      const content = String(reader.result ?? '');
      if (!content.trim()) {
        setImportError('The selected CSV file is empty.');
        return;
      }
      onImportCsvText(content, file.name);
      setShowPasteBox(false);
    };
    reader.readAsText(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handlePasteImport = () => {
    setImportError(null);
    if (!pasteValue.trim()) {
      setImportError('Paste CSV rows with Name and Email columns before importing.');
      return;
    }
    onImportCsvText(pasteValue, 'pasted-contacts.csv');
    setPasteValue('');
    setShowPasteBox(false);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    onAddRecipient(newName.trim(), newEmail.trim());
    setNewName('');
    setNewEmail('');
    setShowAddRow(false);
  };

  const startEditing = (r: Recipient) => {
    setEditingId(r.id);
    setEditName(r.name);
    setEditEmail(r.email);
  };

  const saveEditing = () => {
    if (!editingId) return;
    onUpdateRecipient(editingId, editName.trim(), editEmail.trim());
    setEditingId(null);
  };

  const hasLoadedSource = Boolean(parsedCsv && parsedCsv.headers.length > 0);

  return (
    <StaggerView className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = '';
        }}
      />

      {/* Field Guide Equation Counter Strip (shown once recipients exist) */}
      {recipients.length > 0 && (
        <GlassReveal>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-center">
            <div className="fg-box px-4 py-3.5">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--green-ink)]">
                Valid contacts
              </div>
              <div className="mt-1 font-display text-[32px] font-black leading-none tracking-[-0.035em] text-[var(--ink)] tabular-nums">
                {validCount}
              </div>
              <div className="mt-1 text-xs text-[var(--mute)]">Verified email format</div>
            </div>

            <div
              aria-hidden="true"
              className="hidden sm:flex items-center justify-center font-display text-2xl font-black text-[var(--mute)]"
            >
              +
            </div>

            <div className="fg-box px-4 py-3.5">
              <div
                className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
                  invalidCount > 0 ? 'text-[var(--red-ink)]' : 'text-[var(--mute)]'
                }`}
              >
                Issues flagged
              </div>
              <div
                className={`mt-1 font-display text-[32px] font-black leading-none tracking-[-0.035em] tabular-nums ${
                  invalidCount > 0 ? 'text-[var(--red)]' : 'text-[var(--ink)]'
                }`}
              >
                {invalidCount}
              </div>
              <div className="mt-1 text-xs text-[var(--mute)]">
                {invalidCount > 0 ? 'Edit inline or remove' : 'Zero formatting errors'}
              </div>
            </div>

            <div
              aria-hidden="true"
              className="hidden sm:flex items-center justify-center font-display text-2xl font-black text-[var(--mute)]"
            >
              =
            </div>

            <div className="rounded-[14px] border-[1.5px] border-[var(--ink)] bg-[var(--ink)] px-4 py-3.5 text-[var(--card)] shadow-[5px_5px_0_var(--green)]">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] opacity-80">
                Selected to send
              </div>
              <div className="mt-1 font-display text-[32px] font-black leading-none tracking-[-0.035em] tabular-nums">
                {selectedCount}
              </div>
              <div className="mt-1 text-xs opacity-75 tabular-nums">
                of {recipients.length} imported total
              </div>
            </div>
          </div>
        </GlassReveal>
      )}

      {/* Smart Paper & Ink File Source Area */}
      <GlassReveal>
        {hasLoadedSource && !showPasteBox ? (
          <section
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`fg-box fg-shadow-green overflow-hidden transition-colors ${
              isDragging ? '!bg-[var(--green-soft)]' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--green-soft)] text-[var(--green-ink)]">
                  <FileSpreadsheet className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate font-mono text-[13px] font-semibold text-[var(--ink)]">
                    {parsedCsv!.fileName}
                  </div>
                  <div className="text-xs text-[var(--mute)] tabular-nums">
                    {parsedCsv!.headers.length} columns · drop another CSV or Excel file here to
                    replace
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {parsedCsv!.sheetNames && parsedCsv!.sheetNames.length > 1 && (
                  <label className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                    <span>Sheet</span>
                    <select
                      value={parsedCsv!.activeSheet || parsedCsv!.sheetNames[0]}
                      onChange={(e) => onSelectExcelSheet(e.target.value)}
                      className="fg-input h-8 rounded-lg px-2.5 font-sans text-xs font-semibold normal-case tracking-normal"
                    >
                      {parsedCsv!.sheetNames.map((sheet) => (
                        <option key={sheet} value={sheet}>
                          {sheet}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                  <span>Name</span>
                  <select
                    value={columnMapping.nameColumn}
                    onChange={(e) =>
                      onUpdateColumnMapping({ ...columnMapping, nameColumn: e.target.value })
                    }
                    className="fg-input h-8 rounded-lg px-2.5 font-sans text-xs font-semibold normal-case tracking-normal"
                  >
                    <option value="">None (fallback)</option>
                    {parsedCsv!.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--mute)]">
                  <span>Email</span>
                  <select
                    value={columnMapping.emailColumn}
                    onChange={(e) =>
                      onUpdateColumnMapping({ ...columnMapping, emailColumn: e.target.value })
                    }
                    className="fg-input h-8 rounded-lg px-2.5 font-sans text-xs font-semibold normal-case tracking-normal"
                  >
                    <option value="">Select…</option>
                    {parsedCsv!.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="hidden h-5 w-[1.5px] bg-[var(--line-strong)] sm:block" />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Replace file</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteBox(true)}
                  className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>Paste CSV</span>
                </button>
              </div>
            </div>

            {importError && (
              <div className="border-t-[1.5px] border-[var(--ink)] px-5 py-3">
                <div className="fg-call fg-call-err flex items-center gap-2 text-xs">
                  <AlertCircle className="h-4 w-4 shrink-0 text-[var(--red-ink)]" />
                  <span>
                    <span className="fg-call-k">Error</span>
                    {importError}
                  </span>
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className="fg-box fg-shadow-green overflow-hidden">
            <div className="fg-subsurface flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-[var(--ink)] px-5 py-3.5">
              <div className="font-display text-[15px] font-extrabold text-[var(--ink)]">
                Import contact list
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={downloadSampleCsv}
                  className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Sample CSV format</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteBox((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    showPasteBox ? 'btn-primary-kinetic' : 'btn-glass-kinetic'
                  }`}
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>Paste CSV text</span>
                </button>
              </div>
            </div>

            <div className="p-5">
              {showPasteBox ? (
                <div className="space-y-3">
                  <label
                    htmlFor="csv-paste-input"
                    className="block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--mute)]"
                  >
                    Paste comma-separated rows (header row optional)
                  </label>
                  <textarea
                    id="csv-paste-input"
                    rows={6}
                    value={pasteValue}
                    onChange={(e) => setPasteValue(e.target.value)}
                    placeholder={`Name,Email,Company\nAarav Sharma,aarav@example.com,Northstar\nMaya Lin,maya@example.com,Brightline`}
                    className="fg-input w-full rounded-[12px] p-3 font-mono text-xs placeholder:text-[var(--mute)]"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPasteBox(false)}
                      className="btn-glass-kinetic h-8 px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <span>Cancel</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePasteImport}
                      className="btn-primary-kinetic h-8 px-4 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      <span>Import pasted rows</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`group flex cursor-pointer flex-col items-center justify-center rounded-[12px] border-[1.5px] border-dashed px-6 py-11 text-center transition-all duration-200 ${
                    isDragging
                      ? 'border-[var(--green)] bg-[var(--green-soft)]'
                      : 'border-[var(--ink)] bg-[var(--paper)] hover:bg-[var(--row-hover)]'
                  }`}
                >
                  <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-[12px] border-[1.5px] border-[var(--ink)] bg-[var(--card)] text-[var(--green)] shadow-[3px_3px_0_var(--green)] transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-105">
                    <Upload className="h-5 w-5" />
                  </div>
                  <p className="font-display text-[15px] font-extrabold text-[var(--ink)]">
                    Drop a CSV or Excel workbook here, or{' '}
                    <span className="text-[var(--green)] underline decoration-2 underline-offset-4">
                      browse files
                    </span>
                  </p>
                  <p className="mt-1.5 text-xs text-[var(--mute)]">
                    Accepts <span className="font-mono font-semibold text-[var(--ink)]">.csv</span>,{' '}
                    <span className="font-mono font-semibold text-[var(--ink)]">.xlsx</span>, and{' '}
                    <span className="font-mono font-semibold text-[var(--ink)]">.xls</span> · extra
                    columns automatically become{' '}
                    <span className="font-mono font-semibold text-[var(--indigo)]">
                      {'{{variables}}'}
                    </span>
                  </p>
                </div>
              )}

              {importError && (
                <div className="fg-call fg-call-err mt-3.5 flex items-center gap-2 text-xs">
                  <AlertCircle className="h-4 w-4 shrink-0 text-[var(--red-ink)]" />
                  <span>
                    <span className="fg-call-k">Error</span>
                    {importError}
                  </span>
                </div>
              )}
            </div>
          </section>
        )}
      </GlassReveal>

      {/* Recipients Directory Paper & Ink Table */}
      <GlassReveal>
        <section className="fg-box overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b-[1.5px] border-[var(--ink)] px-5 py-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-[16px] font-extrabold text-[var(--ink)]">
                Recipient Directory
              </h2>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-[var(--mute)] tabular-nums">
                <span>{recipients.length} total</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[var(--green-ink)]">{validCount} valid</span>
                <span aria-hidden="true">·</span>
                <span className={invalidCount > 0 ? 'font-semibold text-[var(--red-ink)]' : ''}>
                  {invalidCount} issues
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[var(--indigo-ink)]">
                  {selectedCount} selected
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddRow((v) => !v)}
                className="btn-glass-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add contact</span>
              </button>
              {invalidCount > 0 && (
                <button
                  type="button"
                  onClick={onRemoveInvalid}
                  className="btn-danger-kinetic inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <span>Remove invalid ({invalidCount})</span>
                </button>
              )}
              {recipients.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="btn-glass-kinetic inline-flex h-8 items-center px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <span>Clear list</span>
                </button>
              )}
            </div>
          </div>

          {/* Add single contact bar */}
          {showAddRow && (
            <form
              onSubmit={handleAddSubmit}
              className="fg-subsurface flex flex-wrap items-center gap-2.5 border-b-[1.5px] border-[var(--ink)] px-5 py-3"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Recipient name"
                className="fg-input h-8 min-w-[180px] flex-1 rounded-lg px-3 text-xs"
              />
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="name@company.com"
                className="fg-input h-8 min-w-[220px] flex-1 rounded-lg px-3 font-mono text-xs"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="btn-primary-kinetic h-8 px-4 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  <span>Add</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddRow(false)}
                  className="btn-glass-kinetic h-8 px-3 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <span>Cancel</span>
                </button>
              </div>
            </form>
          )}

          {/* Filter & Search Bar */}
          {recipients.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-[var(--ink)] px-5 py-3">
              <div className="relative min-w-[220px] flex-1 max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--mute)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by name, email, or column…"
                  className="fg-input h-8 w-full rounded-full pl-8 pr-3 text-xs placeholder:text-[var(--mute)]"
                />
              </div>

              <div className="fg-seg" role="group" aria-label="Filter contacts by status">
                {(
                  [
                    { id: 'all', label: `All (${recipients.length})` },
                    { id: 'valid', label: `Valid (${validCount})` },
                    { id: 'invalid', label: `Issues (${invalidCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={statusFilter === tab.id}
                    onClick={() => setStatusFilter(tab.id)}
                    className="px-3.5 py-1.5 text-xs tabular-nums whitespace-nowrap shrink-0"
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Empty State or Crisp Paper & Ink Data Table */}
          {recipients.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <p className="font-display text-[15px] font-extrabold text-[var(--ink)]">
                Your recipient list is empty
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--mute)]">
                Upload a CSV or Excel workbook above, paste comma-separated rows, or add individual
                contacts manually.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-primary-kinetic group mt-5 inline-flex h-9 items-center gap-2 px-4 text-xs font-bold whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5" />
                <span>Upload CSV or Excel File</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="fg-table text-left text-[13px]">
                <thead>
                  <tr>
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all valid recipients"
                        checked={allValidSelected}
                        disabled={validCount === 0}
                        onChange={(e) => onToggleSelectAllValid(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[var(--green)]"
                      />
                    </th>
                    <th className="px-4 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Email Address</th>
                    {extraHeaders.slice(0, 2).map((header) => (
                      <th key={header} className="px-4 py-2.5">
                        {header}
                      </th>
                    ))}
                    <th className="px-4 py-2.5">Status</th>
                    <th className="w-28 px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecipients.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5 + Math.min(2, extraHeaders.length)}
                        className="px-6 py-10 text-center text-xs text-[var(--mute)]"
                      >
                        No contacts match your current search or filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRecipients.map((recipient) => {
                      const isEditing = editingId === recipient.id;
                      return (
                        <tr key={recipient.id} className="group">
                          <td className="px-4 py-2.5">
                            <input
                              type="checkbox"
                              aria-label={`Select ${recipient.name || recipient.email}`}
                              checked={recipient.selected && recipient.valid}
                              disabled={!recipient.valid}
                              onChange={() => onToggleSelect(recipient.id)}
                              className="h-3.5 w-3.5 rounded accent-[var(--green)] disabled:opacity-35"
                            />
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-[var(--ink)]">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                className="fg-input h-7 w-full rounded-md px-2 text-xs"
                              />
                            ) : recipient.name ? (
                              recipient.name
                            ) : (
                              <span className="font-normal italic text-[var(--mute)]">
                                Uses fallback
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[12.5px] text-[var(--ink-soft)]">
                            {isEditing ? (
                              <input
                                type="email"
                                value={editEmail}
                                onChange={(e) => setEditEmail(e.target.value)}
                                className="fg-input h-7 w-full rounded-md px-2 font-mono text-xs"
                              />
                            ) : (
                              recipient.email || (
                                <span className="italic text-[var(--red)]">Empty</span>
                              )
                            )}
                          </td>
                          {extraHeaders.slice(0, 2).map((header) => (
                            <td key={header} className="px-4 py-2.5 text-[var(--mute)]">
                              {recipient.extra[header] || '—'}
                            </td>
                          ))}
                          <td className="px-4 py-2.5 text-xs">
                            {recipient.valid ? (
                              <span className="fg-st fg-st-ok">
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                Ready
                              </span>
                            ) : (
                              <span className="fg-st fg-st-err">
                                <AlertCircle className="h-3 w-3 shrink-0" />
                                {recipient.validationError}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={saveEditing}
                                  className="text-xs font-bold text-[var(--green)] hover:underline"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="text-xs font-medium text-[var(--mute)] hover:text-[var(--ink)]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-3 opacity-80 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => startEditing(recipient)}
                                  className="text-xs font-semibold text-[var(--mute)] transition-colors hover:text-[var(--green)]"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteRecipient(recipient.id)}
                                  aria-label={`Remove ${recipient.email}`}
                                  className="text-[var(--mute)] transition-all hover:scale-110 hover:text-[var(--red)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {selectedCount > 0 && (
            <div className="fg-subsurface flex flex-wrap items-center justify-between gap-3 border-t-[1.5px] border-[var(--ink)] px-5 py-3.5">
              <span className="font-mono text-xs font-medium text-[var(--ink-soft)] tabular-nums">
                {selectedCount} {selectedCount === 1 ? 'recipient' : 'recipients'} ready for
                personalized templates
              </span>
              <button
                type="button"
                onClick={onContinueToCompose}
                className="btn-primary-kinetic group inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap shrink-0"
              >
                <span>Continue to Compose</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          )}
        </section>
      </GlassReveal>
    </StaggerView>
  );
}
