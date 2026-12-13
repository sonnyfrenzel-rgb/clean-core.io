'use client';

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { reportBlocks, screenedCover, handoverDocument, type HandoverDocument, type HandoverInput, type HandoverOptions, type HandoverProvenance, type ReportBlock } from '@/lib/analysis-handover';
import { A4, BLOCK_GAP, inPair, PAGE_CONTENT_WIDTH, PAIR_COLUMN_WIDTH, PAIR_GAP, pageNumbers, pairAt, paginateReport, samePageNumbers, type BlockHeight, type ReportPage } from '@/lib/analysis-report-pages';
import { ChapterHeading, CoverVerdict, ReportBlockView } from './ReportBlocks';

/**
 * The report's A4 pages (report v2): the document of the reader's choice, cut into sheets with page numbers, contents
 * and cross-references (`lib/analysis-report-pages.ts`). The blocks are first laid out once at A4 width in a hidden
 * galley and measured; the paginator cuts from those heights, and a cross-reference reads the page it lands on. The
 * preview, its thumbnails and the print draw the same sheets, so what the reader sees is what the PDF carries.
 */

/** A block's key for its measured height: its content, so the same block measured once is known in every edition. */
const keyOf = (b: ReportBlock) => JSON.stringify(b);

export interface ReportLayout {
  doc: HandoverDocument;
  pages: ReportPage[];
  pageOf: Readonly<Record<string, number>>;
  /** The hidden galley the heights are measured in — render it once, anywhere on the page. */
  galley: React.ReactNode;
  /** The height lookup, for counting the pages of another edition with what was measured. */
  heightOf: (b: ReportBlock) => BlockHeight | undefined;
}

export function useReportLayout(input: HandoverInput, options: HandoverOptions): ReportLayout {
  const [pageOf, setPageOf] = useState<Readonly<Record<string, number>> | null>(null);
  const [heights, setHeights] = useState<ReadonlyMap<string, BlockHeight>>(() => new Map());
  const doc = useMemo(() => handoverDocument(input, options, { pageOf }), [input, options, pageOf]);
  const blocks = useMemo(() => doc.chapters.flatMap((c) => reportBlocks(c)), [doc]);
  const galleyRef = useRef<HTMLDivElement>(null);

  // Measure every block of this edition at A4 width, once it is laid out.
  useLayoutEffect(() => {
    const root = galleyRef.current;
    if (!root) return;
    const next = new Map(heights);
    let changed = false;
    root.querySelectorAll<HTMLElement>('[data-measure]').forEach((el) => {
      const b = blocks[Number(el.dataset.measure)];
      if (!b) return;
      const rows = [...el.querySelectorAll<HTMLElement>('[data-mrow]')].map((r) => r.getBoundingClientRect().height);
      const total = el.getBoundingClientRect().height;
      const h: BlockHeight = rows.length ? { head: Math.max(0, total - rows.reduce((n, r) => n + r, 0)), rows } : total;
      const key = keyOf(b);
      const old = next.get(key);
      if (JSON.stringify(old) !== JSON.stringify(h)) {
        next.set(key, h);
        changed = true;
      }
    });
    // A measurement of the DOM just laid out — the one thing a layout effect is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (changed) setHeights(next);
    // `heights` is read, not depended on: a new measurement only follows new blocks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks]);

  const heightOf = useMemo(() => (b: ReportBlock) => heights.get(keyOf(b)), [heights]);
  const pages = useMemo(() => paginateReport(doc, { heightOf }), [doc, heightOf]);
  const numbers = useMemo(() => pageNumbers(pages), [pages]);

  // A cross-reference names the page its chapter lands on; settle the numbers (they rarely move twice).
  const settle = useRef(0);
  useLayoutEffect(() => {
    settle.current = 0;
  }, [input, options]);
  useLayoutEffect(() => {
    if (samePageNumbers(numbers, pageOf) || settle.current >= 3) return;
    settle.current += 1;
    setPageOf(numbers);
  }, [numbers, pageOf]);

  const galley = (
    <div
      ref={galleyRef}
      aria-hidden="true"
      data-handover-galley=""
      className="report-sheet pointer-events-none invisible fixed top-0 left-[-20000px] text-cc-ink print:hidden"
      style={{ width: PAGE_CONTENT_WIDTH }}
    >
      {blocks.map((b, i) => (
        // A block drawn in a column of a pair is measured at the column's width. `flow-root` keeps a block's own
        // top margin (a sub-heading's) inside the measurement, as the sheet's flex column keeps it on the page.
        <div key={i} data-measure={i} className="flow-root" style={inPair(blocks, i) ? { width: PAIR_COLUMN_WIDTH } : undefined}>
          <ReportBlockView b={b} />
        </div>
      ))}
    </div>
  );

  return { doc, pages, pageOf: numbers, galley, heightOf };
}

/** One A4 sheet: the running head, the page's blocks, the footer with "Page n of N". */
export function ReportSheet({ doc, page, n, total, pageOf, print = false }: { doc: HandoverDocument; page: ReportPage; n: number; total: number; pageOf: Readonly<Record<string, number>>; print?: boolean }) {
  const cover = page.chapter === 'cover';
  return (
    <article
      aria-label={`Page ${n} of ${total}, ${page.title}`}
      data-handover-page-sheet={n}
      data-handover-sheet-chapter={page.chapter}
      className={`report-sheet relative flex shrink-0 flex-col bg-cc-surface text-cc-ink ${print ? 'break-after-page' : 'shadow-cc'} ${cover ? 'border-t-[8px] border-cc-brand-strong' : ''}`}
      style={{ width: A4.width, minHeight: A4.height, padding: `${A4.padTop}px ${A4.padX}px ${A4.padBottom}px` }}
    >
      {cover ? <CoverSheet doc={doc} pageOf={pageOf} /> : <ChapterSheet doc={doc} page={page} />}
      <p className="m-0 mt-auto flex items-end justify-between gap-3 border-t border-cc-line pt-2 text-[11px] text-cc-ink-muted" style={{ minHeight: A4.foot }}>
        <span className="min-w-0">{doc.footer}</span>
        <span className="shrink-0">
          Page {n} of {total}
        </span>
      </p>
    </article>
  );
}

function ChapterSheet({ doc, page }: { doc: HandoverDocument; page: ReportPage }) {
  const mark = (page.blocks.find((b) => b.k === 'mark') as { k: 'mark'; mark: HandoverProvenance } | undefined)?.mark ?? null;
  const [left, ...rest] = doc.runningHead.split(' · ');
  return (
    <>
      <p className="m-0 flex items-start justify-between gap-3 border-b border-cc-line pb-2 text-[11px] text-cc-ink-muted" style={{ minHeight: A4.head - 10, marginBottom: 10 }}>
        <span className="min-w-0 truncate">
          <b className="text-cc-ink">{left}</b>
          {rest.length ? ` · ${rest.join(' · ')}` : ''}
        </span>
        <span className="shrink-0 font-cc-mono">{doc.runId}</span>
      </p>
      <div className="flex min-h-0 flex-col" style={{ gap: BLOCK_GAP }}>
        {page.blocks.map((b, i) => {
          // The second to fourth blocks of a pair are drawn with its first.
          if (i > 0 && inPair(page.blocks, i) && !pairAt(page.blocks, i)) return null;
          if (pairAt(page.blocks, i)) {
            return (
              <div key={i} className="grid grid-cols-2 items-start" style={{ columnGap: PAIR_GAP }} data-report-pair="">
                {[0, 2].map((d) => (
                  <div key={d} className="flex min-w-0 flex-col" style={{ gap: BLOCK_GAP }}>
                    <ReportBlockView b={page.blocks[i + d]} />
                    <ReportBlockView b={page.blocks[i + d + 1]} />
                  </div>
                ))}
              </div>
            );
          }
          return b.k === 'h' && b.level <= 2 ? <ChapterHeading key={i} text={b.text} mark={mark} /> : <ReportBlockView key={i} b={b} />;
        })}
      </div>
    </>
  );
}

function CoverSheet({ doc, pageOf }: { doc: HandoverDocument; pageOf: Readonly<Record<string, number>> }) {
  const c = useMemo(() => screenedCover(doc.coverReport), [doc]);
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-handover-cover="">
      <p className="m-0 flex items-center justify-between gap-3 text-[11px] text-cc-ink-muted">
        <span className="inline-flex items-center gap-2 text-[13px] font-extrabold text-cc-ink">
          <ShieldCheck size={16} aria-hidden={true} className="text-cc-brand-strong" />
          Clean-Core<span className="-ml-2 text-cc-brand-strong">.io</span>
        </span>
        <span>
          Restates signed run <b className="font-cc-mono text-cc-ink">{doc.runId}</b>
        </span>
      </p>
      <p className="m-0 mt-16 text-[11px] font-bold tracking-[0.16em] text-cc-brand-strong uppercase">{c.kicker}</p>
      <h1 className="m-0 mt-2 rs-cover-title leading-tight font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere]">{c.title}</h1>
      <p className="m-0 mt-2 font-cc-mono text-[11px] text-cc-ink-muted">{c.identity}</p>
      <p className="m-0 mt-4 max-w-[34rem] text-[13px] leading-relaxed">{c.lead}</p>
      <div className="mt-6">
        <CoverVerdict score={c.score} band={c.band} answer={c.answer} marks={c.marks} />
      </div>
      {c.facts.length ? (
        <div className="mt-5 grid grid-cols-3 gap-4">
          {c.facts.map((f) => (
            <div key={f.value} className="border-t-2 border-cc-ink pt-2">
              <p className="m-0 rs-stat font-extrabold">{f.value}</p>
              <p className="m-0 text-[11px] leading-snug text-cc-ink-muted">{f.label}</p>
            </div>
          ))}
        </div>
      ) : null}
      <div className="mt-auto grid grid-cols-2 gap-6 pt-6 pb-4">
        <div>
          <p className="m-0 rs-fine font-bold tracking-[0.1em] text-cc-ink-muted uppercase">In this report</p>
          <ol className="m-0 mt-2 list-none p-0" data-handover-contents="">
            {doc.toc.map((t) => (
              <li key={t.key} className="grid grid-cols-[1.4rem_minmax(0,1fr)_1.6rem] gap-1 border-b border-cc-line py-1 rs-note">
                <span className="text-cc-ink-muted">{t.number}</span>
                <span className="min-w-0">{t.title}</span>
                <span className="text-right text-cc-ink-muted">{pageOf[t.key] ?? ''}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-col gap-3">
          <dl className="m-0 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 rs-fine">
            {c.rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-cc-ink-muted">{k}</dt>
                <dd className="m-0 font-cc-mono [overflow-wrap:anywhere]">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          <p className="m-0 rs-fine leading-snug" data-handover-cover-statement="">
            {c.line}
          </p>
        </div>
      </div>
    </div>
  );
}
