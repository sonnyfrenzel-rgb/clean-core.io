/**
 * The formats of the analysis report v2 as the page offers them (owner, 13.12.2026, Q2): Word and PDF by default —
 * two files, no ZIP — and BPMN, the workbook, CSV, Markdown, Confluence and the signed audit pack as one-tap extras.
 * The download's words name what it saves. Pure.
 */
import { handoverFileCount, handoverZipped, type HandoverFormat } from '@/lib/analysis-handover-files';

export const REPORT_DEFAULT_FORMATS: ReadonlySet<HandoverFormat> = new Set<HandoverFormat>(['docx', 'pdf']);

const ORDER: readonly HandoverFormat[] = ['docx', 'pdf', 'bpmn', 'xlsx', 'csv', 'md', 'html', 'auditpack'];
export const FORMAT_WORD: Readonly<Record<HandoverFormat, string>> = { docx: 'Word', pdf: 'PDF', bpmn: 'BPMN', xlsx: 'workbook', csv: 'CSV', md: 'Markdown', html: 'Confluence', auditpack: 'audit pack' };

/** "Download Word + PDF" for one or two formats, else the count of files ("as ZIP" from three saved formats on). */
export function downloadLabel(formats: ReadonlySet<HandoverFormat>): string {
  const chosen = ORDER.filter((f) => formats.has(f));
  if (!chosen.length) return 'Choose a format';
  if (chosen.length <= 2) return `Download ${chosen.map((f) => FORMAT_WORD[f]).join(' + ')}`;
  const n = handoverFileCount(formats);
  return `Download ${n} ${n === 1 ? 'file' : 'files'}${handoverZipped(formats) ? ' as ZIP' : ''}`;
}
