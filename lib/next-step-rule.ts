/**
 * The one next step of a program (release 3.5.6, owner 03.12.2026: "one next step, the same everywhere"). One rule
 * table, read by every place that names where to go on: the next-step bar of every tool (`lib/journey-next.ts`,
 * `components/NextStepBar.tsx`), the tool row's "Next" tag, the result of the Decide page, Analyze in the Management
 * view, Transformation's and Testing's own way on, and the tiles and rows of My workspace (`lib/workspace-tiles.ts`).
 *
 * | state                                              | action                                      | target                 |
 * |----------------------------------------------------|---------------------------------------------|------------------------|
 * | no source                                          | Upload the code                             | analyze                |
 * | source, no signed run                              | Run the analysis                            | analyze                |
 * | analysis out of date                               | Run the analysis again                      | analyze                |
 * | analysed, no decision                              | Decide: keep, rebuild, move or retire       | redesign#decide        |
 * | an option chosen, not recorded                     | Record the decision                         | redesign#decide        |
 * | decision out of date                               | Decide again (what moved)                   | redesign#decide        |
 * | Keep, Move to SAP standard or Retire confirmed     | none: "Done: {Option} builds nothing"       | link: Open the decision |
 * | Rebuild, no design / design not confirmed          | Write the design / Confirm the design       | design                 |
 * | code missing / not ready or out of date            | Generate the code / Regenerate the code     | transformation         |
 * | documentation missing                              | Write the documentation                     | documentation          |
 * | tests missing / not run / failed                   | Prepare the tests / Run the tests / Review the failed run | testing  |
 * | ready, audit pack not exported                     | Hand over the package                       | delivery               |
 * | exported                                           | none: "Handed over on {date}"               | link: Open Delivery    |
 *
 * Cross-cutting: Economics is never the next step (ADR-145 (5)); no "Step n of 7" (owner decision 03.12.2026: the tool
 * row shows where the reader stands); an invited reader (no `canDecide`) is never offered an owner's action: the
 * decision rows read "Waiting for the owner's decision" with "Read the decision", a tool row "Open {tool}".
 *
 * One exception keeps the way on of projects from before 3.5.4 (preservation register): a Rebuild route signed in
 * Design whose record was never confirmed (`chosen`), with tools already built on it, goes on to the tools instead of
 * back to the decision. It holds for a Rebuild only: a Keep, Move or Retire chosen then and never recorded is recorded,
 * never sent into Design (which builds nothing for it).
 *
 * Pure: no React, no Firestore.
 */

import { DECISION_OPTION_LABELS, type DecisionOption } from './decision-options';
import { formatTextDate } from './format';
import { modelAbsenceReason, modelStageEnabled, type ModelStage, type ModelStageSubject } from './model-stages';
import { economicsPassedOver, phaseActionLabel, PHASES, type PhaseKey, type PhaseState, type RailStep } from './workflow-steps';
import type { RedesignDecision } from './redesign';

/** Which row of the table a program stands at. */
export type NextStepKind =
  | 'upload'
  | 'analyse'
  | 'reanalyse'
  | 'decide'
  | 'record'
  | 'decide-again'
  | 'done-nothing'
  | 'write-design'
  | 'confirm-design'
  | 'design-again'
  | 'generate'
  | 'regenerate'
  | 'write-docs'
  | 'review-docs'
  | 'docs-again'
  | 'prepare-tests'
  | 'run-tests'
  | 'review-failed'
  | 'tests-again'
  | 'hand-over'
  | 'handed-over'
  /** The bar stands on the last open step: nothing follows this page. */
  | 'nothing-after';

/** Where a step leads: the analysis, the decision on the Decide page, or a tool. */
export type NextStepKey = 'analyze' | 'decide' | Exclude<PhaseKey, 'analyze'>;

export interface NextStep {
  kind: NextStepKind;
  key: NextStepKey;
  /** The action's words (a button), or the link's words when `quiet`. */
  label: string;
  /** The route segment under the project (`design`, `redesign#decide`, …), or `null` when there is nothing to open. */
  path: string | null;
  /** One line beside the action, or `null`. Never "Step n of 7". */
  note: string | null;
  /** No action is waiting: a quiet line (`line`) with an optional link, never a button. */
  quiet: boolean;
  /** The quiet line ("Done: Retire builds nothing"), `null` when not quiet. */
  line: string | null;
  /** Worked out for an invited reader: no owner action, only ways to read. */
  reader: boolean;
}

export interface NextStepInput {
  /** `workflowSteps(project)`, Analyze included. */
  steps: readonly RailStep[];
  /** The program decision as the decision route reads it (`decisionOfRead`). */
  decision: RedesignDecision;
  /** Whether code is staged; read from Analyze's state when not given. */
  hasSource?: boolean;
  /** `auditMetadata.auditPackExportedAt`: the package was handed over. */
  exportedAt?: string | null;
  /** False for an invited reader (the decision route's `canDecide`). Absent reads as the owner. */
  canDecide?: boolean;
  /** The account's own model switches (`modelStages`), for the note of a step whose model is off. */
  account?: ModelStageSubject | null;
}

/** The deep link where a design is written: the Business view at its questions (as the Decide result has it). */
export const WRITE_DESIGN_PATH = 'design?view=business#design-questions';

/** The decision on the Decide page. */
export const DECIDE_PATH = 'redesign#decide';

export const DECIDE_LABEL = 'Decide: keep, rebuild, move or retire';
export const DECIDE_NOTE = 'One page: cost, the four options, your answers, one confirmation. Not counted against your runs.';
export const ANALYSIS_NOTE = 'The decision and every tool after it stand on a signed analysis run.';
export const WAITING_FOR_OWNER = 'Waiting for the owner’s decision';
export const READ_THE_DECISION = 'Read the decision';
export const OPEN_THE_DECISION = 'Open the decision';
export const NOTHING_AFTER_LINE = 'Nothing else is open after this page.';

const TOOL_LABEL = Object.fromEntries(PHASES.map((p) => [p.key, p.label])) as Record<PhaseKey, string>;

/** The four tools that build, in the tool order, and the model each one's artefact is written by. */
const BUILD_TOOLS: ReadonlyArray<{ key: 'design' | 'transformation' | 'documentation' | 'testing'; model: ModelStage }> = [
  { key: 'design', model: 'design' },
  { key: 'transformation', model: 'transformation' },
  { key: 'documentation', model: 'documentation' },
  { key: 'testing', model: 'testing' },
];

/** "the evidence", "the costs", or both, from the decision route's `outdated` reasons. */
export function movedWords(moved: readonly string[] | undefined): string {
  const evidence = moved?.includes('evidence') ?? false;
  const cost = moved?.includes('cost') ?? false;
  if (evidence && cost) return 'The evidence and the costs changed since it was confirmed.';
  if (evidence) return 'The evidence changed since it was confirmed.';
  if (cost) return 'The costs changed since it was confirmed.';
  return 'The evidence or the costs changed since it was confirmed.';
}

function step(kind: NextStepKind, key: NextStepKey, label: string, path: string | null, note: string | null, reader: boolean): NextStep {
  return { kind, key, label, path, note, quiet: false, line: null, reader };
}

function quiet(kind: NextStepKind, key: NextStepKey, line: string, label: string, path: string | null, reader: boolean): NextStep {
  return { kind, key, label, path, note: null, quiet: true, line, reader };
}

/** The decision rows: the owner's action, or for a reader the quiet line and the way to read it. */
function decisionRow(kind: 'decide' | 'record' | 'decide-again', label: string, note: string, reader: boolean): NextStep {
  if (reader) return quiet(kind, 'decide', WAITING_FOR_OWNER, READ_THE_DECISION, DECIDE_PATH, true);
  return step(kind, 'decide', label, DECIDE_PATH, note, false);
}

/** The words for a tool row of a Rebuild. */
function toolRow(key: 'design' | 'transformation' | 'documentation' | 'testing', s: RailStep, model: ModelStage, input: NextStepInput, reader: boolean): NextStep {
  const label = TOOL_LABEL[key];
  if (reader) return step(kindOf(key, s), key, `Open ${label}`, key, null, true);
  // A model the account switched off cannot write what is missing: said beside the action, which still opens the tool.
  const blocked = s.state === 'empty' && !modelStageEnabled(input.account ?? null, model) ? modelAbsenceReason('stage-off', model) : null;
  switch (key) {
    case 'design':
      return s.state === 'empty'
        ? step('write-design', key, 'Write the design', WRITE_DESIGN_PATH, blocked, false)
        : s.state === 'stale'
          ? step('design-again', key, phaseActionLabel(s, true), key, null, false)
          : step('confirm-design', key, 'Confirm the design', key, null, false);
    case 'transformation':
      return s.state === 'empty'
        ? step('generate', key, 'Generate the code', key, blocked, false)
        : step('regenerate', key, 'Regenerate the code', key, null, false);
    case 'documentation':
      return step(kindOf(key, s), key, phaseActionLabel(s, true), key, blocked, false);
    case 'testing':
      return step(kindOf(key, s), key, phaseActionLabel(s, true), key, blocked, false);
  }
}

function kindOf(key: 'design' | 'transformation' | 'documentation' | 'testing', s: { state: PhaseState; runFailed?: true }): NextStepKind {
  switch (key) {
    case 'design':
      return s.state === 'empty' ? 'write-design' : s.state === 'stale' ? 'design-again' : 'confirm-design';
    case 'transformation':
      return s.state === 'empty' ? 'generate' : 'regenerate';
    case 'documentation':
      return s.state === 'empty' ? 'write-docs' : s.state === 'stale' ? 'docs-again' : 'review-docs';
    case 'testing':
      if (s.state === 'empty') return 'prepare-tests';
      if (s.state === 'stale') return 'tests-again';
      return s.runFailed ? 'review-failed' : 'run-tests';
  }
}

/**
 * The program's one next step by the table, or `null` while the decision is not read yet (`unknown`): no step that
 * depends on it is named from a guess.
 */
export function oneNextStep(input: NextStepInput): NextStep | null {
  const { steps, decision } = input;
  const reader = input.canDecide === false;
  const byKey = new Map(steps.map((s) => [s.key, s] as const));
  const analyze = byKey.get('analyze');

  // 1. The analysis: every step after it stands on a signed run.
  if (!analyze || analyze.state !== 'done') {
    const hasSource = input.hasSource ?? Boolean(analyze && analyze.state !== 'empty');
    const kind: NextStepKind = !hasSource ? 'upload' : analyze?.state === 'stale' ? 'reanalyse' : 'analyse';
    if (reader) return step(kind, 'analyze', 'Open Analyze', 'analyze', null, true);
    const label = phaseActionLabel({ key: 'analyze', state: analyze?.state ?? 'empty', label: 'Analyze' }, hasSource);
    return step(kind, 'analyze', label, 'analyze', ANALYSIS_NOTE, false);
  }

  // 2. The decision.
  if (decision.stage === 'unknown') return null;
  const option = decision.option;
  if (decision.stage === 'not-decided' || !option) return decisionRow('decide', DECIDE_LABEL, DECIDE_NOTE, reader);
  const named = DECISION_OPTION_LABELS[option as DecisionOption];
  if (decision.stage === 'outdated') return decisionRow('decide-again', 'Decide again', movedWords(decision.moved), reader);
  if (decision.stage === 'chosen') {
    // Legacy only: a Rebuild route signed in Design before 3.5.4 with tools built on it goes on to the tools.
    const legacyRebuild = option === 'rebuild' && economicsPassedOver(steps);
    if (!legacyRebuild) return decisionRow('record', 'Record the decision', `${named} is chosen and not recorded yet.`, reader);
  } else if (option !== 'rebuild') {
    // Confirmed and building nothing: nothing is waiting.
    return quiet('done-nothing', 'decide', `Done: ${named} builds nothing`, OPEN_THE_DECISION, DECIDE_PATH, reader);
  }

  // 3. A Rebuild: the first tool that is not done, in the tool order; Economics is never one of them.
  for (const t of BUILD_TOOLS) {
    const s = byKey.get(t.key);
    if (!s || s.state === 'done') continue;
    return toolRow(t.key, s, t.model, input, reader);
  }

  // 4. Code, documentation and tests ready: the hand-over, then the quiet line.
  const delivery = byKey.get('delivery');
  const exportedOn = delivery?.state === 'done' ? formatTextDate(input.exportedAt ?? null) : null;
  if (exportedOn) return quiet('handed-over', 'delivery', `Handed over on ${exportedOn}`, 'Open Delivery', 'delivery', reader);
  if (reader) return step('hand-over', 'delivery', 'Open Delivery', 'delivery', null, true);
  return step(
    'hand-over',
    'delivery',
    'Hand over the package',
    'delivery',
    'Code, documentation and tests are ready. Delivery exports the package and the signed audit pack.',
    false,
  );
}

/** The quiet line for a bar standing on the last open step. */
export function nothingAfter(reader: boolean): NextStep {
  return quiet('nothing-after', 'delivery', NOTHING_AFTER_LINE, '', null, reader);
}

/**
 * Economics' "Where this goes" (ADR-145 (5)): what follows the cost figures depends on the decision, never "Design,
 * for every option".
 */
export function economicsWhereNext(decision: { option: DecisionOption; confirmed: boolean } | null): string {
  if (!decision) return 'After the decision: a Rebuild goes on to Design, where its design is written. Keep, Move to SAP standard and Retire build nothing.';
  if (decision.option === 'rebuild') {
    return decision.confirmed
      ? 'Rebuild is decided: Design writes its design and checks the plan against the range priced here, saying "outside the priced range" when it leaves it. Your figures do not change by themselves.'
      : 'Rebuild is chosen, not recorded yet: record it in Decide, then Design writes its design against the range priced here.';
  }
  const named = DECISION_OPTION_LABELS[decision.option];
  return decision.confirmed
    ? `${named} is decided and builds nothing: no tool follows. Design shows what it means for this program, if you want to read it.`
    : `${named} is chosen, not recorded yet: record it in Decide. It builds nothing, so no tool follows it.`;
}
