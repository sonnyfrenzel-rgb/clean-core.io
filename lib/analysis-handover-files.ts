/**
 * The files of the analysis handover (`lib/analysis-handover.ts`), each spelled by the generator the product already
 * has for it:
 *
 *   Word `.docx`        `blocksDocx` / `blocksDocxParts` (`lib/requirements-export.ts`) — the Documentation pipeline
 *   Markdown `.md`      `blocksMarkdown`, the AI marking as header comment lines (`withAiMarkings`)
 *   Confluence `.html`  `blocksHtml` in a page with the exports' stylesheet (`lib/export-style.ts`)
 *   Workbook `.xlsx`    exceljs, handed in like the portfolio's (`lib/portfolio/export.ts`) — one sheet per table,
 *                       styled header row, frozen first row, auto filter, widths from the content
 *   CSV `.csv` × 3      `csvCell` (`lib/csv-formula.ts`), formula-safe
 *   BPMN 2.0, PDF and the audit pack are not made here: the page draws the BPMN with `readingExportsOffThread`, prints
 *   the preview for the PDF, and asks `/api/audit-pack/create` for the signed pack, as Documentation and Delivery do.
 *
 * Several files are one ZIP from three formats on (owner, 28.11.2026). Every file spelled here is made in the browser;
 * the optional signed audit pack is the one thing the page asks of the server (`/api/audit-pack/create`, as Delivery
 * does). Nothing is stored. Pure apart from the lazy JSZip of `handoverZip` and `blocksDocx`.
 */
import { blocksDocx, blocksDocxParts, blocksHtml, blocksMarkdown, type DocBlock, type DocxFrame } from '@/lib/requirements-export';
import { withAiMarkingHtml, withAiMarkings } from '@/lib/ai-marking';
import { csvCell, startsLikeFormula } from '@/lib/csv-formula';
import { escapeHtml } from '@/lib/export-safety';
import { screenProgramText } from '@/lib/sensitive-text';
import { EXPORT_STYLE_ELEMENT } from '@/lib/export-style';
import { SAP_DOCS_ATTRIBUTION_HEADING, SAP_DOCS_ATTRIBUTION_LEAD, sapReferenceAttributions } from '@/lib/sap-reference-check';
import { HANDOVER_TABLES_NOTE, type HandoverTable } from '@/lib/analysis-handover';

/* ------------------------------------------------------------------ formats */

export const HANDOVER_FORMATS = ['docx', 'pdf', 'md', 'html', 'bpmn', 'xlsx', 'csv', 'auditpack'] as const;
export type HandoverFormat = (typeof HANDOVER_FORMATS)[number];

/** The formats on by default — the mockup's, without the evidence JSON (a later row, owner 28.11.2026). */
export const DEFAULT_HANDOVER_FORMATS: ReadonlySet<HandoverFormat> = new Set<HandoverFormat>(['docx', 'pdf', 'bpmn', 'xlsx']);

/** How many files a choice gives: the CSV is three. */
export function handoverFileCount(formats: ReadonlySet<HandoverFormat>): number {
  let n = 0;
  for (const f of formats) n += f === 'csv' ? 3 : 1;
  return n;
}

/** The formats the browser saves as files — the PDF comes from the print dialog, not a download. */
export const savedFormats = (formats: ReadonlySet<HandoverFormat>): HandoverFormat[] => HANDOVER_FORMATS.filter((f) => formats.has(f) && f !== 'pdf');

/** One ZIP from three saved formats on; one or two formats are saved as their own files. */
export const handoverZipped = (formats: ReadonlySet<HandoverFormat>): boolean => savedFormats(formats).length >= 3;

/* ------------------------------------------------------------------ names */

/** The program's name as a file name: letters, digits, dot, dash and underscore. */
export function handoverBase(program: string): string {
  return program.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'program';
}

export function handoverFileName(program: string, kind: 'docx' | 'md' | 'html' | 'pdf' | 'xlsx' | 'zip' | 'auditpack' | `csv:${HandoverTable['slug']}`): string {
  const base = handoverBase(program);
  if (kind === 'auditpack') return `${base}_AuditPack.zip`;
  if (kind === 'xlsx') return `${base}-analysis-tables.xlsx`;
  if (kind === 'zip') return `${base}-analysis-report.zip`;
  if (kind.startsWith('csv:')) return `${base}-${kind.slice(4)}.csv`;
  return `${base}-analysis-report.${kind}`;
}

/* ------------------------------------------------------------------ the document formats */

/** The SAP identifiers the document names that need an attribution (CC BY 4.0), as blocks — none where none does. */
export function attributionBlocks(blocks: readonly DocBlock[]): DocBlock[] {
  const texts = blocks.flatMap((b) =>
    b.k === 'table' ? b.rows.flat()
    : b.k === 'p' || b.k === 'note' || b.k === 'callout' ? [b.text]
    : b.k === 'ul' || b.k === 'ol' ? b.items
    : b.k === 'facts' ? b.items.map(([, v]) => v)
    : [],
  );
  const attributions = sapReferenceAttributions(...texts);
  if (!attributions.length) return [];
  return [
    { k: 'h', level: 3, text: SAP_DOCS_ATTRIBUTION_HEADING },
    { k: 'p', text: SAP_DOCS_ATTRIBUTION_LEAD },
    { k: 'ul', items: attributions },
  ];
}

const withAttribution = (blocks: DocBlock[]): DocBlock[] => [...blocks, ...attributionBlocks(blocks)];

export function handoverMarkdown(blocks: DocBlock[], statements: readonly string[], fileName: string): string {
  return withAiMarkings(fileName, blocksMarkdown(withAttribution(blocks)), statements);
}

export function handoverHtml(blocks: DocBlock[], statements: readonly string[], title: string): string {
  const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
${EXPORT_STYLE_ELEMENT}
</head>
<body>
${blocksHtml(withAttribution(blocks))}
</body>
</html>
`;
  return withAiMarkingHtml(page, statements);
}

/** The document's name in the running head and on the cover's eyebrow (owner, 13.12.2026). */
export const HANDOVER_REPORT_NAME = 'Analysis report';

/** What the Word file's frame needs of the report: the program's names, the run it restates, the day it is made. */
export interface HandoverFrameInput {
  /** The program id — the project's name (`HandoverInput.program`). */
  program: string;
  /** The business title, or null where the program has none. */
  title: string | null;
  runId: string;
  /** `YYYY-MM-DD`, the day the file is made. */
  createdOn: string;
}

/**
 * The Word file's frame: running head "program name · program id · Analysis report" with the run id right, foot
 * "Restates signed run <id> · not signed · created <date>" with "Page n of m", the cover's head with the mark. The
 * names are screened like every text of the blocks (`handoverBlocks`): they stand on every page.
 */
export function handoverDocxFrame(f: HandoverFrameInput): DocxFrame {
  const program = screenProgramText(f.program);
  const title = f.title ? screenProgramText(f.title).trim() : '';
  const named = title && title !== program ? title : null;
  return {
    head: [...(named ? [named] : []), program, HANDOVER_REPORT_NAME],
    headRight: f.runId,
    foot: `Restates signed run ${f.runId} · not signed · created ${f.createdOn}`,
    mark: 'Clean-Core.io',
    coverRight: `Restates signed run ${f.runId}`,
  };
}

/** The Word file's parts, as text. `frame` (`handoverDocxFrame`): head, foot, page fields and the contents field. */
export function handoverDocxParts(blocks: DocBlock[], statements: readonly string[], frame: DocxFrame | null = null): Record<string, string> {
  return blocksDocxParts(withAttribution(blocks), { aiStatements: statements, frame });
}

export function handoverDocx(blocks: DocBlock[], statements: readonly string[], frame: DocxFrame | null = null): Promise<Blob> {
  return blocksDocx(withAttribution(blocks), { aiStatements: statements, frame });
}

/* ------------------------------------------------------------------ the tables */

/** One table as CSV — RFC 4180, every cell quoted, a cell a spreadsheet would run as a formula written as text. */
export function handoverCsv(table: HandoverTable): string {
  return [table.head, ...table.rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** One cell of a worksheet, as far as the workbook writes it. */
interface HandoverCell {
  value: unknown;
  font?: unknown;
  fill?: unknown;
  alignment?: unknown;
  border?: unknown;
  numFmt?: string;
}

/** What the workbook needs of exceljs — handed in, so a spec can pass the real library and the page loads it lazily. */
export interface HandoverExcel {
  Workbook: new () => {
    description: string;
    creator?: string;
    addWorksheet(name: string): {
      columns: { header: string; width?: number }[];
      addRow(values: (string | number)[]): unknown;
      getRow(n: number): { height?: number; getCell(c: number): HandoverCell };
      views?: unknown;
      autoFilter?: unknown;
    };
    xlsx: { writeBuffer(): Promise<ArrayBuffer | Uint8Array> };
  };
}

const safe = (value: string): string => (startsLikeFormula(value) ? `'${value}` : value);

/** A column's letters: 1 → A, 27 → AA. */
export function columnLetters(n: number): string {
  let out = '';
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) out = String.fromCharCode(65 + ((k - 1) % 26)) + out;
  return out;
}

/** The widest column the workbook draws, in characters; wider text wraps. */
export const WORKBOOK_MAX_WIDTH = 60;
const WORKBOOK_MIN_WIDTH = 10;
/**
 * A whole number short enough to stay exact — the only text the workbook writes as a number. A leading zero (`0005`,
 * a literal from the code) is text: as a number it would lose the zeros.
 */
const WHOLE = /^(0|[1-9]\d{0,8})$/;

/** How each column is drawn: its width from the longest line it holds (capped), whether it wraps, whether it is a count. */
export function workbookColumns(table: Pick<HandoverTable, 'head' | 'rows'>): Array<{ width: number; wrap: boolean; numeric: boolean }> {
  return table.head.map((header, c) => {
    const cells = table.rows.map((r) => r[c] ?? '');
    const longest = Math.max(...[header, ...cells].flatMap((t) => t.split('\n')).map((l) => l.length));
    const filled = cells.filter((t) => t !== '');
    return {
      width: Math.min(WORKBOOK_MAX_WIDTH, Math.max(WORKBOOK_MIN_WIDTH, longest + 2)),
      wrap: longest + 2 > WORKBOOK_MAX_WIDTH || cells.some((t) => t.includes('\n')),
      numeric: filled.length > 0 && filled.every((t) => WHOLE.test(t)),
    };
  });
}

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } } as const;
/** The level column says in its header that it is orientation; its header is set apart in a lighter slate. */
const ORIENTATION_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } } as const;

/**
 * The workbook: one sheet per table, in the order of `handoverTables` — a styled header row that stays frozen, an
 * auto filter over the table, widths from the content (capped, longer text wraps), whole-number columns as numbers.
 * Every text cell formula-safe.
 */
export async function handoverWorkbook(ExcelJS: HandoverExcel, tables: readonly HandoverTable[]): Promise<ArrayBuffer | Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.description = HANDOVER_TABLES_NOTE;
  wb.creator = 'Clean-Core.io';
  for (const t of tables) {
    const sheet = wb.addWorksheet(t.name);
    const shape = workbookColumns(t);
    sheet.columns = t.head.map((header, c) => ({ header, width: shape[c].width }));
    for (const row of t.rows) sheet.addRow(row.map((v, c) => (shape[c]?.numeric && WHOLE.test(v) ? Number(v) : safe(v))));
    const head = sheet.getRow(1);
    head.height = 30;
    t.head.forEach((header, c) => {
      const cell = head.getCell(c + 1);
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = /orientation/i.test(header) ? ORIENTATION_FILL : HEADER_FILL;
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
    t.rows.forEach((_, r) => {
      const line = sheet.getRow(r + 2);
      shape.forEach((col, c) => {
        const cell = line.getCell(c + 1);
        cell.alignment = { vertical: 'top', wrapText: col.wrap };
        if (col.numeric) cell.numFmt = '0';
      });
    });
    sheet.views = [{ state: 'frozen', xSplit: 0, ySplit: 1, topLeftCell: 'A2', activeCell: 'A2' }];
    if (t.head.length) sheet.autoFilter = `A1:${columnLetters(t.head.length)}${t.rows.length + 1}`;
  }
  return wb.xlsx.writeBuffer();
}

/* ------------------------------------------------------------------ the bundle */

export interface HandoverFile {
  name: string;
  blob: Blob;
}

/** Several files in one ZIP, each under its own name. */
export async function handoverZip(files: readonly HandoverFile[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.blob);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip' });
}

/** "~190 KB" — what a file weighs, for the list of files. */
export function sizeWords(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
