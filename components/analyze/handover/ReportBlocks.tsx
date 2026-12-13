'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';
import FamilyChip from '@/components/family/FamilyChip';
import { CcCleanCoreLevel, CcSeverity } from '@/components/cc/Identifier';
import { STATE_CLASSES } from '@/components/cc/state';
import { PROVENANCE_CHIP, type HandoverProvenance, type ReportBlock, type ReportStepRow } from '@/lib/analysis-handover';
import { columnWidths } from '@/lib/analysis-report-pages';
import { isSeverityValue, severity } from '@/lib/severity';
import { NOT_DETERMINED_CHART, scoreBandChartColor } from '@/lib/chart-colors';
import { scoreBand } from '@/lib/clean-core-score';
import type { CleanCoreLevelValue } from '@/lib/clean-core-level';

/**
 * The blocks of the analysis report as one A4 page draws them (report v2; mockup
 * `docs/roadmap/analysis-handover-v2-mockup.html`, "The document, page by page"). Sizes are pixels of an A4 sheet at
 * 96 dpi: the preview scales the whole sheet, the print prints it at 100 %. A block that can be split between pages
 * marks each row `data-mrow`, so the page can measure it (`lib/analysis-report-pages.ts`).
 *
 * Every text arrives screened (`reportBlocks`); the figure's SVG is our own (`lib/process-figure.ts`), drawn as a
 * picture so no markup of it enters the page.
 */

export function MarkChip({ mark }: { mark: HandoverProvenance }) {
  const c = PROVENANCE_CHIP[mark];
  return <FamilyChip kind={c.kind} note={c.note} keep />;
}

/** The mark of a severity: the state's colour, the word always beside it where there is room. */
export function SeverityDot({ value, hollow = false }: { value: string; hollow?: boolean }) {
  const state = isSeverityValue(value) ? STATE_CLASSES[severity(value).state] : STATE_CLASSES.neutral;
  return <span aria-hidden="true" className={`inline-block size-[9px] shrink-0 rounded-full ${hollow ? `border border-dashed border-cc-field-border bg-transparent` : state.mark}`} />;
}

function Severity({ value }: { value: string }) {
  return isSeverityValue(value) ? <CcSeverity value={value} /> : <span className="text-[12px] font-semibold">{value}</span>;
}

/** A chapter's heading: the number set apart, the title, the mark at the right. */
export function ChapterHeading({ text, mark }: { text: string; mark: HandoverProvenance | null }) {
  const m = text.match(/^(\d) · (.*)$/);
  const number = m ? m[1] : text === 'About this document' ? 'i' : /^Appendix A/.test(text) ? 'A' : null;
  const title = m ? m[2] : text;
  return (
    <div className="flex items-start justify-between gap-4 border-b-[3px] border-cc-line pb-2" data-report-chapter-heading="">
      <h2 className="m-0 flex items-baseline gap-3 text-[25px] leading-tight font-extrabold tracking-[-0.01em] text-cc-ink">
        {number ? <span className="text-[30px] text-cc-brand-strong">{number}</span> : null}
        <span>{title}</span>
      </h2>
      {mark ? (
        <span className="mt-2 shrink-0">
          <MarkChip mark={mark} />
        </span>
      ) : null}
    </div>
  );
}

function ReportTable({ head, rows, muted }: { head: string[]; rows: string[][]; muted?: number[] }) {
  const widths = columnWidths(head);
  const showHead = head.some((h) => h.trim());
  return (
    <table className="w-full table-fixed border-collapse text-[12px] leading-snug">
      <colgroup>
        {widths.map((w, i) => (
          <col key={i} style={{ width: `${w}%` }} />
        ))}
      </colgroup>
      {showHead ? (
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="border-b-2 border-cc-ink-muted px-2 py-1.5 text-left text-[11px] font-bold tracking-[0.04em] text-cc-ink-muted uppercase">
                {h}
              </th>
            ))}
          </tr>
        </thead>
      ) : null}
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} data-mrow="">
            {r.map((c, ci) => (
              <td
                key={ci}
                className={`border-b border-cc-line px-2 py-1.5 align-top [overflow-wrap:anywhere] ${muted?.includes(ci) ? 'font-cc-mono text-[11px] text-cc-ink-muted' : ''} ${!showHead && ci === 0 ? 'text-cc-ink-muted' : ''}`}
              >
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Waterfall({ b }: { b: Extract<ReportBlock, { k: 'waterfall' }> }) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, v))}%`;
  // Each deduction runs from where the previous one ended.
  const spans = b.rows.reduce<Array<{ from: number; to: number }>>((acc, r) => {
    const from = acc.length ? acc[acc.length - 1].to : b.start;
    return [...acc, { from, to: from - r.points }];
  }, []);
  const band = scoreBandChartColor(scoreBand(b.score).key);
  return (
    <div className="flex flex-col gap-1" data-report-waterfall="">
      <WaterRow label="Start" sub="" value={String(b.start)}>
        <span className="absolute inset-y-[5px] left-0 rounded-[2px] bg-cc-neutral-border" style={{ width: '100%' }} />
      </WaterRow>
      {b.rows.map((r, i) => {
        const { from: at, to } = spans[i];
        const left = Math.max(0, to);
        return (
          <WaterRow key={i} label={r.label} sub={r.sub} value={r.points ? `−${r.points}` : '0'}>
            <span
              data-not-determined={r.hatched ? '' : undefined}
              className={`absolute inset-y-[5px] rounded-[2px] ${r.hatched ? NOT_DETERMINED_CHART.bg : 'bg-cc-error'}`}
              style={{ left: pct(left), width: pct(at - left), ...(r.hatched ? NOT_DETERMINED_CHART.hatch : {}) }}
            />
          </WaterRow>
        );
      })}
      <WaterRow label="Clean core score" sub="" value={String(b.score)} strong>
        <span className={`absolute inset-y-[5px] left-0 rounded-[2px] ${band.bg}`} style={{ width: pct(b.score) }} />
      </WaterRow>
      {b.note ? <p className="m-0 mt-1 text-[11.5px] leading-snug text-cc-ink-muted">{b.note}</p> : null}
    </div>
  );
}

function WaterRow({ label, sub, value, strong = false, children }: { label: string; sub: string; value: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[38%_minmax(0,1fr)_3.2rem] items-center gap-3">
      <div className="min-w-0">
        <p className={`m-0 text-[12.5px] leading-tight ${strong ? 'font-bold' : ''}`}>{label}</p>
        {sub ? <p className="m-0 font-cc-mono text-[10.5px] text-cc-ink-muted">{sub}</p> : null}
      </div>
      <div className="relative h-[24px]">{children}</div>
      <span className={`text-right font-cc-mono text-[12px] ${strong ? 'font-bold' : ''}`}>{value}</span>
    </div>
  );
}

const LEVEL_ORDER = ['D', 'C', 'B', 'A'] as const;
const LEVEL_BAR: Readonly<Record<(typeof LEVEL_ORDER)[number], string>> = { D: 'bg-cc-error', C: 'bg-cc-warning-line', B: 'bg-cc-neutral', A: 'bg-cc-information' };
const LEVEL_SHORT: Readonly<Record<(typeof LEVEL_ORDER)[number], string>> = { D: 'not recommended', C: 'internal SAP API', B: 'classic SAP API', A: 'released' };

function Levels({ b }: { b: Extract<ReportBlock, { k: 'levels' }> }) {
  const d = b.dist;
  const segs: Array<{ key: string; n: number; cls: string; text: string; hatch?: boolean }> = [
    ...LEVEL_ORDER.map((g) => ({ key: g, n: d[g], cls: `${LEVEL_BAR[g]} text-cc-on-dark`, text: String(d[g]) })),
    { key: 'unknown', n: d.unknown, cls: `${NOT_DETERMINED_CHART.bg} text-cc-ink`, text: `${d.unknown} not determined`, hatch: true },
    { key: 'own', n: d.own, cls: 'bg-cc-surface border border-cc-line text-cc-ink', text: `${d.own} own` },
  ].filter((s) => s.n > 0);
  const total = segs.reduce((n, s) => n + s.n, 0);
  return (
    <div className="flex flex-col gap-2" data-report-levels="">
      {total ? (
        <div className="flex h-[24px] w-full overflow-hidden rounded-[4px]" role="img" aria-label={segs.map((s) => `${s.key}: ${s.n}`).join(', ')}>
          {segs.map((s) => (
            <span
              key={s.key}
              data-not-determined={s.hatch ? '' : undefined}
              className={`flex min-w-[1.6rem] items-center justify-center text-[11px] font-bold ${s.cls}`}
              style={{ flexGrow: s.n, ...(s.hatch ? NOT_DETERMINED_CHART.hatch : {}) }}
            >
              {s.text}
            </span>
          ))}
        </div>
      ) : null}
      {d.read ? (
        <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-cc-ink-muted">
          {LEVEL_ORDER.map((g) => (
            <span key={g} className="inline-flex items-center gap-1">
              <span aria-hidden="true" className={`inline-block size-[9px] rounded-[2px] ${LEVEL_BAR[g]}`} />
              {g} · {LEVEL_SHORT[g]} ({d[g]})
            </span>
          ))}
        </p>
      ) : (
        <p className="m-0 text-[11.5px] text-cc-ink-muted">Not determined — the lookup did not answer.</p>
      )}
      <p className="m-0 text-[12.5px]">{b.sentence}</p>
    </div>
  );
}

function StepsTable({ b }: { b: Extract<ReportBlock, { k: 'steps' }> }) {
  return (
    <div>
      <table className="w-full table-fixed border-collapse text-[12px] leading-snug" data-report-steps="">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '27%' }} />
          <col style={{ width: '17%' }} />
          <col style={{ width: '36%' }} />
          <col style={{ width: '14%' }} />
        </colgroup>
        <thead>
          <tr>
            {['#', 'Step', 'Rules', 'Findings', 'Lines'].map((h) => (
              <th key={h} scope="col" className="border-b-2 border-cc-ink-muted px-1.5 py-1.5 text-left text-[11px] font-bold tracking-[0.04em] text-cc-ink-muted uppercase">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {b.rows.map((r) => (
            <StepRow key={r.ref} r={r} />
          ))}
        </tbody>
      </table>
      {b.note ? <p className="m-0 mt-2 font-cc-mono text-[10.5px] leading-snug text-cc-ink-muted">{b.note}</p> : null}
    </div>
  );
}

function StepRow({ r }: { r: ReportStepRow }) {
  const dots = r.severities.slice(0, 7);
  return (
    <tr data-mrow="">
      <td className="border-b border-cc-line px-1.5 py-1.5 align-top">
        <span className="inline-flex size-[22px] items-center justify-center rounded-full bg-cc-ink text-[11px] font-bold text-cc-on-dark">{r.ref}</span>
      </td>
      <td className={`border-b border-cc-line px-1.5 py-1.5 align-top ${r.worst ? 'font-bold' : ''}`}>{r.name}</td>
      <td className="border-b border-cc-line px-1.5 py-1.5 align-top">
        {r.rules.length ? (
          <span className="flex flex-wrap gap-1">
            {r.rules.map((id) => (
              <span key={id} className="rounded-[4px] border border-cc-line bg-cc-surface-muted px-1 font-cc-mono text-[10.5px] font-semibold">
                {id}
              </span>
            ))}
          </span>
        ) : (
          '—'
        )}
      </td>
      <td className="border-b border-cc-line px-1.5 py-1.5 align-top">
        <span className="inline-flex flex-wrap items-center gap-[3px] align-middle">
          {dots.map((s, i) => (
            <SeverityDot key={i} value={s} />
          ))}
          {r.severities.length > dots.length ? <span className="text-[10px] text-cc-ink-muted">+{r.severities.length - dots.length}</span> : null}
          {Array.from({ length: Math.min(3, r.unassessed) }, (_, i) => (
            <SeverityDot key={`u${i}`} value="" hollow />
          ))}
        </span>{' '}
        {r.words || '—'}
      </td>
      <td className="border-b border-cc-line px-1.5 py-1.5 align-top font-cc-mono text-[11px] text-cc-ink-muted [overflow-wrap:anywhere]">{r.lines}</td>
    </tr>
  );
}

function Cards({ b }: { b: Extract<ReportBlock, { k: 'cards' }> }) {
  const pairs = Array.from({ length: Math.ceil(b.items.length / 2) }, (_, i) => b.items.slice(i * 2, i * 2 + 2));
  return (
    <div className="flex flex-col gap-3" data-report-cards="">
      {pairs.map((pair, pi) => (
        <div key={pi} data-mrow="" className="grid grid-cols-2 gap-3">
          {pair.map((c, ci) => {
            const state = isSeverityValue(c.severity) ? STATE_CLASSES[severity(c.severity).state] : STATE_CLASSES.neutral;
            return (
              <article key={ci} className={`flex flex-col gap-2 rounded-[8px] border border-cc-line border-t-[3px] bg-cc-surface p-3 ${state.borderStrong}`} data-report-card="">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Severity value={c.severity} />
                  {c.where.map((w) => (
                    <span key={w} className="rounded-[4px] border border-cc-information-border bg-cc-information-bg px-1 font-cc-mono text-[10.5px] font-semibold text-cc-information">
                      {w}
                    </span>
                  ))}
                  {c.points ? <span className="ml-auto font-cc-mono text-[11px] font-bold text-cc-error">{c.points}</span> : null}
                </div>
                <h4 className="m-0 text-[14px] leading-snug font-bold">{c.title}</h4>
                <dl className="m-0 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-[12px] leading-snug">
                  <dt className="text-cc-ink-muted">Step</dt>
                  <dd className="m-0">{c.step}</dd>
                  <dt className="text-cc-ink-muted">Level</dt>
                  <dd className="m-0">{c.level}</dd>
                  <dt className="text-cc-ink-muted">Successor</dt>
                  <dd className="m-0 [overflow-wrap:anywhere]">{c.successor}</dd>
                </dl>
                <div className="rounded-[6px] bg-cc-surface-muted px-2.5 py-2">
                  <p className="m-0 text-[10px] font-bold tracking-[0.08em] text-cc-ink-muted uppercase">Engine recommends</p>
                  <p className="m-0 text-[12px] leading-snug">{c.recommendation}</p>
                </div>
              </article>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Decision({ b }: { b: Extract<ReportBlock, { k: 'decision' }> }) {
  return (
    <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4 rounded-[10px] border-2 border-cc-ink px-4 py-3" data-report-decision="">
      <div className="min-w-0">
        <p className="m-0 flex items-center gap-1.5 text-[11px] font-bold tracking-[0.08em] text-cc-ink-muted uppercase">
          <span aria-hidden="true" className="inline-block size-[10px] rounded-full border-2 border-cc-ink-muted" />
          Decision · {b.status}
        </p>
        <p className="m-0 mt-1 text-[15px] leading-snug font-bold">{b.question}</p>
        {b.blockers.length ? (
          <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-[12.5px] leading-snug">
            {b.blockers.map((x, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden="true" className="mt-[5px] inline-block size-[7px] shrink-0 bg-cc-ink" />
                <span>
                  {x.text} <b>{x.owner}</b>
                </span>
              </li>
            ))}
            {b.more ? <li className="text-cc-ink-muted">and {b.more} more</li> : null}
          </ul>
        ) : (
          <p className="m-0 mt-2 text-[12.5px] text-cc-ink-muted">No open question blocks the decision.</p>
        )}
      </div>
      <div className="min-w-0 border-l border-cc-line pl-4">
        <p className="m-0 text-[11px] font-bold tracking-[0.08em] text-cc-brand-strong uppercase">Next step</p>
        <p className="m-0 mt-1 text-[13.5px] leading-snug font-bold">{b.next}</p>
        {b.nextDetail ? <p className="m-0 mt-1 text-[12px] text-cc-ink-muted">{b.nextDetail}</p> : null}
      </div>
    </div>
  );
}

/** One block of the report. `measure` marks the block for the page's measurement. */
export function ReportBlockView({ b }: { b: ReportBlock }) {
  switch (b.k) {
    case 'h':
      return b.level <= 2 ? (
        <ChapterHeading text={b.text} mark={null} />
      ) : (
        <h4 className="m-0 mt-1 text-[14px] font-bold text-cc-ink">{b.text}</h4>
      );
    case 'sub':
      return (
        <h3 className="m-0 mt-2 flex flex-wrap items-center gap-2 text-[15px] font-bold text-cc-ink">
          <span>{b.text}</span>
          {b.mark ? <MarkChip mark={b.mark} /> : null}
        </h3>
      );
    case 'mark':
    case 'pagebreak':
      return null;
    case 'lead':
      return <p className="m-0 text-[18px] leading-[1.4] font-bold tracking-[-0.005em]">{b.text}</p>;
    case 'p':
      return (
        <p className={`m-0 ${b.strong ? 'text-[15px] font-bold' : b.em ? 'text-[11.5px] text-cc-ink-muted' : 'text-[13px]'} leading-relaxed`} data-origin={b.ai ? 'ai' : undefined}>
          {b.ai ? (
            <span className="mr-1 inline-flex align-middle">
              <MarkChip mark="ai" />
            </span>
          ) : null}
          {b.text}
        </p>
      );
    case 'note':
      return <p className="m-0 border-l-[3px] border-cc-information-border bg-cc-information-bg px-3 py-2 text-[12px] leading-snug">{b.text}</p>;
    case 'callout':
      return (
        <div className="rounded-[6px] bg-cc-surface-muted px-3 py-2">
          {b.label ? <p className="m-0 text-[10px] font-bold tracking-[0.08em] text-cc-ink-muted uppercase">{b.label}</p> : null}
          <p className="m-0 text-[12.5px] leading-snug">{b.text}</p>
        </div>
      );
    case 'facts':
      return (
        <dl className="m-0 grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
          {b.items.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-cc-ink-muted">{k}</dt>
              <dd className="m-0">{v}</dd>
            </React.Fragment>
          ))}
        </dl>
      );
    case 'stats':
      return (
        <div className="grid grid-cols-3 gap-3">
          {b.items.map((s) => (
            <div key={s.label} className="border-t-2 border-cc-ink pt-1">
              <p className="m-0 text-[17px] font-extrabold">{s.value}</p>
              <p className="m-0 text-[11px] text-cc-ink-muted">{s.label}</p>
            </div>
          ))}
        </div>
      );
    case 'table':
      return <ReportTable head={b.head} rows={b.rows} muted={b.muted} />;
    case 'ul':
    case 'ol': {
      const List = b.k === 'ul' ? 'ul' : 'ol';
      return (
        <List className={`m-0 flex flex-col gap-1.5 pl-5 text-[13px] leading-relaxed ${b.k === 'ul' ? 'list-disc' : 'list-decimal'}`}>
          {b.items.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </List>
      );
    }
    case 'code':
      return (
        <pre className="m-0 overflow-hidden rounded-[6px] border border-cc-line bg-cc-surface-muted p-2 font-cc-mono text-[10.5px] whitespace-pre-wrap [overflow-wrap:anywhere]">
          {b.items.map((a) => `${a.label}\n${a.quote}`).join('\n\n')}
        </pre>
      );
    case 'figure':
      return (
        <figure className="m-0 flex flex-col gap-2">
          {b.parts.map((p, i) => (
            <div key={i} className="rounded-[8px] border border-cc-line bg-cc-surface p-2">
              {/* Our own SVG (`lib/process-figure.ts`), drawn as a picture: no markup of it enters the page. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.svg)}`} alt={p.caption} className="mx-auto block h-auto max-h-[560px] max-w-full" />
              <figcaption className="mt-1 text-[11px] text-cc-ink-muted">{p.caption}</figcaption>
            </div>
          ))}
        </figure>
      );
    case 'figures':
      return (
        <div className="grid grid-cols-4 gap-2.5" data-report-figures="">
          {b.items.map((f) => (
            <div key={f.label} className="flex flex-col gap-1 rounded-[8px] border border-cc-line px-3 py-2.5">
              <p className="m-0 text-[26px] leading-none font-extrabold">
                {f.value}
                {f.unit ? <span className="text-[12px] font-medium text-cc-ink-muted"> {f.unit}</span> : null}
              </p>
              <p className="m-0 min-h-[2.6em] text-[11.5px] leading-snug text-cc-ink-muted">{f.label}</p>
              <span>
                <MarkChip mark={f.mark} />
              </span>
            </div>
          ))}
        </div>
      );
    case 'waterfall':
      return <Waterfall b={b} />;
    case 'levels':
      return <Levels b={b} />;
    case 'route':
      return (
        <div className="flex flex-col gap-1.5" data-report-route="">
          {b.route ? (
            <>
              <p className="m-0 text-[14px] font-bold">
                {b.route}
                {b.artefact ? ` · ${b.artefact}` : ''}
              </p>
              {b.confidence !== null ? (
                <div className="h-[8px] w-full overflow-hidden rounded-full bg-cc-neutral-bg" role="img" aria-label={`Confidence ${b.confidence} %`}>
                  <span className="block h-full rounded-full bg-cc-information" style={{ width: `${Math.max(0, Math.min(100, b.confidence))}%` }} />
                </div>
              ) : null}
            </>
          ) : null}
          <p className="m-0 text-[12.5px] leading-snug">{b.sentence}</p>
        </div>
      );
    case 'decision':
      return <Decision b={b} />;
    case 'steps':
      return <StepsTable b={b} />;
    case 'cards':
      return <Cards b={b} />;
    case 'status':
      return (
        <div className="grid grid-cols-3 gap-3" data-report-status="">
          {b.items.map((s) => (
            <div key={s.label} className="rounded-[8px] border border-cc-line px-3 py-2.5">
              <p className="m-0 text-[10.5px] font-bold tracking-[0.08em] text-cc-ink-muted uppercase">{s.label}</p>
              <p className="m-0 mt-1 flex items-center gap-1.5 text-[14.5px] font-bold">
                <span
                  aria-hidden="true"
                  className={`inline-block size-[11px] shrink-0 rounded-full ${s.tone === 'done' ? 'bg-cc-success' : s.tone === 'open' ? 'border-2 border-cc-ink' : 'border-2 border-dashed border-cc-field-border'}`}
                />
                {s.value}
              </p>
              <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-cc-ink-muted">{s.detail}</p>
            </div>
          ))}
        </div>
      );
    case 'todo':
      return (
        <div className="flex flex-col" data-report-todo="">
          {b.rows.map((r, i) => (
            <div key={i} data-mrow="" className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-start gap-3 border-b border-cc-line py-2 text-[12.5px] leading-snug">
              <span className="text-[11px] font-bold tracking-[0.06em] text-cc-ink-muted uppercase">{r.owner}</span>
              <span>{r.text}</span>
              <span
                className={`rounded-[4px] px-1.5 text-[11px] font-semibold whitespace-nowrap ${r.blocks ? 'bg-cc-error-bg text-cc-error' : 'bg-cc-neutral-bg text-cc-neutral'}`}
              >
                {r.blocks === true ? 'Blocks' : r.blocks === false ? 'Does not block' : '—'}
              </span>
            </div>
          ))}
        </div>
      );
    case 'nextbox':
      return (
        <div className="flex items-start gap-3 rounded-[10px] border border-cc-success-border bg-cc-success-bg px-4 py-3" data-report-next="">
          <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-cc-brand-strong text-cc-on-dark">
            <ArrowRight size={18} />
          </span>
          <div className="min-w-0">
            <p className="m-0 text-[15px] font-bold">{b.title}</p>
            <p className="m-0 mt-1 text-[12.5px] leading-snug">{b.text}</p>
          </div>
        </div>
      );
    case 'legend':
      return (
        <div className="grid grid-cols-[11rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12.5px]">
          {b.items.map((i) => (
            <React.Fragment key={i.code}>
              <span className="inline-flex items-center gap-2">
                <CcCleanCoreLevel value={i.code as CleanCoreLevelValue} />
                <span className="text-[11.5px] leading-tight">{i.label}</span>
              </span>
              <span>{i.text}</span>
            </React.Fragment>
          ))}
        </div>
      );
    case 'marks':
      return (
        <div className="grid grid-cols-[13rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-[12.5px]">
          {b.items.map((i) => (
            <React.Fragment key={i.mark}>
              <span>
                <MarkChip mark={i.mark} />
              </span>
              <span>{i.text}</span>
            </React.Fragment>
          ))}
        </div>
      );
    case 'kv':
      return (
        <dl className="m-0 grid grid-cols-[10rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
          {b.items.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-cc-ink-muted">{k}</dt>
              <dd className="m-0">{v}</dd>
            </React.Fragment>
          ))}
        </dl>
      );
    default:
      return null;
  }
}

/** The verdict on the cover: the score on a half dial in its band's colour, the band, the answer. */
export function CoverVerdict({ score, band, answer, marks }: { score: number | null; band: string | null; answer: string; marks: string[] }) {
  const r = 52;
  const len = Math.PI * r;
  const share = score === null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const color = score === null ? null : scoreBandChartColor(scoreBand(score).key);
  return (
    <div className="flex items-center gap-6 rounded-[12px] border border-cc-line bg-cc-surface-muted px-6 py-5" data-report-verdict="">
      <svg width="136" height="80" viewBox="0 0 136 80" aria-hidden="true" className="shrink-0">
        <path d={`M 16 72 A ${r} ${r} 0 0 1 120 72`} fill="none" strokeWidth="12" strokeLinecap="round" className="stroke-cc-line" />
        {color ? (
          <path d={`M 16 72 A ${r} ${r} 0 0 1 120 72`} fill="none" strokeWidth="12" strokeLinecap="round" className={color.stroke} strokeDasharray={`${len * share} ${len}`} />
        ) : null}
        <text x="68" y="70" textAnchor="middle" className="fill-cc-ink" style={{ font: '800 28px Inter, sans-serif' }}>
          {score === null ? '—' : score}
        </text>
      </svg>
      <div className="min-w-0">
        <p className="m-0 text-[17px] font-extrabold">{band ?? 'Score not determined'}</p>
        <p className="m-0 mt-1 text-[12.5px] leading-snug text-cc-ink-muted">{answer}</p>
        <p className="m-0 mt-2 flex flex-wrap gap-1.5">
          {marks.map((m) => (
            <span key={m} className="rounded-full border border-cc-ink-muted px-2 text-[11px] font-semibold">
              {m}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
