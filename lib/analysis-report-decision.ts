/**
 * The decision's state and the one next step, as the analysis report v2 restates them (mockup
 * `docs/roadmap/analysis-handover-v2-mockup.html`, the summary's decision box and chapter 7). Both come from the
 * rules the rest of the product reads — `decisionOfRead` (`lib/journey-next.ts`) and `oneNextStep`
 * (`lib/next-step-rule.ts`) — and are only put into words here: the report never takes a decision, and it names where
 * a step is taken ("Clean-Core.io › Decide"), never the project's address (owner, 13.12.2026, Q6).
 *
 * Pure: no React, no fetch.
 */
import { DECISION_OPTION_LABELS, type DecisionOption } from '@/lib/decision-options';
import type { NextStep } from '@/lib/next-step-rule';
import type { RedesignDecision } from '@/lib/redesign';
import { PHASES } from '@/lib/workflow-steps';
import type { HandoverDecisionState, HandoverNextStep } from '@/lib/analysis-handover';

/** The decision record's state for the report; null while it is not read (`unknown`). */
export function handoverDecisionOf(decision: RedesignDecision | null): HandoverDecisionState | null {
  if (!decision || decision.stage === 'unknown') return null;
  const option = decision.option ? DECISION_OPTION_LABELS[decision.option as DecisionOption] ?? null : null;
  if (decision.stage === 'not-decided' || !option) return { stage: 'not-decided', option: null };
  return { stage: decision.stage === 'outdated' ? 'outdated' : decision.stage === 'confirmed' ? 'confirmed' : 'chosen', option };
}

const PLACE: Readonly<Record<string, string>> = Object.freeze({
  ...Object.fromEntries(PHASES.map((p) => [p.key, p.label])),
  decide: 'Decide',
});

/** The one next step in words, with the place it is taken — never a path. Null while it cannot be worked out. */
export function handoverNextStepOf(step: NextStep | null): HandoverNextStep | null {
  if (!step) return null;
  const place = PLACE[step.key] ?? 'Analyze';
  const decision = step.key === 'decide';
  if (step.quiet) return { label: step.line ?? step.label, place, note: null, quiet: true, decision };
  return { label: step.label, place, note: step.note, quiet: false, decision };
}
