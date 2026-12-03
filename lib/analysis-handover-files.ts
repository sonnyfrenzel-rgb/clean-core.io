/**
 * The files of the analysis handover (`lib/analysis-handover.ts`), each spelled by the generator the product already
 * has for it:
 *
 *   Word `.docx`        `blocksDocx` / `blocksDocxParts` (`lib/requirements-export.ts`) — the Documentation pipeline
 *   Markdown `.md`      `blocksMarkdown`, the AI marking as header comment lines (`withAiMarkings`)
 *   Confluence `.html`  `blocksHtml` in a page with the exports' stylesheet (`lib/export-style.ts`)
 *   Workbook `.xlsx`    exceljs, handed in like the portfolio's (`lib/portfolio/export.ts`) — three sheets
 *   CSV `.csv` × 3      `csvCell` (`lib/csv-formula.ts`), formula-safe
 *   BPMN 2.0, PDF and the audit pack are not made here: the page draws the BPMN with `readingExportsOffThread`, prints
 *   the preview for the PDF, and asks `/api/audit-pack/create` for the signed pack, as Documentation and Delivery do.
 *
 * Several files are one ZIP from three formats on (owner, 28.11.2026). Every file spelled here is made in the browser;
 * the optional signed audit pack is the one thing the page asks of the server (`/api/audit-pack/create`, as Delivery
 * does). Nothing is stored. Pure apart from the lazy JSZip of `handoverZip` and `blocksDocx`.
 */
import { blocksDocx, blocksDocxParts, blocksHtml, blocksMarkdown, type DocBlock } from '@/lib/requirements-export';
import { withAiMarkingHtml, withAiMarkings } from '@/lib/ai-marking';
import { csvCell, startsLikeFormula } from '@/lib/csv-formula';
import { escapeHtml } from '@/lib/export-safety';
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
  if (kind === 'zip') return `${base}-analysis-handover.zip`;
  if (kind.startsWith('csv:')) return `${base}-${kind.slice(4)}.csv`;
  return `${base}-analysis-handover.${kind}`;
}

/* ------------------------------------------------------------------ the document formats */

/** The SAP identifiers the document names that need an attribution (CC BY 4.0), as blocks — none where none does. */
export function attributionBlocks(blocks: readonly DocBlock[]): DocBlock[] {
  const texts = blocks.flatMap((b) => (b.k === 'table' ? b.rows.flat() : b.k === 'p' || b.k === 'note' ? [b.text] : b.k === 'ul' || b.k === 'ol' ? b.items : []));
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

export function handoverDocxParts(blocks: DocBlock[], statements: readonly string[]): Record<string, string> {
  return blocksDocxParts(withAttribution(blocks), { aiStatements: statements });
}

export function handoverDocx(blocks: DocBlock[], statements: readonly string[]): Promise<Blob> {
  return blocksDocx(withAttribution(blocks), { aiStatements: statements });
}

/* ------------------------------------------------------------------ the tables */

/** One table as CSV — RFC 4180, every cell quoted, a cell a spreadsheet would run as a formula written as text. */
export function handoverCsv(table: HandoverTable): string {
  return [table.head, ...table.rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** What the workbook needs of exceljs — handed in, so a spec can pass the real library and the page loads it lazily. */
export interface HandoverExcel {
  Workbook: new () => {
    description: string;
    addWorksheet(name: string): {
      columns: { header: string; width?: number }[];
      addRow(values: (string | number)[]): unknown;
    };
    xlsx: { writeBuffer(): Promise<ArrayBuffer | Uint8Array> };
  };
}

const safe = (value: string): string => (startsLikeFormula(value) ? `'${value}` : value);

/** The workbook: three sheets — SAP objects, business rules, findings — in the order of `handoverTables`. */
export async function handoverWorkbook(ExcelJS: HandoverExcel, tables: readonly HandoverTable[]): Promise<ArrayBuffer | Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.description = HANDOVER_TABLES_NOTE;
  for (const t of tables) {
    const sheet = wb.addWorksheet(t.name);
    sheet.columns = t.head.map((header) => ({ header, width: Math.min(60, Math.max(12, header.length + 4)) }));
    for (const row of t.rows) sheet.addRow(row.map(safe));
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
