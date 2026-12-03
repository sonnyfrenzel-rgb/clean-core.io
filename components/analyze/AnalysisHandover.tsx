'use client';

import React, { useMemo, useState } from 'react';
import { BookOpenText, Check, ChevronLeft, Download, FileSpreadsheet, FileText, Printer, Shield, Table2, Workflow } from 'lucide-react';
import CcButton from '@/components/cc/Button';
import CcCheckbox from '@/components/cc/Checkbox';
import CcLinkButton from '@/components/cc/LinkButton';
import CcMessageStrip from '@/components/cc/MessageStrip';
import CcToast from '@/components/cc/Toast';
import FamilyChip from '@/components/family/FamilyChip';
import { getAuth } from '@/lib/firebase';
import { redesignHref } from '@/lib/redesign';
import { TARGET_EDITION_NAMES } from '@/lib/sap-naming';
import {
  DEFAULT_HANDOVER_OPTIONS,
  HANDOVER_CHAPTER_SPECS,
  PROVENANCE_CHIP,
  aiIncluded,
  chapterDescription,
  handoverBlocks,
  handoverDocument,
  handoverFindings,
  handoverObjects,
  handoverTables,
  type HandoverChapterKey,
  type HandoverDocument,
  type HandoverInput,
  type HandoverOptions,
  type HandoverProvenance,
} from '@/lib/analysis-handover';
import {
  DEFAULT_HANDOVER_FORMATS,
  handoverCsv,
  handoverDocx,
  handoverFileCount,
  handoverFileName,
  handoverHtml,
  handoverMarkdown,
  handoverWorkbook,
  handoverZip,
  handoverZipped,
  savedFormats,
  sizeWords,
  type HandoverExcel,
  type HandoverFile,
  type HandoverFormat,
} from '@/lib/analysis-handover-files';
import type { DocBlock } from '@/lib/requirements-export';
import type { Project } from '@/lib/types';

/**
 * The analysis handover's page (release 3.5.5; mockup `docs/roadmap/analysis-handover-mockup.html`, screens 2–4):
 * choose the chapters and the formats, look at the document, save the files. One page, three steps, no overlay
 * (ADR-107 (5)). Every file is made in the browser from what `useAnalysisHandover` read — only the optional signed audit pack is asked of the server, as in Delivery; nothing else is sent, nothing is
 * stored, the project does not change. The one primary action is the download.
 */

const FORMAT_SPECS: ReadonlyArray<{ key: HandoverFormat; group: 'document' | 'tools' | 'proof'; label: string; ext: string; description: string; icon: React.ReactNode }> = [
  { key: 'docx', group: 'document', label: 'Word', ext: '.docx', description: "Headings 1–3, real tables, Figure 1 as pictures, appendix on its own pages — your template's styles apply.", icon: <FileText size={16} aria-hidden={true} /> },
  { key: 'pdf', group: 'document', label: 'PDF', ext: 'print', description: 'The preview, printed from your browser ("Save as PDF"). Fixed pages for a board or an archive.', icon: <Printer size={16} aria-hidden={true} /> },
  { key: 'md', group: 'document', label: 'Markdown', ext: '.md', description: 'The same document as text, for a wiki or a repository.', icon: <FileText size={16} aria-hidden={true} /> },
  { key: 'html', group: 'document', label: 'Confluence', ext: '.html', description: 'A page to paste or upload; tables stay tables.', icon: <BookOpenText size={16} aria-hidden={true} /> },
  { key: 'bpmn', group: 'tools', label: 'BPMN 2.0', ext: '.bpmn', description: 'The process for SAP Signavio and other modellers; every element with its line range. Reconstructed, not confirmed. The import into SAP Signavio has not been verified yet.', icon: <Workflow size={16} aria-hidden={true} /> },
  { key: 'xlsx', group: 'tools', label: 'Workbook', ext: '.xlsx', description: 'Three sheets: SAP objects (use, level, successor, lines), business rules, findings. For a backlog or the import of an issue tracker.', icon: <FileSpreadsheet size={16} aria-hidden={true} /> },
  { key: 'csv', group: 'tools', label: 'CSV', ext: '.csv × 3', description: 'The same three tables as plain CSV, formula-safe.', icon: <Table2 size={16} aria-hidden={true} /> },
  { key: 'auditpack', group: 'proof', label: 'Signed audit pack', ext: '.zip', description: 'Made and signed by our server from the run, as in Delivery. Anyone can check it at /verify-pack or offline. The levels A–D are not in it, by design.', icon: <Shield size={16} aria-hidden={true} /> },
];

const GROUP_TITLE = { document: 'The document', tools: 'For your tools', proof: 'Proof' } as const;

/** The list of saved files (mockup screen 4): a badge, what the file is, and the source mark of what it carries. */
const FILE_BADGE: Readonly<Record<HandoverFormat, string>> = { docx: 'DOCX', pdf: 'PDF', md: 'MD', html: 'HTML', bpmn: 'BPMN', xlsx: 'XLSX', csv: 'CSV', auditpack: 'ZIP' };
const FILE_WORDS: Readonly<Record<HandoverFormat, string>> = {
  docx: "The document: the chapters you chose, Figure 1 as pictures, real tables. Opens in Word; your template's styles apply.",
  pdf: "The same document as fixed pages, made by your browser's print dialog — save it there as PDF.",
  md: 'The same document as text, for a wiki or a repository.',
  html: 'The same document as a page to paste into Confluence or upload.',
  bpmn: 'BPMN 2.0 XML with diagram; every element carries file and line range. For SAP Signavio and other modellers; the import into SAP Signavio has not been verified yet.',
  xlsx: 'Sheets: SAP objects (use, level, successor, lines) · Business rules · Findings.',
  csv: 'One of the three tables as CSV, formula-safe.',
  auditpack: 'Signed by the server: the findings, the decision record, the route and the input fingerprint, with their hashes and the signature.',
};
const FILE_PROVENANCE: Readonly<Record<HandoverFormat, HandoverProvenance>> = {
  docx: 'engine',
  pdf: 'engine',
  md: 'engine',
  html: 'engine',
  bpmn: 'reconstructed',
  xlsx: 'orientation',
  csv: 'orientation',
  auditpack: 'signed',
};

function Chip({ p }: { p: HandoverProvenance }) {
  const c = PROVENANCE_CHIP[p];
  return <FamilyChip kind={c.kind} note={c.note} keep />;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The count beside a chapter on the choice page — what the chapter holds, counted. */
function chapterCount(key: HandoverChapterKey, input: HandoverInput): string | null {
  switch (key) {
    case 'process':
      return input.process?.elements != null ? plural(input.process.elements, 'element') : null;
    case 'rules':
      return input.rules ? plural(input.rules.length, 'rule') : null;
    case 'objects':
      return plural(handoverObjects(input).length, 'object');
    case 'score':
      return plural(handoverFindings(input.findings).length, 'finding');
    case 'limits': {
      const n = input.coverage.gaps.reduce((s, g) => s + g.count, 0);
      return plural(n, 'statement');
    }
    case 'questions':
      return input.questions ? plural(input.questions.length, 'question') : null;
    default:
      return null;
  }
}

type Step = 'choose' | 'preview' | 'files';

export default function AnalysisHandover({
  projectId,
  project,
  input,
  owner,
  bpmnXml,
  pending,
}: {
  projectId: string;
  project: Project;
  input: HandoverInput;
  owner: boolean;
  bpmnXml: string | null;
  pending: string[];
}) {
  const [chapters, setChapters] = useState<Set<HandoverChapterKey>>(() => new Set(DEFAULT_HANDOVER_OPTIONS.chapters));
  const [excerpts, setExcerpts] = useState(false);
  const [ai, setAi] = useState(false);
  const [formats, setFormats] = useState<Set<HandoverFormat>>(() => new Set(DEFAULT_HANDOVER_FORMATS));
  const [step, setStepState] = useState<Step>('choose');
  /** A new step opens at its top, as a new page would. */
  const setStep = (next: Step) => {
    setStepState(next);
    window.scrollTo({ top: 0 });
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ files: Array<{ name: string; size: number; format: HandoverFormat }>; zip: { name: string; size: number } | null; printed: boolean } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const options: HandoverOptions = useMemo(() => ({ chapters, excerpts, ai }), [chapters, excerpts, ai]);
  const doc = useMemo(() => handoverDocument(input, options), [input, options]);
  const count = handoverFileCount(formats);
  const formatNames = FORMAT_SPECS.filter((f) => formats.has(f.key)).map((f) => (f.key === 'auditpack' ? 'audit pack' : f.key === 'xlsx' ? 'workbook' : f.label));

  const toggle = <T,>(set: Set<T>, value: T, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(value);
    else next.delete(value);
    return next;
  };

  /** Every chosen file, made here in the browser. */
  const makeFiles = async (): Promise<Array<HandoverFile & { format: HandoverFormat }>> => {
    const blocks = handoverBlocks(doc);
    const statements = aiIncluded(input, options) && input.narrative ? [input.narrative.statement] : [];
    const out: Array<HandoverFile & { format: HandoverFormat }> = [];
    const program = input.program;
    for (const f of savedFormats(formats)) {
      if (f === 'docx') out.push({ format: f, name: handoverFileName(program, 'docx'), blob: await handoverDocx(blocks, statements) });
      else if (f === 'md') {
        const name = handoverFileName(program, 'md');
        out.push({ format: f, name, blob: new Blob([handoverMarkdown(blocks, statements, name)], { type: 'text/markdown;charset=utf-8' }) });
      } else if (f === 'html') out.push({ format: f, name: handoverFileName(program, 'html'), blob: new Blob([handoverHtml(blocks, statements, doc.name)], { type: 'text/html;charset=utf-8' }) });
      else if (f === 'bpmn') {
        if (!bpmnXml) throw new Error('The process is still being drawn. Try again in a moment, or leave BPMN out.');
        const { bpmnFileName } = await import('@/lib/bpmn/export');
        out.push({ format: f, name: bpmnFileName(`${program}_Process`), blob: new Blob([bpmnXml], { type: 'application/xml;charset=utf-8' }) });
      } else if (f === 'xlsx') {
        const mod = await import('exceljs');
        const ExcelJS = ((mod as unknown as { default?: unknown }).default ?? mod) as unknown as HandoverExcel;
        const buffer = await handoverWorkbook(ExcelJS, handoverTables(input, options));
        out.push({ format: f, name: handoverFileName(program, 'xlsx'), blob: new Blob([buffer as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) });
      } else if (f === 'csv') {
        for (const t of handoverTables(input, options)) out.push({ format: f, name: handoverFileName(program, `csv:${t.slug}`), blob: new Blob([handoverCsv(t)], { type: 'text/csv;charset=utf-8' }) });
      } else if (f === 'auditpack') {
        // The signed pack is the server's, as in Delivery: the same route, the same MFA gate, owner only.
        const token = await getAuth().currentUser?.getIdToken();
        if (!token) throw new Error('You are not signed in.');
        const { generateAuditPack } = await import('@/lib/audit-pack');
        out.push({ format: f, name: handoverFileName(program, 'auditpack'), blob: await generateAuditPack({ ...project, id: projectId } as Project, token) });
      }
    }
    return out;
  };

  const download = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const files = await makeFiles();
      const fileSaver = await import('file-saver');
      const save = (fileSaver.saveAs || (fileSaver as unknown as { default?: { saveAs?: typeof fileSaver.saveAs } }).default?.saveAs) as (b: Blob, n: string) => void;
      let zip: { name: string; size: number } | null = null;
      if (handoverZipped(formats)) {
        const blob = await handoverZip(files);
        const name = handoverFileName(input.program, 'zip');
        save(blob, name);
        zip = { name, size: blob.size };
      } else {
        for (const f of files) save(f.blob, f.name);
      }
      const printed = formats.has('pdf');
      setSaved({ files: files.map((f) => ({ name: f.name, size: f.blob.size, format: f.format })), zip, printed });
      setStep('files');
      setToast(
        `Your browser was asked to save ${zip ? `one ZIP with ${plural(files.length, 'file')}` : plural(files.length, 'file')}${printed ? ' and to print the PDF' : ''}. ${files.length || printed ? (formats.has('auditpack') ? 'They go to your device only. The signed audit pack was made by our server from the stored run, as in Delivery; nothing else was sent and nothing was stored.' : 'They go to your device only; nothing was sent and nothing was stored.') : ''}`.trim(),
      );
      if (printed) window.setTimeout(() => window.print(), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const downloadLabel = `Download ${plural(count, 'file')}`;
  const nothingChosen = count === 0;

  return (
    <>
      <div className="cc-no-print flex flex-col gap-4" data-handover-step={step}>
        {step === 'choose' ? (
          <>
            {pending.length ? (
              <p data-handover-pending="" role="status" className="m-0 text-[13px] font-medium text-cc-ink-muted">
                Still reading {pending.join(', ')} — the document shows what is in so far.
              </p>
            ) : null}
            <div className="grid grid-cols-1 items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <section aria-labelledby="ho-chapters" data-handover-chapters="" className="min-w-0 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-4 shadow-cc sm:px-5">
                <h2 id="ho-chapters" className="m-0 text-[15px] font-bold text-cc-ink">
                  What goes in
                </h2>
                <p className="m-0 mt-1 text-[12px] leading-snug text-cc-ink-muted">
                  Every chapter is on by default. Leaving one out removes it from every format; the cover says what was left out.
                </p>
                <ol className="m-0 mt-2 list-none p-0">
                  {HANDOVER_CHAPTER_SPECS.map((c) => {
                    const n = chapterCount(c.key, input);
                    return (
                      <li key={c.key} data-handover-chapter={c.key} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-t border-cc-line py-2 first:border-t-0">
                        <div className="min-w-0 flex-1 basis-64">
                          <CcCheckbox
                            label={<span className="text-[14px] font-semibold">{c.number.length === 1 ? `${c.number} · ${c.label}` : c.label}</span>}
                            help={chapterDescription(c.key, input)}
                            checked={chapters.has(c.key)}
                            onChange={(on) => setChapters((s) => toggle(s, c.key, on))}
                            data-handover-chapter-toggle={c.key}
                          />
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1 text-[12px] text-cc-ink-muted">
                          <Chip p={c.provenance} />
                          {n ? <span data-handover-chapter-count="">{n}</span> : null}
                        </div>
                      </li>
                    );
                  })}
                  <li data-handover-option="excerpts" className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-t border-cc-line py-2">
                    <div className="min-w-0 flex-1 basis-64">
                      <CcCheckbox
                        label={<span className="text-[14px] font-semibold">Code excerpts in the appendix</span>}
                        help="The lines at each finding, literals masked (e-mail, phone, IBAN). Off: line numbers only — safer when the file travels."
                        checked={excerpts}
                        onChange={setExcerpts}
                        data-handover-excerpts=""
                      />
                    </div>
                    <span className="shrink-0 text-[12px] text-cc-ink-muted">{excerpts ? 'on' : 'off'}</span>
                  </li>
                  <li data-handover-option="ai" className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-t border-cc-line py-2">
                    <div className="min-w-0 flex-1 basis-64">
                      <CcCheckbox
                        label={<span className="text-[14px] font-semibold">9 · AI-written parts</span>}
                        help={
                          input.narrative
                            ? `The narrative stored with this run, marked with provider and model: ${input.narrative.statement}. Nothing is generated for the handover.`
                            : 'This run has no stored narrative, so there is nothing to add. When one is stored, it can be added here, marked with provider and model. Nothing is generated for the handover.'
                        }
                        checked={ai && input.narrative !== null}
                        disabled={input.narrative === null}
                        onChange={setAi}
                        data-handover-ai=""
                      />
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 text-[12px] text-cc-ink-muted">
                      <Chip p="ai" />
                      <span>{input.narrative ? (ai ? 'on' : 'off') : 'not stored'}</span>
                    </div>
                  </li>
                </ol>
              </section>

              <section aria-labelledby="ho-formats" data-handover-formats="" className="min-w-0 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-4 shadow-cc sm:px-5">
                <h2 id="ho-formats" className="m-0 text-[15px] font-bold text-cc-ink">
                  Formats
                </h2>
                <p className="m-0 mt-1 text-[12px] leading-snug text-cc-ink-muted">Pick any. Each document format carries the same chapters in the same order.</p>
                {(['document', 'tools', 'proof'] as const).map((group) => (
                  <div key={group}>
                    <p className="m-0 mt-4 mb-1 cc-text-label text-cc-ink-muted">{GROUP_TITLE[group]}</p>
                    <ol className="m-0 list-none p-0">
                      {FORMAT_SPECS.filter((f) => f.group === group).map((f) => {
                        const readerPack = f.key === 'auditpack' && !owner;
                        return (
                          <li key={f.key} data-handover-format={f.key} className="flex items-start gap-3 border-t border-cc-line py-2 first:border-t-0">
                            <span aria-hidden="true" className="mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-cc-row border border-cc-line bg-cc-surface-muted text-cc-ink-muted">
                              {f.icon}
                            </span>
                            <div className="min-w-0 flex-1">
                              <CcCheckbox
                                label={
                                  <span className="text-[14px] font-semibold">
                                    {f.label} <span className="font-cc-mono text-[12px] font-medium text-cc-ink-muted">{f.ext}</span>
                                  </span>
                                }
                                help={readerPack ? 'Only the owner can have the server sign the audit pack; it is offered to them here and in Delivery.' : f.description}
                                checked={formats.has(f.key)}
                                disabled={readerPack}
                                onChange={(on) => setFormats((s) => toggle(s, f.key, on))}
                                data-handover-format-toggle={f.key}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </section>
            </div>

            {error ? (
              <CcMessageStrip state="error" headline="The files could not be made.">
                {error}
              </CcMessageStrip>
            ) : null}
            <div data-handover-footbar="" className="flex flex-wrap items-center gap-3 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-3 shadow-cc">
              <p data-handover-summary="" className="m-0 min-w-[14rem] flex-1 text-[13px] leading-snug text-cc-ink-muted">
                <span className="font-semibold text-cc-ink">{plural(count, 'file')}</span>
                {count ? ` · ${formatNames.join(', ')}.` : ' — choose a format.'} Made in your browser; your browser saves them to this device
                {handoverZipped(formats) ? ' as one ZIP' : ''}
                {formats.has('pdf') ? ', the PDF through its print dialog' : ''}.{' '}
                {formats.has('auditpack')
                  ? 'The signed audit pack is made by our server from the stored run, as in Delivery — the request carries the project and your sign-in, no source code. Nothing is stored, the project does not change.'
                  : 'Nothing is sent, nothing is stored, the project does not change.'}
              </p>
              <CcButton variant="ghost" onClick={() => setStep('preview')} data-handover-preview="">
                Preview the document
              </CcButton>
              <CcButton variant="primary" density="cozy" icon={<Download size={16} aria-hidden={true} />} busy={busy} disabled={nothingChosen} onClick={() => void download()} data-handover-download="">
                {downloadLabel}
              </CcButton>
            </div>
          </>
        ) : null}

        {step === 'preview' ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <CcButton variant="ghost" icon={<ChevronLeft size={16} aria-hidden={true} />} onClick={() => setStep('choose')} data-handover-back-choice="">
                Back to the choice
              </CcButton>
              <span className="flex-1" />
              <CcButton variant="ghost" icon={<Printer size={16} aria-hidden={true} />} onClick={() => window.print()} data-handover-print-now="">
                Print / PDF
              </CcButton>
              <CcButton variant="primary" icon={<Download size={16} aria-hidden={true} />} busy={busy} disabled={nothingChosen} onClick={() => void download()} data-handover-download="">
                {downloadLabel}
              </CcButton>
            </div>
            {error ? (
              <CcMessageStrip state="error" headline="The files could not be made.">
                {error}
              </CcMessageStrip>
            ) : null}
            <div>
              <p className="m-0 cc-text-label text-cc-ink-muted">Preview · what the Word and PDF files show</p>
              <h2 className="m-0 mt-1 text-[15px] font-bold text-cc-ink">{doc.name}</h2>
            </div>
            <div className="grid grid-cols-1 items-start gap-4 min-[1100px]:grid-cols-[13.5rem_minmax(0,1fr)]">
              <nav aria-label="Pages" data-handover-pages-nav="" className="sticky top-16 hidden rounded-cc-card border border-cc-line bg-cc-surface px-4 py-3 shadow-cc min-[1100px]:block">
                <p className="m-0 mb-2 cc-text-label text-cc-ink-muted">Pages</p>
                <ol className="m-0 flex list-none flex-col gap-1 p-0">
                  {pageTitles(doc).map((t, i) => (
                    <li key={t} className="flex gap-2 text-[13px]">
                      <span className="w-5 shrink-0 font-cc-mono text-[12px] text-cc-ink-muted">{i + 1}</span>
                      <a href={`#ho-page-${i + 1}`} className="min-w-0 text-cc-ink underline-offset-2 hover:underline">
                        {t}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
              <HandoverPages doc={doc} runId={input.run.id} />
            </div>
          </>
        ) : null}

        {step === 'files' && saved ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <CcButton variant="ghost" icon={<ChevronLeft size={16} aria-hidden={true} />} onClick={() => setStep('choose')} data-handover-choose-again="">
                Choose again
              </CcButton>
            </div>
            <div className="grid grid-cols-1 items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <section aria-labelledby="ho-files" data-handover-files="" className="min-w-0 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-4 shadow-cc sm:px-5">
                <h2 id="ho-files" className="m-0 text-[15px] font-bold text-cc-ink">
                  Saved by your browser{saved.zip ? <span className="text-[12px] font-medium text-cc-ink-muted">{` · in ${saved.zip.name} (${sizeWords(saved.zip.size)})`}</span> : null}
                </h2>
                <ol className="m-0 mt-2 list-none p-0">
                  {[
                    ...saved.files.map((f) => ({ key: f.name, name: f.name, format: f.format, size: sizeWords(f.size) })),
                    ...(saved.printed ? [{ key: 'pdf', name: handoverFileName(input.program, 'pdf'), format: 'pdf' as HandoverFormat, size: 'print' }] : []),
                  ].map((f) => (
                    <li key={f.key} data-handover-file={f.format} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 gap-y-1 border-t border-cc-line py-3 first:border-t-0 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto_auto]">
                      <span aria-hidden="true" className="inline-flex size-9 items-center justify-center rounded-cc-row border border-cc-line bg-cc-surface-muted font-cc-mono text-[11px] font-extrabold text-cc-ink-muted">
                        {FILE_BADGE[f.format]}
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 font-cc-mono text-[13px] font-semibold text-cc-ink [overflow-wrap:anywhere]">{f.name}</p>
                        <p className="m-0 mt-1 text-[12px] leading-snug text-cc-ink-muted">{FILE_WORDS[f.format]}</p>
                      </div>
                      <span className="font-cc-mono text-[12px] text-cc-ink-muted max-sm:col-start-2">{f.size}</span>
                      <span className="max-sm:col-start-2">
                        <Chip p={FILE_PROVENANCE[f.format]} />
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
              <section aria-labelledby="ho-what" data-handover-what="" className="min-w-0 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-4 shadow-cc sm:px-5">
                <h2 id="ho-what" className="m-0 text-[15px] font-bold text-cc-ink">
                  What happened — and what did not
                </h2>
                <ul className="m-0 mt-2 list-none p-0">
                  {[
                    'The files were made in your browser from the run and the source already loaded — the same reading the page shows.',
                    'No language model was called. No run was spent.',
                    'The project did not change: no export is recorded, no stage moves on, Decide stays open.',
                    'Program literals that look like personal data (e-mail, phone, IBAN) are masked in every file.',
                  ].map((t) => (
                    <li key={t} className="flex gap-2 border-t border-cc-line py-2 text-[13px] leading-snug first:border-t-0">
                      <Check size={16} aria-hidden={true} className="mt-0.5 shrink-0 text-cc-success" />
                      <span>{t}</span>
                    </li>
                  ))}
                  <li className="flex flex-wrap items-center gap-2 border-t border-cc-line py-2 text-[13px] leading-snug">
                    <Check size={16} aria-hidden={true} className="shrink-0 text-cc-success" />
                    <span className="min-w-0 flex-1">Want to come back? The analysis stays in your workspace.</span>
                    {owner ? (
                      <CcLinkButton href={redesignHref(projectId)} variant="secondary" data-handover-open-decide="">
                        Open Decide
                      </CcLinkButton>
                    ) : null}
                  </li>
                </ul>
              </section>
            </div>
          </>
        ) : null}
      </div>

      {/* What Print / PDF prints: the document alone (`[data-handover-print]` in app/globals.css). */}
      <div className="hidden print:block" data-handover-print="">
        <HandoverPages doc={doc} runId={input.run.id} print />
      </div>
      <CcToast open={toast !== null} onDismiss={() => setToast(null)} durationMs={8000}>
        {toast}
      </CcToast>
    </>
  );
}

/** "Made from" — the signed run, the source, the engine and the target the document restates (mockup screen 2). */
export function HandoverMadeFrom({ input }: { input: HandoverInput }) {
  return (
    <section data-handover-made-from="" aria-label="Made from" className="w-full min-w-0 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-3 shadow-cc md:max-w-[24rem]">
      <p className="m-0 cc-text-label text-cc-ink-muted">Made from</p>
      <dl className="m-0 mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px] leading-snug">
        <dt className="text-cc-ink-muted">Analysis run</dt>
        <dd className="m-0 font-medium [overflow-wrap:anywhere]">
          <span className="font-cc-mono text-[12px] text-cc-ink-muted">{input.run.id}</span>
          {input.run.signedAt ? ` · ${input.run.signedAt.slice(0, 10)}` : ''}
        </dd>
        <dt className="text-cc-ink-muted">Source</dt>
        <dd className="m-0 font-medium [overflow-wrap:anywhere]">{`${input.source.fileName}${input.source.lines !== null ? ` · ${plural(input.source.lines, 'line')}` : ''}`}</dd>
        <dt className="text-cc-ink-muted">Engine</dt>
        <dd className="m-0 font-medium">{input.run.engineVersion ?? 'not stamped'}</dd>
        <dt className="text-cc-ink-muted">Target</dt>
        <dd className="m-0 font-medium">{input.run.target ? TARGET_EDITION_NAMES[input.run.target] : 'Not determined'}</dd>
      </dl>
    </section>
  )
}

/* ------------------------------------------------------------------ the preview */

function pageTitles(doc: HandoverDocument): string[] {
  return ['Cover', 'Contents · how to read', ...doc.chapters.map((c) => (c.number.length === 1 ? `${c.number} ${c.title}` : c.title))];
}

/** The document as pages: the cover, the contents, one page per chapter — the blocks every file prints. */
export function HandoverPages({ doc, runId, print = false }: { doc: HandoverDocument; runId: string; print?: boolean }) {
  const blocks = useMemo(() => {
    const screened = handoverBlocks(doc);
    const cover = screened.slice(0, doc.cover.length);
    const contents = screened.slice(doc.cover.length, doc.cover.length + doc.contents.length);
    const starts = doc.chapters.map((_, i) => doc.cover.length + doc.contents.length + doc.chapters.slice(0, i).reduce((n, c) => n + c.blocks.length, 0));
    const chapters = doc.chapters.map((c, i) => ({ c, blocks: screened.slice(starts[i], starts[i] + c.blocks.length) }));
    return { cover, contents, chapters };
  }, [doc]);
  const titles = pageTitles(doc);
  const pages: Array<{ title: string; provenance: HandoverProvenance | null; blocks: DocBlock[] }> = [
    { title: titles[0], provenance: null, blocks: blocks.cover },
    { title: titles[1], provenance: null, blocks: blocks.contents },
    ...blocks.chapters.map((p, i) => ({ title: titles[i + 2], provenance: p.c.provenance, blocks: p.blocks })),
  ];
  return (
    <div data-handover-viewer="" className={print ? 'flex flex-col' : 'flex min-w-0 flex-col items-center gap-4 rounded-cc-card bg-cc-surface-muted p-2 sm:p-4'}>
      {pages.map((p, i) => (
        <article
          key={p.title}
          id={print ? undefined : `ho-page-${i + 1}`}
          aria-label={`Page ${i + 1}, ${p.title}`}
          data-handover-page-sheet={i + 1}
          className={
            print
              ? 'break-after-page'
              : 'w-full max-w-[50rem] min-w-0 scroll-mt-20 overflow-hidden rounded-cc-row border border-cc-line bg-cc-surface px-4 pt-4 pb-4 text-[13px] leading-relaxed text-cc-ink shadow-cc sm:px-12 sm:pt-8'
          }
        >
          <p className="m-0 flex justify-between gap-3 border-b border-cc-line pb-1 text-[11px] text-cc-ink-muted">
            <span className="min-w-0 truncate">{doc.name}</span>
            <span className="shrink-0 font-cc-mono">{runId}</span>
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {p.blocks.map((b, j) => (
              <Block key={j} b={b} provenance={j === 0 ? p.provenance : null} />
            ))}
          </div>
          <p className="m-0 mt-6 flex justify-between gap-3 border-t border-cc-line pt-1 text-[11px] text-cc-ink-muted">
            <span className="min-w-0">{doc.footer}</span>
            <span className="shrink-0">Page {i + 1}</span>
          </p>
        </article>
      ))}
    </div>
  );
}

function Block({ b, provenance }: { b: DocBlock; provenance: HandoverProvenance | null }) {
  switch (b.k) {
    case 'h':
      return b.level <= 2 ? (
        <h3 className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[15px] font-extrabold text-cc-ink">
          <span>{b.text}</span>
          {provenance ? <Chip p={provenance} /> : null}
        </h3>
      ) : (
        <h4 className="m-0 mt-3 text-[14px] font-bold text-cc-ink">{b.text}</h4>
      );
    case 'p':
      return (
        <p className={`m-0 ${b.strong ? 'font-bold' : ''} ${b.em ? 'text-[12px] text-cc-ink-muted' : ''}`} data-origin={b.ai ? 'ai' : undefined}>
          {b.ai ? <span className="mr-1 inline-flex align-middle"><Chip p="ai" /></span> : null}
          {b.text}
        </p>
      );
    case 'note':
      return <p className="m-0 border-l-2 border-cc-information-border bg-cc-information-bg px-3 py-2 text-[12px]">{b.text}</p>;
    case 'table':
      return (
        <div className="min-w-0 overflow-x-auto">
          <table className="doc-table w-full border-collapse text-[12px]">
            {b.head.some((h) => h.trim()) ? (
              <thead>
                <tr>
                  {b.head.map((h, i) => (
                    <th key={i} scope="col" className="border border-cc-line bg-cc-surface-muted px-2 py-1 text-left font-bold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {b.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) => (
                    <td key={ci} data-label={b.head[ci] || undefined} className={`border border-cc-line px-2 py-1 align-top ${b.muted?.includes(ci) ? 'font-cc-mono text-[11px] text-cc-ink-muted' : ''}`}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'ul':
    case 'ol': {
      const List = b.k === 'ul' ? 'ul' : 'ol';
      return (
        <List className={`m-0 pl-5 ${b.k === 'ul' ? 'list-disc' : 'list-decimal'}`}>
          {b.items.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </List>
      );
    }
    case 'code':
      return (
        <pre className="m-0 overflow-x-auto rounded-cc-row border border-cc-line bg-cc-surface-muted p-2 font-cc-mono text-[11px]">
          {b.items.map((a) => `${a.label}\n${a.quote}`).join('\n\n')}
        </pre>
      );
    case 'titlepage':
      return (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[13px] font-extrabold">
            Clean-Core<span className="text-cc-brand">.io</span> <span className="font-cc-mono font-medium text-cc-ink-muted">· analysis handover</span>
          </p>
          <h3 className="m-0 mt-8 text-[22px] leading-tight font-extrabold text-cc-ink [overflow-wrap:anywhere]">
            {b.title.split(' — ')[0]}
            {b.title.includes(' — ') ? <span className="block text-[15px] font-semibold text-cc-ink-muted">{b.title.split(' — ').slice(1).join(' — ')}</span> : null}
          </h3>
          <p className="m-0 text-[14px] text-cc-ink-muted">{b.subtitle}</p>
          <dl className="m-0 mt-4 grid grid-cols-1 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-[11rem_minmax(0,1fr)]">
            {b.rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-cc-ink-muted max-sm:mt-2">{k}</dt>
                <dd className="m-0 [overflow-wrap:anywhere]">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          <p data-handover-cover-statement="" className="m-0 mt-4 rounded-cc-row border border-cc-line px-4 py-3 text-[12px] leading-relaxed">
            <span className="block font-bold">{b.note.slice(0, b.note.indexOf('. ') + 1)}</span>
            {b.note.slice(b.note.indexOf('. ') + 2)}
          </p>
        </div>
      );
    case 'toc':
      return (
        <div>
          <h3 className="m-0 text-[15px] font-extrabold text-cc-ink">Contents</h3>
          <ol className="m-0 mt-2 list-none p-0">
            {b.items.map((i) => (
              <li key={i.text} className="border-b border-dotted border-cc-line py-1 text-[13px]">
                {i.text}
              </li>
            ))}
          </ol>
        </div>
      );
    case 'figure':
      return (
        <figure className="m-0 flex flex-col gap-2">
          {b.parts.map((p, i) => (
            <div key={i} className="overflow-x-auto rounded-cc-row border border-cc-line bg-cc-surface p-2">
              {/* Our own SVG (`lib/process-figure.ts`), drawn as a picture: no markup of it enters the page. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.svg)}`} alt={p.caption} className="h-auto max-w-full" />
              <figcaption className="mt-1 text-[11px] text-cc-ink-muted">{p.caption}</figcaption>
            </div>
          ))}
        </figure>
      );
    case 'pagebreak':
      return null;
    default:
      return null;
  }
}
