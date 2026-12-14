import * as XLSX from 'xlsx';
import type { ColumnMapping, ParsedCsvData, Recipient } from '../types';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
      return cell || `Column ${idx + 1}`;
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
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = (cells[idx] ?? '').trim();
    });
    return obj;
  });

  return { headers, rows, fileName, ...extraMeta };
}

export function parseCsvText(csvText: string, fileName = 'pasted-contacts.csv'): ParsedCsvData {
  const matrix = parseRawCsvMatrix(csvText);
  return parseMatrixToTabularData(matrix, fileName);
}

/**
 * Parses an Excel (.xlsx / .xls) workbook ArrayBuffer into structured recipient data.
 * Retains all sheet matrices so users can switch tabs on multi-sheet workbooks.
 */
export function parseExcelArrayBuffer(buffer: ArrayBuffer, fileName: string): ParsedCsvData {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = workbook.SheetNames ?? [];

  if (sheetNames.length === 0) {
    return { headers: [], rows: [], fileName, sheetNames: [], activeSheet: '', sheetMatrices: {} };
  }

  const sheetMatrices: Record<string, string[][]> = {};
  for (const name of sheetNames) {
    const worksheet = workbook.Sheets[name];
    if (!worksheet) {
      sheetMatrices[name] = [];
      continue;
    }
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      raw: false,
      defval: '',
    });
    sheetMatrices[name] = rawRows.map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
    );
  }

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
  if (!parsed.sheetMatrices || !(sheetName in parsed.sheetMatrices)) {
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
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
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
