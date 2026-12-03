/**
 * The one next step of the journey on every tool (journey review 26.11.2026, M2; release 3.5.6). Every tool's bar and
 * the tool row's "Next" tag read it, worked out by the one rule table (`lib/next-step-rule.ts`) that the Decide page,
 * Analyze in the Management view and My workspace read too, so no two places can name different steps.
 *
 * What this module adds to the table is the page the reader stands on: the bar never points to it. Standing on the
 * step, the bar says what comes *after this page*; when nothing does, a quiet line says so.
 *
 * Pure: no React, no Firestore. The decision comes from the decision route as `useProgramDecision` reads it.
 */

import { optionOfArchitecture } from './decision-options';
import { outdatedReasonsOfAnswer } from './decision-cost';
import type { DecisionRead } from './management-overview';
import type { RedesignDecision } from './redesign';
import { nothingAfter, oneNextStep, type NextStep, type NextStepInput } from './next-step-rule';
import type { PhaseKey } from './workflow-steps';

/** The decision in Decide's words, from the decision route's answer — the same reading `useProgramDecision` makes. */
export function decisionOfRead(read: DecisionRead | null, loading: boolean): RedesignDecision {
  if (loading) return { stage: 'unknown', option: null, indicated: null };
  if (!read) return { stage: 'not-decided', option: null, indicated: null };
  const confirmed = read.stored && read.stored.status === 'confirmed' ? read.stored : null;
  const record = confirmed ?? read.draft;
  const optionRev = record?.bindings.find((b) => b.key === 'option')?.revision ?? null;
  const option = optionOfArchitecture(optionRev === null ? null : optionRev.split(' · ')[0]);
  if (!option) return { stage: 'not-decided', option: null, indicated: null };
  if (confirmed) {
    const moved = outdatedReasonsOfAnswer(read);
    return moved.length > 0 ? { stage: 'outdated', option, indicated: null, moved } : { stage: 'confirmed', option, indicated: null };
  }
  return { stage: 'chosen', option, indicated: null };
}

export interface JourneyNext {
  /** The program's next step by the table, or `null` while the decision is not read. */
  next: NextStep | null;
  /**
   * The reader already stands on that step: what comes after this page (the table worked out with this step taken),
   * or a quiet "nothing else is open" line. `null` when the reader stands elsewhere.
   */
  after: NextStep | null;
}

/** What the bar shows: the step after this page when the reader stands on the next one, else the next one. */
export function shownStep(way: JourneyNext | null): NextStep | null {
  return way ? way.after ?? way.next : null;
}

/**
 * The next step for a reader standing on `here` (a tool, `redesign` for the Decide page, or `null`). The demo passes
 * its reading as signed, as its Decide page does.
 */
export function journeyNext(input: NextStepInput, here: PhaseKey | 'redesign' | null): JourneyNext {
  const next = oneNextStep(input);
  // A quiet line keeps its words on its own page, but not a link to the page the reader is on.
  if (next && next.quiet && here !== null && next.path !== null && next.path.split(/[?#]/)[0] === here) return { next: { ...next, path: null }, after: null };
  if (!next || next.quiet || here === null || here === 'redesign' || next.key !== here) return { next, after: null };
  // Standing on the step: the step after it, as if this one were taken. The hand-over is the last one there is.
  if (here === 'delivery') return { next, after: nothingAfter(next.reader) };
  const taken = input.steps.map((s) => (s.key === here ? { ...s, state: 'done' as const, done: true } : s));
  const following = oneNextStep({ ...input, steps: taken });
  return { next, after: following && following.key !== here ? following : nothingAfter(next.reader) };
}
