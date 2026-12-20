/**
 * A small, dependency-free CSV reader and writer (RFC 4180 with the usual
 * real-world extras: semicolon or tab delimiters, a UTF-8 byte order mark,
 * and quoted fields that contain line breaks).
 */

export type CsvDelimiter = ',' | ';' | '\t';

export interface CsvFormat {
  delimiter: CsvDelimiter;
  /** Decimal mark used for numbers: "." or ",". */
  decimal: '.' | ',';
}

/** The format spreadsheet apps expect in most of continental Europe. */
export const SEMICOLON_FORMAT: CsvFormat = { delimiter: ';', decimal: ',' };
/** The international default. */
export const COMMA_FORMAT: CsvFormat = { delimiter: ',', decimal: '.' };

/** Picks the CSV flavour a spreadsheet in the given locale will open cleanly. */
export function csvFormatForLocale(locale: string | undefined): CsvFormat {
  try {
    const decimal = new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === 'decimal')?.value;
    return decimal === ',' ? SEMICOLON_FORMAT : COMMA_FORMAT;
  } catch {
    return COMMA_FORMAT;
  }
}

/** Guesses the delimiter from the header line (ignoring quoted text). */
export function detectDelimiter(text: string): CsvDelimiter {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const counts: Record<CsvDelimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const char of firstLine) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === ',' || char === ';' || char === '\t')) counts[char] += 1;
  }
  if (counts['\t'] > counts[';'] && counts['\t'] > counts[',']) return '\t';
  return counts[';'] > counts[','] ? ';' : ',';
}

/** Parses CSV text into rows of strings. Blank lines are skipped. */
export function parseCsv(text: string, delimiter: CsvDelimiter = detectDelimiter(text)): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let index = 0;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };

  while (index < source.length) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === '') {
      quoted = true;
    } else if (char === delimiter) {
      endField();
    } else if (char === '\n') {
      endRow();
    } else if (char === '\r') {
      if (source[index + 1] === '\n') index += 1;
      endRow();
    } else {
      field += char;
    }
    index += 1;
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

export interface CsvTable {
  headers: string[];
  /** One object per data row, keyed by the header text as written. */
  records: Record<string, string>[];
  delimiter: CsvDelimiter;
}

export function parseCsvTable(text: string): CsvTable {
  const delimiter = detectDelimiter(text);
  const rows = parseCsv(text, delimiter);
  const headers = (rows[0] ?? []).map((header) => header.trim());
  const records = rows.slice(1).map((row) => {
    const record: Record<string, string> = {};
    headers.forEach((header, column) => {
      if (header) record[header] = (row[column] ?? '').trim();
    });
    return record;
  });
  return { headers, records, delimiter };
}

export type CsvValue = string | number | boolean | undefined | null;

/**
 * Text cells that start with one of these are prefixed with an apostrophe so
 * that a spreadsheet shows them as text instead of running them as a formula.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

function formatCell(value: CsvValue, format: CsvFormat): string {
  if (value === undefined || value === null) return '';
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    // Up to 4 decimals, without trailing zeros or exponent notation.
    text = String(Math.round(value * 10000) / 10000);
    if (format.decimal === ',') text = text.replace('.', ',');
  } else if (typeof value === 'boolean') {
    text = value ? 'true' : 'false';
  } else {
    text = FORMULA_START.test(value) ? `'${value}` : value;
  }
  if (text.includes('"') || text.includes(format.delimiter) || /[\r\n]/.test(text) || /^\s|\s$/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Serialises rows to CSV text with CRLF line endings. */
export function toCsv(headers: readonly string[], rows: readonly (readonly CsvValue[])[], format: CsvFormat): string {
  const lines = [headers.map((header) => formatCell(header, format)).join(format.delimiter)];
  for (const row of rows) {
    lines.push(row.map((cell) => formatCell(cell, format)).join(format.delimiter));
  }
  return `${lines.join('\r\n')}\r\n`;
}
