'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import CcButton from '@/components/cc/Button';
import CcSkeleton from '@/components/cc/Skeleton';
import FamilyChip from '@/components/family/FamilyChip';
import { signedSourceOf } from '@/lib/signed-source';
import { sourceFileName } from '@/lib/source-file-name';
import { tokenizeAbapLine, type CodeTokenKind } from '@/lib/process-map';
import { readOpeningFacts, runFieldsOf } from '@/lib/analyze-opening-facts';
import {
  FACTS_WAIT_MS,
  OPENING_PHASES,
  PHASE_LABELS,
  REDUCED_MOTION_AUTO_MS,
  PAGE_STEADY_MS,
  PAGE_WAIT_MS,
  REPLAY,
  countersAt,
  findingsBySeverity,
  phaseAnnouncement,
  phaseAt,
  phaseHeadline,
  phaseProgress,
  pageComplete,
  pageWaitAnnouncement,
  pageWorkItems,
  signedAtWords,
  type PageReadiness,
  type PageWorkItem,
  type OpeningElement,
  type OpeningFacts,
  type OpeningPhase,
} from '@/lib/analyze-opening';
import type { Project } from '@/lib/types';

/**
 * How the opening ended: "Open the analysis" once the page is complete, or by itself. There is no Skip and no Esc
 * since v3.7.2 (owner, 24.12.2026; ADR-149): the opening builds its arc and ends when the page is there.
 */
export type OpeningExit = 'open' | 'auto';

/** The progress rail's steps: the engine's four phases, then the page being put together when it has work. */
type RailStep = { key: string; label: string; fill: number; state: 'done' | 'now' | 'next' };

/** What is happening this moment, said under the rail (drawn, not spoken: the live line speaks). */
type NowDetail = { text: string; mark?: string; code?: string; ai?: boolean; count?: string };

/** Where the sign phase holds after a start until the run is signed. */
const SIGN_HOLD = REPLAY.sign[0] + 300;
/** Height of one code row, px — the window keeps the reading line in its middle by moving the list (transform only). */
const ROW = 20;
const CODE_WINDOW = 300;

const TOKEN_CLASS: Readonly<Record<CodeTokenKind, string>> = {
  keyword: 'text-cc-code-keyword',
  literal: 'text-cc-code-literal',
  name: 'text-cc-code-name',
  comment: 'text-cc-code-muted',
  plain: 'text-cc-code-ink',
};

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const fmt = (n: number) => n.toLocaleString('en-US');

/**
 * The opening screen of Analyze (mockup *Analyze start mode*, states 2 and 3; ADR-146). For a few seconds the reader
 * sees only what the engine really did with this program — the code read, the process rebuilt from it, the rules
 * written into it, the run signed — then the three views, and Analyze opens by itself.
 *
 * **Only the signed run speaks.** Every figure, every element and every rule here is a fact of the run or of the
 * source it signed (`lib/analyze-opening-facts.ts`): no model text, no invented number, and a fact the run lacks
 * leaves its element out. The names are the engine's; plain names follow on the map.
 *
 * **Staging, the third allowed one** (DESIGN.md §1.7, §5.4): a fixed replay of about five seconds of a stored run,
 * or, right after a start, phases that end when the run is signed. **No Skip, no Esc** (owner, 24.12.2026; ADR-149,
 * the one exception to "Skip always visible"): one progress rail runs through the four phases and the page being put
 * together, and the line under it says what is happening this moment — the line being read, the step placed, the rule
 * found, the piece of the page in work. No time is promised; the one bound of `PAGE_WAIT_MS` still ends it. Under
 * reduced motion nothing moves: the ready frame stands with every figure and, once the page is complete, "Open the
 * analysis" focused; it opens after three seconds. One live line names each phase with its result.
 *
 * A layer over the page, never instead of it: Analyze is drawn underneath, so the start run it signs (ADR-072) goes
 * on while the opening plays.
 */
export default function AnalyzeOpening({
  project,
  fresh,
  onDone,
  readiness = null,
}: {
  /** The project as Analyze holds it — read again once the start's run is signed. */
  project: Project | null;
  /** Right after a start (`?first=1`): the sign phase waits for the run instead of replaying it. */
  fresh: boolean;
  onDone: (exit: OpeningExit) => void;
  /**
   * What the page behind still prepares (owner, 14.12.2026): after the replay the opening stays until the page is
   * complete — at most `PAGE_WAIT_MS` — and names each piece of work with its state, so the wait says why.
   */
  readiness?: PageReadiness | null;
}) {
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  const finished = useRef(false);
  const finish = (exit: OpeningExit) => {
    if (finished.current) return;
    finished.current = true;
    doneRef.current(exit);
  };

  const signed = useMemo(() => signedSourceOf(project), [project]);
  const source = signed?.source ?? (typeof project?.legacyCode === 'string' ? project.legacyCode : '');
  const fileName = signed?.fileName ?? sourceFileName(project) ?? 'source.abap';
  const processName = typeof project?.name === 'string' ? project.name : '';
  const isSigned = signed !== null;
  // A replay plays only a signed run; a start may play the source it is signing, and its last phase waits.
  const playable = isSigned || fresh;

  /* ---- the facts ---- */
  const [base, setBase] = useState<{ key: string; facts: OpeningFacts } | null>(null);
  // Not the file name: the start's run may name the file anew when it signs the same source.
  const factsKey = `${processName}\u0000${source}`;
  useEffect(() => {
    if (!source.trim() || !playable) return undefined;
    let cancelled = false;
    readOpeningFacts({ project, source, fileName, processName, signed: false }).then(
      (facts) => {
        if (!cancelled) setBase({ key: factsKey, facts });
      },
      () => {
        if (!cancelled) finish('auto');
      },
    );
    return () => {
      cancelled = true;
    };
    // `project` is read for its engine stamp only; a new object with the same source is the same reading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [factsKey, playable]);
  const facts: OpeningFacts | null = useMemo(() => {
    if (!base || base.key !== factsKey) return null;
    if (!isSigned) return base.facts;
    const run = runFieldsOf(project);
    return {
      ...base.facts,
      lines: run.lineCount ?? base.facts.lines,
      findings: findingsBySeverity(run.evidenceReport),
      signedAt: signedAtWords(run.signedAt),
    };
  }, [base, factsKey, isSigned, project]);
  const score = isSigned && typeof (project as { cleanCoreScore?: unknown } | null)?.cleanCoreScore === 'number'
    ? ((project as { cleanCoreScore: number }).cleanCoreScore)
    : null;

  // Without facts in time — a source the reader cannot read, a reading that stalls — Analyze opens as it is.
  const haveFacts = facts !== null;
  const haveProject = project !== null;
  useEffect(() => {
    // The project itself is still being read by the page: the wait starts once it is here.
    if (haveFacts || !haveProject) return undefined;
    const timer = window.setTimeout(() => finish('auto'), playable ? FACTS_WAIT_MS : 0);
    return () => window.clearTimeout(timer);
  }, [haveFacts, haveProject, playable]);

  /* ---- the page behind: complete, and complete for long enough ---- */
  const work = useMemo(() => pageWorkItems(readiness), [readiness]);
  const complete = pageComplete(readiness);
  // Complete for `PAGE_STEADY_MS` in this very state: a piece of work that starts in the gap moves the key and resets it.
  const readinessKey = complete ? JSON.stringify(readiness) : null;
  const [steadyFor, setSteadyFor] = useState<string | null>(null);
  useEffect(() => {
    if (readinessKey === null) return undefined;
    const timer = window.setTimeout(() => setSteadyFor(readinessKey), PAGE_STEADY_MS);
    return () => window.clearTimeout(timer);
  }, [readinessKey]);
  const steady = readinessKey !== null && steadyFor === readinessKey;
  const steadyRef = useRef(steady);
  useEffect(() => {
    steadyRef.current = steady;
  }, [steady]);

  /* ---- the clock ---- */
  const [reduced] = useState(prefersReducedMotion);
  const [t, setT] = useState(0);
  const signedRef = useRef(isSigned);
  useEffect(() => {
    signedRef.current = isSigned;
  }, [isSigned]);
  const ready = facts !== null;
  useEffect(() => {
    if (!ready || reduced) return undefined;
    let t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      let raw = now - t0;
      if (!signedRef.current && raw > SIGN_HOLD) {
        t0 = now - SIGN_HOLD;
        raw = SIGN_HOLD;
      }
      if (raw >= REPLAY.auto) {
        // The replay is over. The page opens when it is complete; until then the ready frame says what is still coming.
        setT(REPLAY.auto);
        if (steadyRef.current) finish('auto');
        return;
      }
      setT(raw);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [ready, reduced]);
  // After a start, the sign phase waits for the run, inside the one bound of PAGE_WAIT_MS.
  // Reduced motion: no clock — the still frame of the sign phase, and "ready" once the run is signed.
  const at = reduced ? (isSigned ? REPLAY.end : SIGN_HOLD) : t;
  const holding = ready && !isSigned && at >= SIGN_HOLD;
  // The whole wait is bounded once, from the moment the opening appears — whether or not the project, its facts or
  // the page behind are in yet; past it Analyze opens as it stands and says what is still coming.
  useEffect(() => {
    const timer = window.setTimeout(() => finish('auto'), PAGE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  // The replay ended before the page was complete: it opens the moment the page is.
  const replayOver = !reduced && t >= REPLAY.auto;
  useEffect(() => {
    if (replayOver && steady) finish('auto');
  }, [replayOver, steady]);

  const shownT = Math.min(at, REPLAY.end);
  const phase: OpeningPhase = phaseAt(shownT);
  const isReady = phase === 'ready';
  // Reduced motion: the three seconds count from the ready frame, which needs the facts; before them the facts wait applies.
  useEffect(() => {
    if (!reduced || !isReady || !ready || !steady) return undefined;
    const timer = window.setTimeout(() => finish('auto'), REDUCED_MOTION_AUTO_MS);
    return () => window.clearTimeout(timer);
  }, [reduced, isReady, ready, steady]);

  /* ---- focus, the page behind ---- */
  // No Skip to focus any more: the title takes focus, so a screen reader starts at what the opening says.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    if (!reduced || !isReady || !steady) return;
    // The button stands in the ready frame, which can mount a frame after `isReady` turns true (the facts read first):
    // focus it now if it is there, else on the next frames until it is.
    let frame = 0;
    let tries = 0;
    const focusOpen = () => {
      if (openRef.current) {
        openRef.current.focus({ preventScroll: true });
        return;
      }
      if (tries++ < 30) frame = requestAnimationFrame(focusOpen);
    };
    focusOpen();
    return () => cancelAnimationFrame(frame);
  }, [reduced, isReady, steady, facts]);

  const counters = facts ? countersAt(facts, shownT, isSigned) : null;
  // The one live line: the phase once the facts are read, and the reading itself before (the skeleton below is silent).
  // While it waits for the page, the piece of work running now.
  const preparing = facts !== null && (holding || isReady) && !steady && work.length > 0;
  const baseHead = facts ? phaseHeadline(facts, phase, isSigned) : { title: 'Reading your code', sub: '' };
  // The engine is done but the page is still being put together: the title does not yet say "ready".
  const head = isReady && preparing ? { title: 'Almost there', sub: 'The engine is done. Your analysis page is being put together.' } : baseHead;
  const live = preparing ? pageWaitAnnouncement(work) : facts ? phaseAnnouncement(facts, phase, isSigned) : 'Reading the signed run';
  const name = processName || facts?.program || fileName;
  const program = facts?.program ?? null;

  /* ---- the progress rail ---- */
  const workDone = work.filter((w) => w.state === 'done').length;
  // The page step fills with the work done, never backwards (a piece of work can join later) and never full before
  // the page is complete.
  const pageFraction = !isReady ? 0 : steady || work.length === 0 ? 1 : Math.min(0.94, Math.max(0.06, workDone / work.length));
  const [pagePeak, setPagePeak] = useState(0);
  // Adjusted while rendering (React's pattern for state derived from a changing value), not in an effect.
  const nextPeak = pageFraction === 0 ? 0 : Math.max(pagePeak, pageFraction);
  if (nextPeak !== pagePeak) setPagePeak(nextPeak);
  const withPage = work.length > 0;
  const phaseIndex = phase === 'ready' ? OPENING_PHASES.length : OPENING_PHASES.indexOf(phase);
  const steps: RailStep[] = OPENING_PHASES.map((p, i) => ({
    key: p,
    label: PHASE_LABELS[p],
    fill: i < phaseIndex ? 1 : i === phaseIndex ? phaseProgress(p, shownT) : 0,
    state: i < phaseIndex ? 'done' : i === phaseIndex ? 'now' : 'next',
  }));
  if (withPage) {
    const pageDone = isReady && steady;
    steps.push({ key: 'page', label: 'Put the page together', fill: pageDone ? 1 : Math.max(pagePeak, pageFraction), state: pageDone ? 'done' : isReady ? 'now' : 'next' });
  }
  const nowStep = Math.min(steps.length, steps.findIndex((s) => s.state === 'now') + 1 || steps.length);
  const detail: NowDetail | null = facts && counters ? nowDetailOf({ facts, counters, phase, isSigned, preparing, work, workDone, steady }) : null;

  return (
    <section
      aria-labelledby="analyze-opening-title"
      data-analyze-opening={isReady ? 'ready' : phase}
      data-analyze-opening-motion={reduced ? 'reduced' : 'full'}
      className="mx-auto w-full max-w-[1148px] pt-2 pb-12"
    >
      <p aria-live="polite" className="sr-only" data-analyze-opening-live="">
        {live}
      </p>
      <div className="flex min-h-11 items-center gap-3 border-b border-cc-line pb-3">
        <p className="m-0 min-w-0 flex-1 truncate cc-text-cell text-cc-ink-muted">
          Opening <span className="font-semibold text-cc-ink">{name}</span>
          {program && program !== name ? <span className="font-cc-mono max-sm:hidden"> · {program}</span> : null}
        </p>
        {facts ? (
          <span data-analyze-opening-step={nowStep} className="shrink-0 cc-text-meta font-medium text-cc-ink-muted tabular-nums">
            Step {nowStep} of {steps.length}
          </span>
        ) : null}
      </div>

      <div className="pt-6">
        <p className="m-0 flex flex-wrap items-center gap-2 cc-text-meta text-cc-ink-muted">
          <FamilyChip kind="engine" keep />
          <span>fixed rules — the same result on every run</span>
        </p>
        <h1 ref={titleRef} tabIndex={-1} id="analyze-opening-title" data-analyze-opening-title="" className="m-0 mt-2 cc-text-title text-cc-ink">
          {head.title}
        </h1>
        {head.sub ? <p className="m-0 mt-1 cc-text-body text-cc-ink-muted">{head.sub}</p> : null}

        {facts && counters ? (
          <>
            <ProgressRail steps={steps} phase={phase} nowStep={nowStep} detail={detail} signedAt={isSigned && isReady ? facts.signedAt : null} ready={isReady} />
            <div className="mt-6 grid gap-4 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
              <CodeWindow facts={facts} fileName={fileName} line={counters.line} linesRead={counters.lines} phase={phase} rulesShown={counters.rulesShown} />
              <PathPanel path={facts.path} shown={counters.pathShown} phase={phase} />
            </div>

            {facts.ruleChips.length ? (
              <div className="mt-4 flex flex-wrap items-center gap-2" data-analyze-opening-rules={counters.rulesShown}>
                <span className="cc-text-cell font-medium text-cc-ink-muted">Rules written into the code</span>
                {facts.ruleChips.map((r, i) => (
                  <span
                    key={`${r.line}-${r.label}`}
                    data-analyze-opening-rule={r.line}
                    className={clsx(
                      'inline-flex max-w-full min-w-0 items-center gap-2 rounded-full border border-cc-warning-line bg-cc-warning-bg py-0.5 pr-1 pl-2 cc-text-meta text-cc-warning',
                      'motion-safe:transition-[opacity,transform] motion-safe:duration-200',
                      i < counters.rulesShown ? 'opacity-100' : 'translate-y-1 opacity-0',
                    )}
                    aria-hidden={i < counters.rulesShown ? undefined : true}
                  >
                    <span className="max-w-[22rem] truncate font-cc-mono">{r.label}</span>
                    <span className="rounded-[4px] border border-cc-line bg-cc-surface px-1 font-cc-mono text-[11px] font-medium text-cc-ink-muted">line {r.line}</span>
                  </span>
                ))}
              </div>
            ) : null}

            {isReady ? (
              <ViewCards score={score} />
            ) : (
              <Counters facts={facts} counters={counters} />
            )}

            {preparing ? <PageWork items={work} done={workDone} /> : null}

            {isReady ? (
              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
                {steady ? (
                  <CcButton ref={openRef} variant="primary" density="cozy" onClick={() => finish('open')} data-analyze-opening-open="">
                    Open the analysis <ArrowRight size={16} aria-hidden={true} />
                  </CcButton>
                ) : null}
                <span className="cc-text-cell text-cc-ink-muted">
                  {/* No time and no promise the bound can break (QA e85bba429195, fc981a5a6303): past PAGE_WAIT_MS Analyze opens as it stands and says itself what is still coming. */}
                  {steady ? 'Opens by itself in a moment.' : 'Opens by itself.'}
                </span>
                <span className="cc-text-meta font-medium text-cc-ink-muted min-[900px]:ml-auto">
                  Every figure here is from the signed run. Names in plain language follow on the map.
                </span>
              </div>
            ) : null}
          </>
        ) : (
          <div className="mt-6">
            <CcSkeleton shape="text" count={4} label="Reading the signed run" live={false} />
          </div>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ parts */

/**
 * Why the opening is still here (owner, 14.12.2026): the work the page behind is doing, each with its state — a
 * check once done, a turning mark while it runs — and the AI chip on the pieces a model writes.
 */
function PageWork({ items, done }: { items: readonly PageWorkItem[]; done: number }) {
  const running = items.find((w) => w.state === 'working')?.key ?? null;
  return (
    <div data-analyze-opening-preparing="" className="mt-6 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-3 shadow-cc">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="m-0 cc-text-cell font-semibold text-cc-ink">Putting your analysis page together</p>
        <p className="m-0 cc-text-meta font-medium text-cc-ink-muted tabular-nums" data-analyze-opening-work-count={done}>
          {done} of {items.length} ready
        </p>
      </div>
      <ul className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
        {items.map((w) => (
          <li
            key={w.key}
            data-analyze-opening-work={w.key}
            data-state={w.state}
            className={clsx(
              'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-cc-row px-2 py-1 cc-text-cell',
              w.key === running ? 'bg-cc-brand-surface' : null,
            )}
          >
            {w.state === 'done' ? (
              <Check size={16} aria-hidden={true} className="shrink-0 text-cc-success" />
            ) : (
              <Loader2 size={16} aria-hidden={true} className="shrink-0 text-cc-brand-strong motion-safe:animate-spin" />
            )}
            <span className={clsx('font-medium', w.state === 'done' ? 'text-cc-ink-muted' : 'text-cc-ink')}>{w.label}</span>
            <span className="text-cc-ink-muted">— {w.why}</span>
            {w.ai ? <FamilyChip kind="ai" /> : null}
            <span className="sr-only">{w.state === 'done' ? 'done' : 'in progress'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CodeWindow({
  facts,
  fileName,
  line,
  linesRead,
  phase,
  rulesShown,
}: {
  facts: OpeningFacts;
  fileName: string;
  line: number | null;
  linesRead: number | null;
  phase: OpeningPhase;
  rulesShown: number;
}) {
  const ruleLines = new Set(facts.ruleChips.slice(0, rulesShown).map((r) => r.line));
  // Rows with a gap mark between lines that do not follow each other.
  const rows: Array<{ line: number; text: string } | { gap: number }> = [];
  facts.code.forEach((c, i) => {
    if (i > 0 && c.line !== facts.code[i - 1].line + 1) rows.push({ gap: c.line });
    rows.push(c);
  });
  const at = line === null ? -1 : rows.findIndex((r) => 'line' in r && r.line === line);
  const lastIndex = rows.length - 1;
  const focus = phase === 'sign' || phase === 'ready' ? lastIndex : at;
  const offset = focus < 0 ? 0 : Math.min(0, -(focus * ROW - CODE_WINDOW / 2 + ROW / 2));
  const total = facts.lines;
  const status =
    total === null
      ? ''
      : phase === 'read' && line !== null
        ? `line ${line} · ${fmt(linesRead ?? 0)} read`
        : `${fmt(total)} of ${fmt(total)} read`;
  return (
    <div data-analyze-opening-code="" aria-hidden={true} className="overflow-hidden rounded-cc-card bg-cc-code-bg max-md:hidden">
      <div className="flex items-center justify-between gap-3 border-b border-cc-code-muted/30 px-3 py-2 font-cc-mono text-[12px] text-cc-code-ink">
        <span className="truncate font-semibold">{fileName}</span>
        <span className="shrink-0 text-cc-code-muted">{status}</span>
      </div>
      <div className="relative overflow-hidden" style={{ height: CODE_WINDOW }}>
        <div className="motion-safe:transition-transform motion-safe:duration-200" style={{ transform: `translateY(${offset}px)` }}>
          {rows.map((r, i) =>
            'gap' in r ? (
              <div key={`gap-${r.gap}-${i}`} className="flex h-5 items-center pl-8 font-cc-mono text-[12px] text-cc-code-muted">
                ⋮
              </div>
            ) : (
              <div
                key={r.line}
                className={clsx(
                  'flex h-5 items-center gap-3 border-l-2 pr-3 pl-2 font-cc-mono text-[12px] whitespace-pre',
                  ruleLines.has(r.line) ? 'border-l-cc-warning-mark bg-cc-warning-mark/15' : r.line === line && phase !== 'ready' ? 'border-l-cc-code-name bg-cc-code-hl' : 'border-l-transparent',
                )}
              >
                <span className="w-9 shrink-0 text-right text-cc-code-muted">{r.line}</span>
                <span className="min-w-0 truncate">
                  {tokenizeAbapLine(r.text).map((tok, j) => (
                    <span key={j} className={TOKEN_CLASS[tok.kind]}>
                      {tok.text}
                    </span>
                  ))}
                </span>
              </div>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

function Shape({ shape }: { shape: OpeningElement['shape'] }) {
  if (shape === 'decision') return <span aria-hidden={true} className="inline-block h-3.5 w-3.5 shrink-0 rotate-45 border-2 border-cc-warning-mark bg-cc-surface" />;
  if (shape === 'event') return <span aria-hidden={true} className="inline-block h-4 w-4 shrink-0 rounded-full border-2 border-cc-ink bg-cc-surface" />;
  if (shape === 'end') return <span aria-hidden={true} className="inline-block h-4 w-4 shrink-0 rounded-full border-[3px] border-cc-ink bg-cc-surface" />;
  return <span aria-hidden={true} className="inline-block h-3.5 w-5 shrink-0 rounded-[4px] border-2 border-cc-ink bg-cc-surface" />;
}

function PathPanel({
  path,
  shown,
  phase,
}: {
  path: OpeningElement[];
  shown: number;
  phase: OpeningPhase;
}) {
  return (
    <section aria-label="The process, rebuilt from the code" data-analyze-opening-path={shown} className="min-w-0 overflow-hidden rounded-cc-card border border-cc-line bg-cc-surface shadow-cc">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cc-line px-4 py-2">
        <h2 className="m-0 cc-text-h3 text-cc-ink">The process, rebuilt from the code</h2>
        <span className="cc-text-meta font-medium text-cc-ink-muted">
          {phase === 'read' ? 'waiting for the first step' : `main path · ${shown} ${shown === 1 ? 'element' : 'elements'} shown, each on its line`}
        </span>
      </div>
      {path.length ? (
        <ol className="m-0 flex list-none flex-col gap-1 p-3 md:flex-row md:flex-wrap md:items-center md:gap-y-3 md:p-4">
          {path.map((el, i) => (
            <li
              key={el.id}
              data-analyze-opening-element={el.shape}
              aria-hidden={i < shown ? undefined : true}
              className={clsx(
                'flex min-w-0 items-center gap-2 motion-safe:transition-[opacity,transform] motion-safe:duration-200',
                i < shown ? 'opacity-100' : 'translate-y-1 opacity-0',
              )}
            >
              {i > 0 ? <span aria-hidden={true} className="hidden h-px w-4 shrink-0 bg-cc-field-border md:inline-block" /> : null}
              <span
                className={clsx(
                  'flex min-w-0 items-center gap-2 rounded-cc-row border px-2 py-1 md:max-w-[12rem]',
                  phase === 'process' && i === shown - 1 ? 'border-cc-information bg-cc-information-bg' : 'border-cc-line bg-cc-surface',
                )}
              >
                <Shape shape={el.shape} />
                <span className="min-w-0 flex-1 truncate cc-text-meta text-cc-ink">{el.label}</span>
                <span className="shrink-0 rounded-[4px] border border-cc-line bg-cc-surface-muted px-1 font-cc-mono text-[11px] font-medium text-cc-ink-muted">
                  line {el.lineStart === el.lineEnd ? el.lineStart : `${el.lineStart}–${el.lineEnd}`}
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="m-0 px-4 py-6 cc-text-cell text-cc-ink-muted">The map draws the process on the next page.</p>
      )}
    </section>
  );
}

function Counters({ facts, counters }: { facts: OpeningFacts; counters: ReturnType<typeof countersAt> }) {
  const tiles: Array<{ key: string; label: string; value: number; of?: string; unit?: string; note: string }> = [];
  if (facts.lines !== null && counters.lines !== null) {
    tiles.push({
      key: 'lines',
      label: 'Lines read',
      value: counters.lines,
      of: `of ${fmt(facts.lines)}`,
      note: facts.tables ? `${facts.tables} SAP ${facts.tables === 1 ? 'table' : 'tables'} read or written` : 'the whole program',
    });
  }
  if (facts.elements !== null && counters.elements !== null) {
    tiles.push({
      key: 'process',
      label: 'Process',
      value: counters.elements,
      unit: 'elements',
      note: facts.decisions !== null ? `${facts.decisions} decision ${facts.decisions === 1 ? 'point' : 'points'}` : 'each on its line',
    });
  }
  if (facts.rules !== null && counters.rules !== null) {
    tiles.push({ key: 'rules', label: 'Rules in the code', value: counters.rules, note: 'values the code decides by' });
  }
  if (counters.findings !== null) {
    // The count and its breakdown rise together: the breakdown names only the findings already counted.
    tiles.push({ key: 'findings', label: 'Findings', value: counters.findings, note: counters.findingsBreakdown || 'from the signed run' });
  }
  if (!tiles.length) return null;
  return (
    <dl className="m-0 mt-6 grid grid-cols-2 overflow-hidden rounded-cc-card border border-cc-line bg-cc-surface shadow-cc md:grid-cols-4" data-analyze-opening-counters="">
      {tiles.map((tile, i) => (
        <div
          key={tile.key}
          data-analyze-opening-counter={tile.key}
          data-value={tile.value}
          className={clsx('min-w-0 px-4 py-3', i > 0 && 'md:border-l md:border-cc-line', i % 2 === 1 && 'border-l border-cc-line', i > 1 && 'border-t border-cc-line md:border-t-0')}
        >
          <dt className="cc-text-meta font-medium text-cc-ink-muted">{tile.label}</dt>
          <dd className="m-0 mt-1">
            <span className={clsx('cc-text-figure tabular-nums', tile.value === 0 ? 'text-cc-ink-muted' : 'text-cc-ink')}>{fmt(tile.value)}</span>
            {tile.of ? <span className="ml-2 cc-text-cell text-cc-ink-muted">{tile.of}</span> : null}
            {tile.unit ? <span className="ml-2 cc-text-cell text-cc-ink-muted">{tile.unit}</span> : null}
            <span className="block cc-text-meta font-medium text-cc-ink-muted">{tile.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ViewCards({ score }: { score: number | null }) {
  const cards = [
    { key: 'business', mark: 'B', name: 'Business', q: 'What does it do?', a: 'The process as a map, in plain words, every step with its line.' },
    {
      key: 'it',
      mark: 'IT',
      name: 'IT',
      q: 'How is it built, and what is in its way?',
      a: `${score !== null ? `Score ${score} of 100, every` : 'Every'} deduction and finding beside its code.`,
    },
    { key: 'management', mark: 'M', name: 'Management', q: 'What needs deciding?', a: 'Purpose, risk, an indication and the four options.' },
  ];
  return (
    <ul className="m-0 mt-6 grid list-none gap-3 p-0 md:grid-cols-3" data-analyze-opening-views="">
      {cards.map((c) => (
        <li key={c.key} data-analyze-opening-view={c.key} className="min-w-0 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-3 shadow-cc motion-safe:animate-in motion-safe:fade-in">
          <p className="m-0 flex items-center gap-2 cc-text-h3 text-cc-ink">
            <span aria-hidden={true} className="inline-flex h-6 min-w-6 items-center justify-center rounded-[4px] border border-cc-line px-1 text-[12px] font-bold">
              {c.mark}
            </span>
            {c.name}
          </p>
          <p className="m-0 mt-2 cc-text-cell font-bold text-cc-ink">{c.q}</p>
          <p className="m-0 mt-1 cc-text-cell text-cc-ink-muted">{c.a}</p>
        </li>
      ))}
    </ul>
  );
}

/**
 * What is happening this moment, from the facts only: the line being read, the step just placed, the rule just
 * found, the signature, the piece of the page in work. Never a time and never a model's text.
 */
function nowDetailOf({
  facts,
  counters,
  phase,
  isSigned,
  preparing,
  work,
  workDone,
  steady,
}: {
  facts: OpeningFacts;
  counters: ReturnType<typeof countersAt>;
  phase: OpeningPhase;
  isSigned: boolean;
  preparing: boolean;
  work: readonly PageWorkItem[];
  workDone: number;
  steady: boolean;
}): NowDetail {
  if (phase === 'read') {
    const row = counters.line !== null ? facts.code.find((c) => c.line === counters.line) : undefined;
    const of = facts.lines !== null && counters.lines !== null ? `${fmt(counters.lines)} of ${fmt(facts.lines)} lines read` : undefined;
    return { text: 'Reading the code', mark: row ? `line ${row.line}` : undefined, code: row?.text.trim() || undefined, count: of };
  }
  if (phase === 'process') {
    const el = counters.pathShown > 0 ? facts.path[counters.pathShown - 1] : undefined;
    return {
      text: el ? `Placed on the map: ${el.label}` : 'Rebuilding the process',
      mark: el ? `line ${el.lineStart === el.lineEnd ? el.lineStart : `${el.lineStart}–${el.lineEnd}`}` : undefined,
      count: facts.path.length ? `${counters.pathShown} of ${facts.path.length} on the main path` : undefined,
    };
  }
  if (phase === 'rules') {
    const r = counters.rulesShown > 0 ? facts.ruleChips[counters.rulesShown - 1] : undefined;
    return {
      text: r ? 'Found a rule the code decides by' : 'Looking for the rules in the code',
      mark: r ? `line ${r.line}` : undefined,
      code: r?.label,
      count: counters.rules !== null ? `${fmt(counters.rules)} ${counters.rules === 1 ? 'rule' : 'rules'} so far` : undefined,
    };
  }
  if (phase === 'sign') {
    return isSigned
      ? { text: 'Run signed — every figure on the next page can be checked against it.' }
      : { text: 'Signing the run, so every figure on the next page can be checked against it.' };
  }
  if (preparing) {
    const now = work.find((w) => w.state === 'working');
    return now
      ? { text: `${now.label} — ${now.why}`, ai: now.ai, count: `${workDone} of ${work.length} ready` }
      : { text: 'Putting the last pieces in place', count: `${workDone} of ${work.length} ready` };
  }
  return { text: steady ? 'Everything is in place.' : 'Putting the last pieces in place' };
}

/**
 * One rail through everything the opening waits for (owner, 24.12.2026): a segment per engine phase and one for the
 * page, each filling as its work goes (transform only), the step named above it and the moment's detail beneath.
 */
function ProgressRail({
  steps,
  phase,
  nowStep,
  detail,
  signedAt,
  ready,
}: {
  steps: readonly RailStep[];
  phase: OpeningPhase;
  nowStep: number;
  detail: NowDetail | null;
  signedAt: string | null;
  ready: boolean;
}) {
  const current = steps[nowStep - 1];
  const allDone = steps.every((s) => s.state === 'done');
  return (
    <div data-analyze-opening-progress="" className="mt-6 rounded-cc-card border border-cc-line bg-cc-surface px-4 py-4 shadow-cc sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="m-0 cc-text-h3 text-cc-ink" data-analyze-opening-now-step="">
          {allDone ? 'All done' : current?.label}
        </p>
        {ready ? (
          <p className="m-0 flex flex-wrap items-center gap-2 cc-text-cell text-cc-ink-muted" data-analyze-opening-signed="">
            <span className="inline-flex items-center gap-1 rounded-full bg-cc-success px-2 py-0.5 cc-text-meta text-cc-on-dark">
              <Check size={12} aria-hidden={true} /> Signed
            </span>
            {signedAt ? `run of ${signedAt}` : 'run'}
          </p>
        ) : null}
      </div>
      <ol
        aria-label="What the engine did"
        data-analyze-opening-phases={phase}
        className={clsx('m-0 mt-3 grid list-none gap-2 p-0', steps.length === 5 ? 'grid-cols-5' : 'grid-cols-4')}
      >
        {steps.map((s) => (
          <li key={s.key} data-analyze-opening-phase={s.state} data-analyze-opening-rail={s.key} className="min-w-0">
            <span aria-hidden={true} className="relative block h-2.5 overflow-hidden rounded-full bg-cc-line">
              <span
                className="absolute inset-0 origin-left rounded-full bg-cc-brand motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, s.fill))})` }}
              />
            </span>
            <span
              className={clsx(
                'mt-2 flex min-w-0 items-center gap-1 cc-text-meta font-medium max-sm:sr-only',
                s.state === 'next' ? 'text-cc-ink-muted' : 'text-cc-ink',
              )}
            >
              {s.state === 'done' ? <Check size={12} aria-hidden={true} className="shrink-0 text-cc-success" /> : null}
              <span className="truncate">{s.label}</span>
              <span className="sr-only">{s.state === 'done' ? ', done' : s.state === 'now' ? ', now' : ''}</span>
            </span>
          </li>
        ))}
      </ol>
      {detail ? (
        <div aria-hidden={true} data-analyze-opening-detail="" className="mt-3 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-t border-cc-line pt-3">
          {!allDone ? <Loader2 size={16} aria-hidden={true} className="shrink-0 text-cc-brand-strong motion-safe:animate-spin" /> : <Check size={16} aria-hidden={true} className="shrink-0 text-cc-success" />}
          <span className="min-w-0 cc-text-cell font-medium text-cc-ink">{detail.text}</span>
          {detail.ai ? <FamilyChip kind="ai" /> : null}
          {detail.code ? (
            <span className="max-w-full min-w-0 truncate rounded-[4px] bg-cc-code-bg px-2 py-0.5 font-cc-mono text-[12px] text-cc-code-ink sm:max-w-[28rem]">{detail.code}</span>
          ) : null}
          {detail.mark ? (
            <span className="shrink-0 rounded-[4px] border border-cc-line bg-cc-surface-muted px-1 font-cc-mono text-[11px] font-medium text-cc-ink-muted">{detail.mark}</span>
          ) : null}
          {detail.count ? <span className="cc-text-meta font-medium text-cc-ink-muted tabular-nums min-[700px]:ml-auto">{detail.count}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
