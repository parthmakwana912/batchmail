import { strFromU8, unzipSync } from 'fflate';
import type { ColumnMapping, ParsedCsvData, Recipient } from '../types';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_XLSX_COMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB upload cap
const MAX_XLSX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB decompressed cap (zip-bomb guard)
const MAX_XLSX_ENTRIES = 200;
const FORBIDDEN_HEADER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const SAMPLE_CSV = `Name,Email,Company,Role
Aarav Sharma,aarav.sharma@example.com,Northstar Labs,Product Lead
Maya Lin,maya.lin@example.com,Brightline Studio,Design Director
Daniel Okafor,daniel.okafor@example.com,Meridian Cloud,Engineering Manager
Sofia Morales,sofia.morales@example.com,Helios Analytics,Head of Operations
Liam Bennett,liam.bennett@example.com,Crescent Ventures,Partner`;

/**
 * Parses an RFC-4180 CSV string into a 2D array of cell strings.
 * Handles quoted fields, escaped quotes (""), embedded newlines, and UTF-8 BOM.
 */
export function parseRawCsvMatrix(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Converts a 2D string matrix (from CSV or Excel sheet) into structured headers and row objects.
 * Automatically detects headerless files (e.g. "Alice,alice@example.com").
 */
export function parseMatrixToTabularData(
  matrix: string[][],
  fileName: string,
  extraMeta?: Pick<ParsedCsvData, 'sheetNames' | 'activeSheet' | 'sheetMatrices'>
): ParsedCsvData {
  const nonEmptyMatrix = matrix
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (nonEmptyMatrix.length === 0) {
    return { headers: [], rows: [], fileName, ...extraMeta };
  }

  const maxCols = nonEmptyMatrix.reduce((max, row) => Math.max(max, row.length), 0);
  const firstRow = nonEmptyMatrix[0];
  const looksHeaderless = firstRow.some((cell) => EMAIL_REGEX.test(cell));

  let headers: string[];
  let dataRows: string[][];

  if (looksHeaderless) {
    headers = Array.from({ length: maxCols }, (_, idx) => {
      const cell = firstRow[idx] ?? '';
      if (EMAIL_REGEX.test(cell)) return 'Email';
      if (idx === 0) return 'Name';
      return `Column ${idx + 1}`;
    });
    dataRows = nonEmptyMatrix;
  } else {
    headers = Array.from({ length: maxCols }, (_, idx) => {
      const cell = (firstRow[idx] ?? '').trim();
      const safeCell = FORBIDDEN_HEADER_KEYS.has(cell.toLowerCase()) ? `Column ${idx + 1}` : cell;
      return safeCell || `Column ${idx + 1}`;
    });
    dataRows = nonEmptyMatrix.slice(1);
  }

  // Ensure unique header names
  const seen = new Map<string, number>();
  headers = headers.map((header) => {
    const count = seen.get(header) ?? 0;
    seen.set(header, count + 1);
    return count === 0 ? header : `${header} (${count + 1})`;
  });

  const rows: Record<string, string>[] = dataRows.map((cells) => {
    const obj: Record<string, string> = Object.create(null);
    headers.forEach((header, idx) => {
      obj[header] = (cells[idx] ?? '').trim();
    });
    return { ...obj };
  });

  return { headers, rows, fileName, ...extraMeta };
}

export function parseCsvText(csvText: string, fileName = 'pasted-contacts.csv'): ParsedCsvData {
  const matrix = parseRawCsvMatrix(csvText);
  return parseMatrixToTabularData(matrix, fileName);
}

function columnLettersToIndex(letters: string): number {
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      index = index * 26 + (code - 64);
    }
  }
  return Math.max(0, index - 1);
}

function parseXmlDocument(xmlText: string): Document {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Malformed XML inside workbook.');
  }
  return doc;
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const results: Element[] = [];
  const all = root.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName) {
      results.push(el);
    }
  }
  return results;
}

function normalizeZipTargetPath(target: string): string {
  const cleaned = target.replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleaned.includes('..')) {
    throw new Error('Invalid worksheet path inside workbook.');
  }
  return cleaned.startsWith('xl/') ? cleaned : `xl/${cleaned}`;
}

function parseSharedStringsXml(xmlText: string): string[] {
  const doc = parseXmlDocument(xmlText);
  const siNodes = getElementsByLocalName(doc, 'si');
  return siNodes.map((si) => {
    const textNodes = getElementsByLocalName(si, 't');
    return textNodes.map((t) => t.textContent ?? '').join('');
  });
}

function parseWorksheetXml(xmlText: string, sharedStrings: string[]): string[][] {
  const doc = parseXmlDocument(xmlText);
  const rowNodes = getElementsByLocalName(doc, 'row');
  const matrix: string[][] = [];

  for (const rowEl of rowNodes) {
    const rowCells: string[] = [];
    const cellNodes = Array.from(rowEl.children).filter((el) => el.localName === 'c');

    for (let i = 0; i < cellNodes.length; i++) {
      const cellEl = cellNodes[i];
      const refAttr = cellEl.getAttribute('r') ?? '';
      const colMatch = /^([A-Z]+)\d+$/i.exec(refAttr);
      const colIdx = colMatch ? columnLettersToIndex(colMatch[1].toUpperCase()) : i;

      while (rowCells.length <= colIdx) {
        rowCells.push('');
      }

      const cellType = cellEl.getAttribute('t') ?? '';
      let value = '';

      if (cellType === 's') {
        const vNode = Array.from(cellEl.children).find((el) => el.localName === 'v');
        const idx = Number(vNode?.textContent ?? '');
        value = Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length
          ? sharedStrings[idx]
          : '';
      } else if (cellType === 'inlineStr') {
        const tNodes = getElementsByLocalName(cellEl, 't');
        value = tNodes.map((t) => t.textContent ?? '').join('');
      } else if (cellType === 'b') {
        const vNode = Array.from(cellEl.children).find((el) => el.localName === 'v');
        value = vNode?.textContent === '1' ? 'TRUE' : 'FALSE';
      } else {
        const vNode = Array.from(cellEl.children).find((el) => el.localName === 'v');
        value = vNode?.textContent ?? '';
      }

      rowCells[colIdx] = value.trim();
    }

    if (rowCells.some((cell) => cell.length > 0)) {
      matrix.push(rowCells);
    }
  }

  return matrix;
}

/**
 * Safely parses an Excel (.xlsx) workbook ArrayBuffer using fflate + native browser DOMParser
 * with strict zip-bomb bounds and zero prototype pollution exposure.
 */
export function parseExcelArrayBuffer(buffer: ArrayBuffer, fileName: string): ParsedCsvData {
  if (buffer.byteLength > MAX_XLSX_COMPRESSED_BYTES) {
    throw new Error('Excel file exceeds the 10 MB size limit.');
  }

  const bytes = new Uint8Array(buffer);
  // Check ZIP magic header (PK\x03\x04) vs legacy binary .xls (OLE2)
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error(
      'Legacy binary .xls files are not supported. Please save your spreadsheet as .xlsx or .csv and upload again.'
    );
  }

  let totalUncompressed = 0;
  let entryCount = 0;
  const files = unzipSync(bytes, {
    filter(file) {
      entryCount += 1;
      if (entryCount > MAX_XLSX_ENTRIES) {
        throw new Error('Workbook contains too many archive entries.');
      }
      if (!file.name.startsWith('xl/') || file.name.includes('..')) {
        return false;
      }
      if (!file.name.endsWith('.xml') && !file.name.endsWith('.rels')) {
        return false;
      }
      totalUncompressed += file.originalSize || 0;
      if (totalUncompressed > MAX_XLSX_UNCOMPRESSED_BYTES) {
        throw new Error('Workbook exceeds safe decompressed size limits.');
      }
      return true;
    },
  });

  const workbookBytes = files['xl/workbook.xml'];
  if (!workbookBytes) {
    throw new Error('Invalid .xlsx file: missing workbook metadata.');
  }

  const sharedStringsBytes = files['xl/sharedStrings.xml'];
  const sharedStrings = sharedStringsBytes
    ? parseSharedStringsXml(strFromU8(sharedStringsBytes))
    : [];

  // Map relationship IDs -> worksheet file paths
  const relMap = new Map<string, string>();
  const relsBytes = files['xl/_rels/workbook.xml.rels'];
  if (relsBytes) {
    const relsDoc = parseXmlDocument(strFromU8(relsBytes));
    for (const rel of getElementsByLocalName(relsDoc, 'Relationship')) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        relMap.set(id, normalizeZipTargetPath(target));
      }
    }
  }

  const workbookDoc = parseXmlDocument(strFromU8(workbookBytes));
  const sheetNodes = getElementsByLocalName(workbookDoc, 'sheet');
  if (sheetNodes.length === 0) {
    return { headers: [], rows: [], fileName, sheetNames: [], activeSheet: '', sheetMatrices: {} };
  }

  const sheetNames: string[] = [];
  const sheetMatrices: Record<string, string[][]> = {};

  sheetNodes.forEach((sheetEl, index) => {
    const rawName = (sheetEl.getAttribute('name') || `Sheet ${index + 1}`).trim();
    const safeName = FORBIDDEN_HEADER_KEYS.has(rawName.toLowerCase())
      ? `Sheet ${index + 1}`
      : rawName;
    const relId =
      sheetEl.getAttribute('r:id') ??
      sheetEl.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id'
      ) ??
      '';
    const sheetPath = relMap.get(relId) ?? `xl/worksheets/sheet${index + 1}.xml`;
    const sheetBytes = files[sheetPath];

    sheetNames.push(safeName);
    sheetMatrices[safeName] = sheetBytes
      ? parseWorksheetXml(strFromU8(sheetBytes), sharedStrings)
      : [];
  });

  // Default to the first non-empty sheet
  const activeSheet =
    sheetNames.find((name) =>
      sheetMatrices[name].some((row) => row.some((cell) => cell.length > 0))
    ) ?? sheetNames[0];

  return parseMatrixToTabularData(sheetMatrices[activeSheet] ?? [], fileName, {
    sheetNames,
    activeSheet,
    sheetMatrices,
  });
}

export function switchExcelSheet(parsed: ParsedCsvData, sheetName: string): ParsedCsvData {
  if (!parsed.sheetMatrices || !Object.prototype.hasOwnProperty.call(parsed.sheetMatrices, sheetName)) {
    return parsed;
  }
  return parseMatrixToTabularData(parsed.sheetMatrices[sheetName], parsed.fileName, {
    sheetNames: parsed.sheetNames,
    activeSheet: sheetName,
    sheetMatrices: parsed.sheetMatrices,
  });
}

export function detectColumnMapping(headers: string[], rows: Record<string, string>[]): ColumnMapping {
  const lowerHeaders = headers.map((h) => ({ raw: h, lower: h.toLowerCase().trim() }));

  // Detect email column
  let emailColumn =
    lowerHeaders.find((h) =>
      ['email', 'email id', 'email_id', 'emailid', 'e-mail', 'email address', 'email_address', 'mail'].includes(h.lower)
    )?.raw ||
    lowerHeaders.find((h) => h.lower.includes('email') || h.lower.includes('mail'))?.raw ||
    '';

  if (!emailColumn && rows.length > 0) {
    emailColumn =
      headers.find((h) => rows.some((row) => EMAIL_REGEX.test(row[h] ?? ''))) || headers[1] || headers[0] || '';
  }

  // Detect name column
  let nameColumn =
    lowerHeaders.find(
      (h) =>
        h.raw !== emailColumn &&
        ['name', 'full name', 'full_name', 'fullname', 'recipient', 'recipient name', 'first name', 'first_name', 'contact'].includes(
          h.lower
        )
    )?.raw ||
    lowerHeaders.find((h) => h.raw !== emailColumn && h.lower.includes('name'))?.raw ||
    headers.find((h) => h !== emailColumn) ||
    '';

  return { nameColumn, emailColumn };
}

export function validateEmailAddress(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function buildRecipientsFromCsv(
  parsed: ParsedCsvData,
  mapping: ColumnMapping
): Recipient[] {
  const seenEmails = new Set<string>();

  return parsed.rows.map((row, index) => {
    const rawName = mapping.nameColumn ? (row[mapping.nameColumn] ?? '').trim() : '';
    const rawEmail = mapping.emailColumn ? (row[mapping.emailColumn] ?? '').trim() : '';
    const normalizedEmail = rawEmail.toLowerCase();

    const extra: Record<string, string> = {};
    for (const header of parsed.headers) {
      if (header !== mapping.nameColumn && header !== mapping.emailColumn) {
        extra[header] = (row[header] ?? '').trim();
      }
    }

    let valid = true;
    let validationError: string | undefined;

    if (!rawEmail) {
      valid = false;
      validationError = 'Missing email address';
    } else if (!validateEmailAddress(rawEmail)) {
      valid = false;
      validationError = 'Invalid email format';
    } else if (seenEmails.has(normalizedEmail)) {
      valid = false;
      validationError = 'Duplicate email address';
    } else {
      seenEmails.add(normalizedEmail);
    }

    return {
      id: `rcpt-${index + 1}-${normalizedEmail || 'empty'}`,
      name: rawName,
      email: rawEmail,
      extra,
      valid,
      validationError,
      selected: valid,
    };
  });
}

export function revalidateRecipients(recipients: Recipient[]): Recipient[] {
  const seenEmails = new Set<string>();

  return recipients.map((r) => {
    const trimmedEmail = r.email.trim();
    const normalized = trimmedEmail.toLowerCase();
    let valid = true;
    let validationError: string | undefined;

    if (!trimmedEmail) {
      valid = false;
      validationError = 'Missing email address';
    } else if (!validateEmailAddress(trimmedEmail)) {
      valid = false;
      validationError = 'Invalid email format';
    } else if (seenEmails.has(normalized)) {
      valid = false;
      validationError = 'Duplicate email address';
    } else {
      seenEmails.add(normalized);
    }

    return {
      ...r,
      email: trimmedEmail,
      valid,
      validationError,
      selected: valid ? r.selected : false,
    };
  });
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadSampleCsv(): void {
  triggerCsvDownload('dispatch-sample-recipients.csv', SAMPLE_CSV);
}

export function exportDeliveryReportCsv(
  logs: Array<{
    name: string;
    email: string;
    status: string;
    sentAt?: string;
    messageId?: string;
    error?: string;
  }>
): void {
  const header = ['Name', 'Email', 'Status', 'Sent At', 'Gmail Message ID', 'Error'];
  const lines = [
    header.join(','),
    ...logs.map((entry) =>
      [
        entry.name,
        entry.email,
        entry.status,
        entry.sentAt ?? '',
        entry.messageId ?? '',
        entry.error ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  const timestamp = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(`dispatch-delivery-report-${timestamp}.csv`, lines.join('\n'));
}
