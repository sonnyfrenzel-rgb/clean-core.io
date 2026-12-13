'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Info, Maximize2, Minimize2, Shield } from 'lucide-react';
import CcButton from '@/components/cc/Button';
import CcCheckbox from '@/components/cc/Checkbox';
import CcDisclosure from '@/components/cc/Disclosure';
import CcMessageStrip from '@/components/cc/MessageStrip';
import CcToast from '@/components/cc/Toast';
import { getAuth } from '@/lib/firebase';
import { TARGET_EDITION_NAMES } from '@/lib/sap-naming';
import {
  HANDOVER_CHAPTER_SPECS,
  HANDOVER_PRESETS,
  PRESET_CHAPTERS,
  PRESET_NAME,
  aiIncluded,
  chapterDescription,
  handoverBlocks,
  handoverDocument,
  handoverTables,
  presetDescription,
  presetOfChapters,
  presetOfView,
  type HandoverChapterKey,
  type HandoverInput,
  type HandoverOptions,
  type HandoverPreset,
} from '@/lib/analysis-handover';
import {
  handoverCsv,
  handoverDocx,
  handoverDocxFrame,
  handoverFileName,
  handoverHtml,
  handoverMarkdown,
  handoverWorkbook,
  handoverZip,
  handoverZipped,
  savedFormats,
  type HandoverExcel,
  type HandoverFile,
  type HandoverFormat,
} from '@/lib/analysis-handover-files';
import { A4, paginateReport } from '@/lib/analysis-report-pages';
import { REPORT_DEFAULT_FORMATS, downloadLabel } from '@/lib/analysis-report-formats';
import { ReportSheet, useReportLayout } from '@/components/analyze/handover/ReportPages';
import type { Project } from '@/lib/types';

/**
 * The analysis report's page (report v2, mockup `docs/roadmap/analysis-handover-v2-mockup.html`, owner 13.12.2026;
 * successor of the 3.5.5 handover). One choice — who will read it — and the real A4 pages beside it, changing as the
 * reader chooses; one download beside the preview; a toast says what happened. No separate preview step and no files
 * step (ADR-107 (5): one page, no overlay).
 *
 * The preset follows the view the reader came from (`?view=`: Management → Steering brief, Business → Process handover,
 * IT → Technical evidence); it is page state only — never stored, never written into a file. Every file is made in the
 * browser from what `useAnalysisHandover` read; only the optional signed audit pack is asked of the server, as in
 * Delivery; nothing else is sent, nothing is stored, the project does not change. The one primary action is the
 * download.
 */

const EXTRAS: ReadonlyArray<{ key: HandoverFormat; label: string; hint: string; title: string }> = [
  { key: 'bpmn', label: 'BPMN 2.0', hint: 'Signavio', title: 'The process for SAP Signavio and other modellers; every element with its line range. Reconstructed, not confirmed. The import into SAP Signavio has not been verified yet.' },
  { key: 'xlsx', label: 'Workbook', hint: '.xlsx', title: 'Three sheets: SAP objects (use, level, successor, lines), business rules, findings. For a backlog or the import of an issue tracker.' },
  { key: 'csv', label: 'CSV', hint: '× 3', title: 'The same three tables as plain CSV, formula-safe.' },
  { key: 'md', label: 'Markdown', hint: '', title: 'The same report as text, for a wiki or a repository.' },
  { key: 'html', label: 'Confluence', hint: '', title: 'A page to paste or upload; tables stay tables.' },
  { key: 'auditpack', label: 'Signed audit pack', hint: '', title: 'Made and signed by our server from the run, as in Delivery. Anyone can check it at /verify-pack or offline. The levels A–D are not in it, by design.' },
];

const VIEW_NAME: Readonly<Record<string, string>> = { management: 'Management', business: 'Business', it: 'IT' };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function AnalysisHandover({
  projectId,
  project,
  input,
  owner,
  bpmnXml,
  pending,
  view,
}: {
  projectId: string;
  project: Project;
  input: HandoverInput;
  owner: boolean;
  bpmnXml: string | null;
  pending: string[];
  /** The view the reader came from (`?view=`), only to preselect the preset — never stored, never in a file. */
  view?: string | null;
}) {
  const initial = presetOfView(view);
  const [chapters, setChapters] = useState<Set<HandoverChapterKey>>(() => new Set(PRESET_CHAPTERS[initial]));
  const [excerpts, setExcerpts] = useState(false);
  const [ai, setAi] = useState(false);
  const [formats, setFormats] = useState<Set<HandoverFormat>>(() => new Set(REPORT_DEFAULT_FORMATS));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [fullSize, setFullSize] = useState(false);
  const [current, setCurrent] = useState(0);

  const options: HandoverOptions = useMemo(() => ({ chapters, excerpts, ai }), [chapters, excerpts, ai]);
  const preset = presetOfChapters(chapters);
  const layout = useReportLayout(input, options);
  const { doc, pages, pageOf } = layout;
  const total = pages.length;

  /** Each preset's page count, from the same measured heights (an estimate for a block not laid out yet). */
  const presetPages = useMemo(() => {
    const out = {} as Record<HandoverPreset, number>;
    for (const p of HANDOVER_PRESETS) {
      out[p] = paginateReport(handoverDocument(input, { chapters: new Set(PRESET_CHAPTERS[p]), excerpts, ai }), { heightOf: layout.heightOf }).length;
    }
    return out;
  }, [input, excerpts, ai, layout.heightOf]);

  const toggle = <T,>(set: Set<T>, value: T, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(value);
    else next.delete(value);
    return next;
  };

  /** Every chosen file, made here in the browser — the document without page numbers: Word lays out its own pages. */
  const makeFiles = async (): Promise<Array<HandoverFile & { format: HandoverFormat }>> => {
    const fileDoc = handoverDocument(input, options);
    const blocks = handoverBlocks(fileDoc);
    const statements = aiIncluded(input, options) && input.narrative ? [input.narrative.statement] : [];
    const out: Array<HandoverFile & { format: HandoverFormat }> = [];
    const program = input.program;
    for (const f of savedFormats(formats)) {
      if (f === 'docx') {
        const frame = handoverDocxFrame({ program: input.program, title: input.title, runId: input.run.id, createdOn: input.createdOn });
        out.push({ format: f, name: handoverFileName(program, 'docx'), blob: await handoverDocx(blocks, statements, frame) });
      } else if (f === 'md') {
        const name = handoverFileName(program, 'md');
        out.push({ format: f, name, blob: new Blob([handoverMarkdown(blocks, statements, name)], { type: 'text/markdown;charset=utf-8' }) });
      } else if (f === 'html') out.push({ format: f, name: handoverFileName(program, 'html'), blob: new Blob([handoverHtml(blocks, statements, fileDoc.name)], { type: 'text/html;charset=utf-8' }) });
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
      let zip = false;
      if (handoverZipped(formats)) {
        save(await handoverZip(files), handoverFileName(input.program, 'zip'));
        zip = true;
      } else {
        for (const f of files) save(f.blob, f.name);
      }
      const printed = formats.has('pdf');
      setToast(
        `Your browser was asked to save ${zip ? `one ZIP with ${plural(files.length, 'file')}` : plural(files.length, 'file')}${printed ? `${files.length ? ' and' : ''} to print the PDF` : ''} — ${PRESET_NAME[preset].toLowerCase()}, ${plural(total, 'page')}. ${formats.has('auditpack') ? 'They go to your device only. The signed audit pack was made by our server from the stored run, as in Delivery; nothing else was sent and nothing was stored.' : 'They go to your device only; no AI was called and nothing was stored.'}`,
      );
      if (printed) window.setTimeout(() => window.print(), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const label = downloadLabel(formats);
  const nothingChosen = formats.size === 0;
  const adjustable = HANDOVER_CHAPTER_SPECS;
  const chosenCount = adjustable.filter((c) => c.fixed || chapters.has(c.key)).length;

  /* the preview: scaled A4 sheets, a thumbnail row, the page in view */
  const paneRef = useRef<HTMLDivElement>(null);
  const [paneWidth, setPaneWidth] = useState(640);
  useEffect(() => {
    const el = paneRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setPaneWidth(el.clientWidth));
    ro.observe(el);
    setPaneWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const scale = fullSize ? 1 : Math.max(0.3, Math.min(1, (paneWidth - 32) / A4.width));
  const goTo = (i: number) => {
    const pane = paneRef.current;
    const slot = pane?.querySelector<HTMLElement>(`[data-handover-slot="${i}"]`);
    if (!pane || !slot) return;
    pane.scrollTo({ top: slot.offsetTop - 12, left: slot.offsetLeft - 12, behavior: 'smooth' });
  };
  const onScroll = () => {
    const pane = paneRef.current;
    if (!pane) return;
    const slots = [...pane.querySelectorAll<HTMLElement>('[data-handover-slot]')];
    let best = 0;
    let bd = Infinity;
    const horizontal = pane.scrollWidth > pane.clientWidth + 4 && pane.scrollHeight <= pane.clientHeight + 4;
    slots.forEach((s, i) => {
      const d = horizontal ? Math.abs(s.offsetLeft - pane.scrollLeft) : Math.abs(s.offsetTop - pane.scrollTop);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setCurrent(best);
  };
  const shownPage = Math.min(current, Math.max(0, total - 1));

  return (
    <>
      <div className="cc-no-print flex flex-col gap-4 pb-24 md:pb-0" data-handover-report="" data-handover-preset={preset}>
        {pending.length ? (
          <p data-handover-pending="" role="status" className="m-0 text-[13px] font-medium text-cc-ink-muted">
            Still reading {pending.join(', ')} — the pages show what is in so far.
          </p>
        ) : null}
        <div className="grid grid-cols-1 items-start gap-4 min-[1100px]:grid-cols-[minmax(0,25rem)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            {/* 1 · who will read it */}
            <section aria-labelledby="ho-readers" data-handover-chapters="" className="min-w-0 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-4 shadow-cc sm:px-5">
              <fieldset className="m-0 border-0 p-0">
                <legend className="m-0 flex items-center gap-2 p-0 text-[15px] font-bold text-cc-ink" id="ho-readers">
                  <span aria-hidden="true" className="inline-flex size-6 items-center justify-center rounded-full bg-cc-ink text-[12px] text-cc-on-dark">1</span>
                  Who will read it?
                </legend>
                <div className="mt-3 grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
                  {HANDOVER_PRESETS.map((p) => {
                    const on = preset === p;
                    return (
                      <label
                        key={p}
                        data-handover-preset-option={p}
                        className={`flex cursor-pointer gap-2 rounded-cc-row border px-3 py-2 ${on ? 'border-cc-brand-strong bg-cc-brand-surface outline-1 outline-cc-brand-strong outline-solid' : 'border-cc-line bg-cc-surface hover:border-cc-field-border'}`}
                      >
                        <input
                          type="radio"
                          name="ho-preset"
                          value={p}
                          checked={on}
                          onChange={() => setChapters(new Set(PRESET_CHAPTERS[p]))}
                          className="mt-1 size-4 shrink-0 accent-cc-brand-strong"
                          data-handover-preset={p}
                        />
                        <span className="min-w-0">
                          <span className="block text-[14px] font-bold text-cc-ink">{PRESET_NAME[p]}</span>
                          <span className="block text-[13px] leading-snug text-cc-ink-muted">{presetDescription(p, input)}</span>
                          <span className="mt-1 block font-cc-mono text-[12px] font-semibold text-cc-brand-strong" data-handover-preset-pages="">
                            {plural(presetPages[p], 'page')}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <p className="m-0 mt-3 flex gap-2 text-[12px] leading-snug text-cc-ink-muted" data-handover-view-note="">
                <Info size={14} aria-hidden={true} className="mt-0.5 shrink-0" />
                <span>
                  {view && VIEW_NAME[view.toLowerCase()] ? `Preselected from your view (${VIEW_NAME[view.toLowerCase()]}).` : `Preselected: ${PRESET_NAME[initial]}.`} Held on this page only — not stored, and never written into the file.
                </span>
              </p>
              <div className="mt-3 border-t border-cc-line pt-2">
                <CcDisclosure title="Adjust chapters" summary={`${chosenCount} of ${adjustable.length}${preset === 'custom' ? ' · your selection' : ''}`}>
                  <ol className="m-0 list-none p-0" data-handover-chapter-list="">
                    {adjustable.map((c) => (
                      <li key={c.key} data-handover-chapter={c.key} className="border-t border-cc-line py-2 first:border-t-0">
                        {c.fixed ? (
                          <p className="m-0 flex items-start gap-2 text-[13px]">
                            <Check size={16} aria-hidden={true} className="mt-0.5 shrink-0 text-cc-ink-muted" />
                            <span className="min-w-0 flex-1">
                              <span className="font-semibold">{/^\d$/.test(c.number) ? `${c.number} · ${c.label}` : c.label}</span>
                              <span className="block text-[12px] text-cc-ink-muted">{chapterDescription(c.key, input)}</span>
                            </span>
                            <span className="text-[12px] text-cc-ink-muted">always</span>
                          </p>
                        ) : (
                          <CcCheckbox
                            label={<span className="text-[13px] font-semibold">{/^\d$/.test(c.number) ? `${c.number} · ${c.label}` : c.label}</span>}
                            help={chapterDescription(c.key, input)}
                            checked={chapters.has(c.key)}
                            onChange={(on) => setChapters((s) => toggle(s, c.key, on))}
                            data-handover-chapter-toggle={c.key}
                          />
                        )}
                      </li>
                    ))}
                    <li data-handover-option="excerpts" className="border-t border-cc-line py-2">
                      <CcCheckbox
                        label={<span className="text-[13px] font-semibold">Code excerpts in the evidence appendix</span>}
                        help="Literals masked (e-mail, phone, IBAN). Off: line numbers only — safer when the file travels."
                        checked={excerpts}
                        disabled={!chapters.has('appendix')}
                        onChange={setExcerpts}
                        data-handover-excerpts=""
                      />
                    </li>
                    {input.narrative ? (
                      <li data-handover-option="ai" className="border-t border-cc-line py-2">
                        <CcCheckbox
                          label={<span className="text-[13px] font-semibold">8 · AI-written parts</span>}
                          help={`The narrative stored with this run, marked with provider and model: ${input.narrative.statement}. Nothing is generated for the report.`}
                          checked={ai}
                          onChange={setAi}
                          data-handover-ai=""
                        />
                      </li>
                    ) : null}
                  </ol>
                </CcDisclosure>
              </div>
            </section>

            {/* 2 · formats */}
            <section aria-labelledby="ho-formats" data-handover-formats="" className="min-w-0 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-4 shadow-cc sm:px-5">
              <h2 id="ho-formats" className="m-0 flex items-center gap-2 text-[15px] font-bold text-cc-ink">
                <span aria-hidden="true" className="inline-flex size-6 items-center justify-center rounded-full bg-cc-ink text-[12px] text-cc-on-dark">2</span>
                Formats
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(
                  [
                    { key: 'docx', label: 'Word', hint: '.docx', help: "Your template's styles apply." },
                    { key: 'pdf', label: 'PDF', hint: 'print', help: 'These pages, fixed.' },
                  ] as const
                ).map((f) => (
                  <label
                    key={f.key}
                    data-handover-format={f.key}
                    className={`flex cursor-pointer items-start gap-2 rounded-cc-row border px-3 py-2 ${formats.has(f.key) ? 'border-cc-brand-strong bg-cc-brand-surface' : 'border-cc-line'}`}
                  >
                    <input
                      type="checkbox"
                      checked={formats.has(f.key)}
                      onChange={(e) => setFormats((s) => toggle(s, f.key, e.target.checked))}
                      className="mt-1 size-4 shrink-0 accent-cc-brand-strong"
                      data-handover-format-toggle={f.key}
                    />
                    <span className="min-w-0">
                      <span className="block text-[14px] font-bold">
                        {f.label} <span className="font-cc-mono text-[12px] font-medium text-cc-ink-muted">{f.hint}</span>
                      </span>
                      <span className="block text-[12px] leading-snug text-cc-ink-muted">{f.help}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="m-0 mt-4 mb-2 cc-text-label text-cc-ink-muted">Also for your tools</p>
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {EXTRAS.map((f) => {
                  const readerPack = f.key === 'auditpack' && !owner;
                  const on = formats.has(f.key);
                  return (
                    <li key={f.key} data-handover-format={f.key}>
                      <label
                        title={readerPack ? 'Only the owner can have the server sign the audit pack; it is offered to them here and in Delivery.' : f.title}
                        className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-[13px] font-semibold ${readerPack ? 'cursor-not-allowed border-cc-line text-cc-ink-muted' : on ? 'cursor-pointer border-cc-brand-strong bg-cc-brand-surface text-cc-ink' : 'cursor-pointer border-cc-line text-cc-ink hover:border-cc-field-border'}`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={readerPack}
                          onChange={(e) => setFormats((s) => toggle(s, f.key, e.target.checked))}
                          className="size-3.5 accent-cc-brand-strong"
                          data-handover-format-toggle={f.key}
                        />
                        {f.key === 'auditpack' ? <Shield size={14} aria-hidden={true} /> : null}
                        {f.label}
                        {f.hint ? <span className="font-cc-mono text-[11px] font-medium text-cc-ink-muted">{f.hint}</span> : null}
                      </label>
                      {readerPack ? <span className="sr-only">Only the owner can have the server sign the audit pack; it is offered to them here and in Delivery.</span> : null}
                    </li>
                  );
                })}
              </ul>
              <p data-handover-summary="" className="m-0 mt-4 flex gap-2 border-t border-cc-line pt-3 text-[12px] leading-snug text-cc-ink-muted">
                <Check size={14} aria-hidden={true} className="mt-0.5 shrink-0 text-cc-success" />
                <span>
                  {formats.has('auditpack')
                    ? 'The signed audit pack is made by our server from the stored run, as in Delivery — the request carries the project and your sign-in, no source code. Everything else is made in your browser; nothing is stored, the project does not change.'
                    : 'Made in your browser. Nothing is sent or stored; the project does not change.'}
                </span>
              </p>
            </section>
          </div>

          {/* the live preview */}
          <section aria-label="Live preview" data-handover-preview-panel="" className="min-w-0 overflow-hidden rounded-cc-card border border-cc-line bg-cc-surface shadow-cc">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-cc-line px-4 py-3">
              <p className="m-0 text-[14px] font-bold text-cc-ink">Live preview</p>
              <p className="m-0 text-[13px] text-cc-ink-muted" data-handover-preview-meta="">
                {PRESET_NAME[preset]} · {plural(total, 'page')} · A4
              </p>
              <span className="flex-1" />
              <span className="hidden rounded-full border border-cc-success px-2 font-cc-mono text-[12px] font-semibold text-cc-success sm:inline-flex">Restates {input.run.id}</span>
              <CcButton
                variant="ghost"
                icon={fullSize ? <Minimize2 size={16} aria-hidden={true} /> : <Maximize2 size={16} aria-hidden={true} />}
                onClick={() => setFullSize((v) => !v)}
                aria-pressed={fullSize}
                data-handover-full-size=""
              >
                {fullSize ? 'Fit' : 'Full size'}
              </CcButton>
              <div className="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:flex max-md:items-center max-md:gap-3 max-md:border-t max-md:border-cc-line max-md:bg-cc-surface max-md:py-3 max-md:pr-20 max-md:pl-4 sm:max-md:pr-24" data-handover-download-bar="">
                <span className="hidden min-w-0 flex-1 text-[12px] text-cc-ink-muted min-[480px]:max-md:block">{formats.has('auditpack') ? 'Audit pack signed by our server · rest in your browser' : 'Made in your browser · nothing sent · nothing stored'}</span>
                <CcButton variant="primary" density="cozy" icon={<Download size={16} aria-hidden={true} />} busy={busy} disabled={nothingChosen} onClick={() => void download()} data-handover-download="">
                  {label}
                </CcButton>
              </div>
            </div>
            {error ? (
              <div className="px-4 pt-3">
                <CcMessageStrip state="error" headline="The files could not be made.">
                  {error}
                </CcMessageStrip>
              </div>
            ) : null}
            <nav aria-label="Pages" data-handover-pages-nav="" className="flex gap-2 overflow-x-auto border-b border-cc-line bg-cc-surface-muted px-3 py-2">
              {pages.map((p, i) => (
                <button
                  key={`${p.chapter}-${i}`}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={i === shownPage ? 'page' : undefined}
                  aria-label={`Page ${i + 1}, ${p.title}`}
                  className={`flex w-[5.25rem] shrink-0 flex-col gap-1 rounded-cc-row p-1 text-left ${i === shownPage ? 'outline-2 outline-cc-brand-strong outline-solid' : ''}`}
                  data-handover-thumb={i + 1}
                >
                  <span aria-hidden="true" className="relative block h-[113px] w-[80px] overflow-hidden border border-cc-line bg-cc-surface">
                    <span className="absolute top-0 left-0 block origin-top-left" style={{ transform: `scale(${80 / A4.width})` }} inert>
                      <ReportSheet doc={doc} page={p} n={i + 1} total={total} pageOf={pageOf} />
                    </span>
                  </span>
                  <span className="truncate text-[11px] text-cc-ink-muted">
                    <b className="text-cc-ink">{i + 1}</b> · {p.title}
                  </span>
                </button>
              ))}
            </nav>
            <div
              ref={paneRef}
              onScroll={onScroll}
              data-handover-viewer=""
              className="flex max-h-[calc(100vh-14rem)] min-h-[28rem] gap-4 overflow-auto bg-cc-page p-3 max-md:snap-x max-md:snap-mandatory md:flex-col md:items-center"
            >
              {pages.map((p, i) => (
                <div
                  key={`${p.chapter}-${i}`}
                  data-handover-slot={i}
                  className="relative shrink-0 snap-start"
                  style={{ width: A4.width * scale, height: A4.height * scale }}
                >
                  <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
                    <ReportSheet doc={doc} page={p} n={i + 1} total={total} pageOf={pageOf} />
                  </div>
                </div>
              ))}
            </div>
            <p className="m-0 flex items-center justify-between gap-3 border-t border-cc-line px-4 py-2 text-[12px] text-cc-ink-muted">
              <span>What you see is what Word and PDF carry — the same chapters, the same order.</span>
              <span className="shrink-0" data-handover-page-of="">
                Page {shownPage + 1} of {total}
              </span>
            </p>
          </section>
        </div>
      </div>

      {layout.galley}
      {/* What Print / PDF prints: the pages alone (`[data-handover-print]` in app/globals.css). */}
      <div className="hidden print:block" data-handover-print="">
        {pages.map((p, i) => (
          <ReportSheet key={`${p.chapter}-${i}`} doc={doc} page={p} n={i + 1} total={total} pageOf={pageOf} print />
        ))}
      </div>
      <CcToast open={toast !== null} onDismiss={() => setToast(null)} durationMs={8000}>
        {toast}
      </CcToast>
    </>
  );
}

/** "Made from" — the signed run, the engine and the target the report restates, beside the page's title (mockup v2). */
export function HandoverMadeFrom({ input }: { input: HandoverInput }) {
  return (
    <dl data-handover-made-from="" aria-label="Made from" className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-cc-ink-muted">
      <div className="flex gap-1">
        <dt>Signed run</dt>
        <dd className="m-0 font-semibold text-cc-ink [overflow-wrap:anywhere]">
          <span className="font-cc-mono text-[12px]">{input.run.id}</span>
          {input.run.signedAt ? ` · ${input.run.signedAt.slice(0, 10)}` : ''}
        </dd>
      </div>
      <div className="flex gap-1">
        <dt>Engine</dt>
        <dd className="m-0 font-semibold text-cc-ink">{input.run.engineVersion ?? 'not stamped'}</dd>
      </div>
      <div className="flex gap-1">
        <dt>Target</dt>
        <dd className="m-0 font-semibold text-cc-ink">{input.run.target ? TARGET_EDITION_NAMES[input.run.target] : 'Not determined'}</dd>
      </div>
    </dl>
  );
}
