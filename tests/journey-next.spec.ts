import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { decisionOfRead, journeyNext, shownStep } from '../lib/journey-next';
import { economicsWhereNext, oneNextStep, WRITE_DESIGN_PATH, type NextStepInput } from '../lib/next-step-rule';
import type { DecisionRead } from '../lib/management-overview';
import type { RedesignDecision } from '../lib/redesign';
import { ECONOMICS_NOTHING_STORED, PHASES, type PhaseKey, type PhaseState, type RailStep } from '../lib/workflow-steps';

/**
 * The one next step (journey review 26.11.2026, M2; release 3.5.6, owner 03.12.2026: "one next step, the same
 * everywhere"): one rule table (`lib/next-step-rule.ts`), every row of it, the reader's rows, the quiet lines, and the
 * bar that never points to the page it stands on. Server-free.
 */
const ROOT = path.resolve(__dirname, '..');
const code = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
/** The source without its comments: what the page can show. */
const shipped = (rel: string) => code(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

type Raw = PhaseState | [PhaseState, string] | [PhaseState, string, { runFailed: true }];
function rail(states: Partial<Record<PhaseKey, Raw>>): RailStep[] {
  return PHASES.map((p) => {
    const raw = states[p.key] ?? 'empty';
    const [state, badge, extra] = Array.isArray(raw) ? raw : [raw, '', {}];
    return { n: p.n, key: p.key, label: p.label, path: p.key, state, done: state === 'done', proven: false, mock: false, verifiedOutside: null, badge: badge ?? '', detail: '', ...(extra ?? {}) } as RailStep;
  });
}
const D = (stage: RedesignDecision['stage'], option: RedesignDecision['option'] = null, moved?: RedesignDecision['moved']): RedesignDecision => ({
  stage,
  option,
  indicated: null,
  ...(moved ? { moved } : {}),
});
const none = D('not-decided');
const rebuild = D('confirmed', 'rebuild');
const NP: Raw = ['partial', ECONOMICS_NOTHING_STORED];
const ready = rail({ analyze: 'done', tco: NP, design: 'done', transformation: 'done', documentation: 'done', testing: 'done', delivery: 'done' });
const at = (input: Partial<NextStepInput> & Pick<NextStepInput, 'steps' | 'decision'>) => oneNextStep(input);
const TOOLS: PhaseKey[] = ['tco', 'design', 'transformation', 'documentation', 'testing', 'delivery'];

test.describe('the rule table, row by row', () => {
  test('the analysis: upload, run, run again — every tool after it stands on a signed run', () => {
    expect(at({ steps: rail({}), decision: none, hasSource: false })).toMatchObject({ kind: 'upload', label: 'Upload the code', path: 'analyze', quiet: false });
    expect(at({ steps: rail({ analyze: 'partial' }), decision: none })).toMatchObject({ kind: 'analyse', label: 'Run the analysis', path: 'analyze' });
    expect(at({ steps: rail({ analyze: 'stale', design: 'stale' }), decision: rebuild })).toMatchObject({ kind: 'reanalyse', label: 'Run the analysis again' });
    // Without `hasSource`, an empty Analyze is read as no code.
    expect(at({ steps: rail({}), decision: none })?.kind).toBe('upload');
  });

  test('the decision: decide, record a chosen option, decide again naming what moved', () => {
    const steps = rail({ analyze: 'done', tco: NP });
    expect(at({ steps, decision: none })).toMatchObject({ kind: 'decide', key: 'decide', label: 'Decide: keep, rebuild, move or retire', path: 'redesign#decide' });
    expect(at({ steps, decision: D('chosen', 'retire') })).toMatchObject({ kind: 'record', label: 'Record the decision', path: 'redesign#decide', note: 'Retire is chosen and not recorded yet.' });
    expect(at({ steps, decision: D('chosen', 'rebuild') })).toMatchObject({ kind: 'record' });
    expect(at({ steps, decision: D('outdated', 'keep', ['cost']) })).toMatchObject({ kind: 'decide-again', label: 'Decide again', note: 'The costs changed since it was confirmed.' });
    expect(at({ steps, decision: D('outdated', 'rebuild', ['evidence', 'cost']) })?.note).toBe('The evidence and the costs changed since it was confirmed.');
    // Not read yet: no step that depends on the decision is named.
    expect(at({ steps, decision: D('unknown') })).toBeNull();
  });

  for (const [option, named] of [['keep', 'Keep'], ['standard', 'Move to SAP standard'], ['retire', 'Retire']] as const) {
    test(`a confirmed ${named} builds nothing: a quiet done line and the way to the decision, never a button`, () => {
      const s = at({ steps: rail({ analyze: 'done', tco: 'done' }), decision: D('confirmed', option) });
      expect(s).toMatchObject({ kind: 'done-nothing', quiet: true, line: `Done: ${named} builds nothing`, label: 'Open the decision', path: 'redesign#decide' });
      // Also with work built ahead of it: nothing is waiting.
      expect(at({ steps: rail({ analyze: 'done', design: 'done', transformation: 'done' }), decision: D('confirmed', option) })?.kind).toBe('done-nothing');
    });
  }

  test('a Rebuild: write, confirm, generate, regenerate, document, test, review the failed run — in the tool order', () => {
    const base = { analyze: 'done', tco: NP } as const;
    expect(at({ steps: rail(base), decision: rebuild })).toMatchObject({ kind: 'write-design', label: 'Write the design', path: WRITE_DESIGN_PATH });
    expect(WRITE_DESIGN_PATH).toBe('design?view=business#design-questions');
    expect(at({ steps: rail({ ...base, design: 'partial' }), decision: rebuild })).toMatchObject({ kind: 'confirm-design', label: 'Confirm the design', path: 'design' });
    expect(at({ steps: rail({ ...base, design: 'done' }), decision: rebuild })).toMatchObject({ kind: 'generate', label: 'Generate the code', path: 'transformation' });
    expect(at({ steps: rail({ ...base, design: 'done', transformation: 'partial' }), decision: rebuild })).toMatchObject({ kind: 'regenerate', label: 'Regenerate the code' });
    expect(at({ steps: rail({ ...base, design: 'done', transformation: 'stale' }), decision: rebuild })).toMatchObject({ kind: 'regenerate' });
    const coded = { ...base, design: 'done', transformation: 'done' } as const;
    expect(at({ steps: rail(coded), decision: rebuild })).toMatchObject({ kind: 'write-docs', label: 'Write the documentation', path: 'documentation' });
    // Tests passed, documentation missing: the documentation, not "nothing open".
    expect(at({ steps: rail({ ...coded, testing: 'done' }), decision: rebuild })?.kind).toBe('write-docs');
    const documented = { ...coded, documentation: 'done' } as const;
    expect(at({ steps: rail(documented), decision: rebuild })).toMatchObject({ kind: 'prepare-tests', label: 'Prepare the tests', path: 'testing' });
    expect(at({ steps: rail({ ...documented, testing: ['partial', 'Test draft'] }), decision: rebuild })).toMatchObject({ kind: 'run-tests', label: 'Run the tests' });
    expect(at({ steps: rail({ ...documented, testing: ['partial', 'Run failed', { runFailed: true }] }), decision: rebuild })).toMatchObject({
      kind: 'review-failed',
      label: 'Review the failed run',
    });
  });

  test('ready: hand over the package; exported: a quiet "Handed over on" line', () => {
    expect(at({ steps: ready, decision: rebuild })).toMatchObject({ kind: 'hand-over', label: 'Hand over the package', path: 'delivery', quiet: false });
    expect(at({ steps: ready, decision: rebuild, exportedAt: '2026-12-01T10:00:00.000Z' })).toMatchObject({
      kind: 'handed-over',
      quiet: true,
      line: 'Handed over on 1 Dec 2026',
      label: 'Open Delivery',
    });
  });

  test('the legacy skip of the decision holds for a Rebuild only (a Keep chosen before 3.5.4 with a design built is recorded, never sent to Design)', () => {
    const built = rail({ analyze: 'done', tco: NP, design: 'done', transformation: 'done' });
    // A Rebuild route signed in Design before 3.5.4, never confirmed, with code on it: on to the tools.
    expect(at({ steps: built, decision: D('chosen', 'rebuild') })?.kind).toBe('write-docs');
    expect(at({ steps: rail({ analyze: 'done', tco: NP, design: 'partial' }), decision: D('chosen', 'rebuild') })?.kind).toBe('confirm-design');
    // Keep, Move or Retire chosen then, with a design built ahead: record the decision, on every tool, Design included.
    for (const option of ['keep', 'standard', 'retire'] as const) {
      const steps = rail({ analyze: 'done', tco: NP, design: 'partial' });
      for (const here of TOOLS) {
        const shown = shownStep(journeyNext({ steps, decision: D('chosen', option) }, here));
        expect(shown, `${option} on ${here}`).toMatchObject({ kind: 'record', path: 'redesign#decide' });
      }
    }
    // Nothing built past Economics: a chosen Rebuild is recorded too.
    expect(at({ steps: rail({ analyze: 'done' }), decision: D('chosen', 'rebuild') })?.kind).toBe('record');
  });

  test('a model switched off for the account is named beside the action, which still opens the tool', () => {
    const s = at({ steps: rail({ analyze: 'done', tco: NP }), decision: rebuild, account: { modelStages: { design: false } } });
    expect(s).toMatchObject({ kind: 'write-design' });
    expect(s?.note).toContain('switched off');
  });
});

test.describe('an invited reader is never offered the owner action', () => {
  const reader = { canDecide: false };
  test('decision rows: waiting for the owner, and the way to read the decision', () => {
    for (const decision of [none, D('chosen', 'keep'), D('outdated', 'rebuild')]) {
      expect(at({ steps: rail({ analyze: 'done' }), decision, ...reader })).toMatchObject({
        key: 'decide',
        quiet: true,
        line: 'Waiting for the owner’s decision',
        label: 'Read the decision',
        path: 'redesign#decide',
        reader: true,
      });
    }
  });

  test('tool rows: "Open X", never generate or write; the analysis and the hand-over too', () => {
    expect(at({ steps: rail({ analyze: 'done', design: 'done' }), decision: rebuild, ...reader })).toMatchObject({ label: 'Open Transformation', path: 'transformation', note: null, quiet: false });
    expect(at({ steps: rail({ analyze: 'done' }), decision: rebuild, ...reader })).toMatchObject({ label: 'Open Design', path: 'design' });
    expect(at({ steps: rail({ analyze: 'partial' }), decision: none, ...reader })).toMatchObject({ label: 'Open Analyze' });
    expect(at({ steps: ready, decision: rebuild, ...reader })).toMatchObject({ label: 'Open Delivery' });
    expect(at({ steps: rail({ analyze: 'done' }), decision: D('confirmed', 'retire'), ...reader })).toMatchObject({ quiet: true, line: 'Done: Retire builds nothing' });
  });
});

test.describe('the bar on each tool', () => {
  const cases: Array<[string, RailStep[], RedesignDecision]> = [
    ['no decision', rail({ analyze: 'done', tco: NP }), none],
    ['write the design', rail({ analyze: 'done', tco: NP }), rebuild],
    ['generate', rail({ analyze: 'done', tco: NP, design: 'done' }), rebuild],
    ['documentation', rail({ analyze: 'done', tco: NP, design: 'done', transformation: 'done' }), rebuild],
    ['tests', rail({ analyze: 'done', tco: NP, design: 'done', transformation: 'done', documentation: 'done' }), rebuild],
    ['hand over', ready, rebuild],
    ['retire', rail({ analyze: 'done', tco: NP }), D('confirmed', 'retire')],
  ];
  for (const [name, steps, decision] of cases) {
    test(`${name}: on every tool there is a bar, it never points to its own page, never to Economics, never "Step n of 7"`, () => {
      for (const here of TOOLS) {
        const way = journeyNext({ steps, decision }, here);
        const shown = shownStep(way);
        expect(shown, `${name} on ${here}`).not.toBeNull();
        if (shown?.path) expect(shown.path.split(/[?#]/)[0], `${name} on ${here}`).not.toBe(here);
        expect(shown?.path ?? '').not.toMatch(/^tco/);
        expect(`${shown?.label} ${shown?.note ?? ''} ${shown?.line ?? ''}`).not.toMatch(/Step \d of 7/);
      }
    });
  }

  test('standing on the next step: what comes after this page, and a quiet line when nothing does', () => {
    const onDesign = journeyNext({ steps: rail({ analyze: 'done', tco: NP }), decision: rebuild }, 'design');
    expect(onDesign.next?.kind).toBe('write-design');
    expect(onDesign.after).toMatchObject({ kind: 'generate', path: 'transformation', label: 'Generate the code' });
    const onDelivery = journeyNext({ steps: ready, decision: rebuild }, 'delivery');
    expect(onDelivery.next?.kind).toBe('hand-over');
    expect(onDelivery.after).toMatchObject({ kind: 'nothing-after', quiet: true, path: null, line: 'Nothing else is open after this page.' });
    // A quiet line on its own page keeps its words, not a link to itself.
    const exported = journeyNext({ steps: ready, decision: rebuild, exportedAt: '2026-12-01T10:00:00.000Z' }, 'delivery');
    expect(exported.next).toMatchObject({ kind: 'handed-over', path: null });
    // Economics is never the next step, so the bar there always names the step.
    expect(journeyNext({ steps: rail({ analyze: 'done', tco: 'done' }), decision: none }, 'tco')).toMatchObject({ next: { kind: 'decide' }, after: null });
  });
});

test('the decision as Decide reads it: confirmed, outdated with what moved, chosen, or none', () => {
  const binding = (rev: string | null) => ({ bindings: [{ key: 'option', revision: rev }] });
  const read = (over: Partial<DecisionRead>): DecisionRead => ({ draft: binding('rap · x') as never, stored: null, ...over }) as DecisionRead;
  expect(decisionOfRead(null, true).stage).toBe('unknown');
  expect(decisionOfRead(read({ draft: binding(null) as never }), false).stage).toBe('not-decided');
  expect(decisionOfRead(read({}), false)).toMatchObject({ stage: 'chosen', option: 'rebuild' });
  expect(decisionOfRead(read({ stored: { ...binding('retire'), status: 'confirmed' } as never }), false)).toMatchObject({ stage: 'confirmed', option: 'retire' });
  expect(decisionOfRead(read({ stored: { ...binding('keep'), status: 'confirmed' } as never, outdated: ['cost'] }), false)).toMatchObject({
    stage: 'outdated',
    option: 'keep',
    moved: ['cost'],
  });
});

test('Economics says where it goes by the decision, never "Design, for every option"', () => {
  expect(economicsWhereNext(null)).toContain('a Rebuild goes on to Design');
  expect(economicsWhereNext({ option: 'rebuild', confirmed: true })).toContain('Design writes its design');
  expect(economicsWhereNext({ option: 'retire', confirmed: true })).toContain('builds nothing: no tool follows');
  expect(economicsWhereNext({ option: 'keep', confirmed: false })).toContain('record it in Decide');
  const page = shipped('components/tco/EconomicsObjectPage.tsx');
  expect(page).not.toContain('Next tool: Design');
  expect(page).toContain('{props.whereNext}');
});

test('one source for the bar, the tool row and the pages: the header works it out once and hands it to both', () => {
  const header = code('components/StageHeader.tsx');
  expect(header).toContain('const journey = useJourneyNext({');
  expect(header).toContain('<NextStepBar way={journey} base={toolBase} />');
  expect(header).toContain('journeyNextKey={journeyNextKey}');
  // The decision next tags the "Decide ›" group; a quiet step tags nothing.
  expect(header).toContain('const waiting = journey?.next && !journey.next.quiet ? journey.next : null;');
  expect(header).toContain('next: decideNext && !onRedesign');
  // Not on Decide, which is the step itself; never before the project is read (walk-through, finding 2).
  expect(header).toContain("tools && toolCurrent && toolCurrent !== 'analyze' && !onRedesign && toolBase ? <NextStepBar");
  expect(header).toContain('loaded: demo || Boolean(project),');
  const bar = code('components/NextStepBar.tsx');
  expect(bar.match(/<CcLinkButton\b/g)?.length).toBe(1);
  expect(bar).toContain('if (!way) return null;');
  expect(shipped('components/NextStepBar.tsx')).not.toMatch(/Step \$\{|of 7/);
  const hook = code('hooks/useJourneyNext.ts');
  expect(hook).toContain("if (!demo && hasRun && (!own || own.state === 'failed')) return null;");
  // The read is bound to the project and to the account it was made for (QA review of e00af4745556).
  expect(hook).toContain('const own = ownDecisionRead(read, projectId, getAuthIfStarted()?.currentUser?.uid ?? null);');
  // A switch of account in the tab (the profile changes) reads the decision again, for the new account.
  expect(hook).toContain('}, [demo, projectId, loaded, hasRun, profile]);');
  expect(hook).toContain('own?.value?.canDecide === true');
  const row = code('components/workspace/ToolBar.tsx');
  expect(row).toContain('journeyNextKey === undefined ? shownNext : nextTagShown(tools, journeyNextKey, progress.laterToolOpened) ? journeyNextKey : null;');
  expect(row).toContain('data-stage-tools-group-next=');
  // The pages that used to build their own "next" read the shared one.
  for (const rel of ['app/(app)/project/[projectId]/transformation/page.tsx', 'app/(app)/project/[projectId]/testing/page.tsx']) {
    const src = code(rel);
    expect(src, rel).toContain('useJourneyNext(');
    expect(src, rel).not.toContain('Go to Delivery');
    expect(src, rel).not.toMatch(/Continue in \{nextTool/);
  }
  for (const rel of ['components/redesign/RedesignPage.tsx', 'components/analyze/AnalyzeManagement.tsx', 'lib/workspace-tiles.ts']) {
    expect(code(rel), rel).toContain('oneNextStep(');
  }
  expect(code('lib/workspace-tiles.ts')).not.toContain('nextPhaseKey');
});
