import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { guardCaseAnswer, type CaseFact } from '../lib/case-answer';
import { heldRead, programReadKey } from '../lib/management-overview';
import { buildProcessSkeleton } from '../lib/abap/process-skeleton';
import { buildExportModel } from '../lib/bpmn/model';
import { layoutModel } from '../lib/bpmn/layout';
import { ROUTING_BUDGET } from '../lib/bpmn/router';
import { readExample } from './helpers/starter-example-files';

const ROOT = path.resolve(__dirname, '..');

/**
 * Findings of the QA full review of release v3.5.8 (a715901aafed), server-free.
 */

test.describe('a refusal is a refusal only when it states nothing else (48309f783b20)', () => {
  const facts: CaseFact[] = [
    { id: 'a', kind: 'element', title: 'Show the report', detail: 'WRITE / gv_title', anchor: 'L2' },
  ];

  test('a reason given inside the refusal is read as a claim of its own', () => {
    for (const text of [
      'The evidence does not answer this because the program calls Z_OTHER_MODULE [L2]. It displays the report [L2].',
      'The evidence does not answer this, since the program calls Z_OTHER_MODULE [L2]. It displays the report [L2].',
      'The evidence does not answer this, the program calls Z_OTHER_MODULE [L2]. It displays the report [L2].',
    ]) {
      const g = guardCaseAnswer(text, facts);
      expect(g.sentences[0].verdict, text).toBe('unsupported');
      expect(g.sentences[0].missing, text).toContain('Z_OTHER_MODULE');
      expect(g.outcome).toBe('shown');
      if (g.outcome === 'shown') expect(g.text, text).not.toContain('Z_OTHER_MODULE');
    }
  });

  test('a reason without a name of the code is read as a claim too, and dropped without an anchor', () => {
    const g = guardCaseAnswer('The evidence does not answer this because it deletes every customer record. It displays the report [L2].', facts);
    expect(g.sentences[0].verdict).toBe('unanchored');
    expect(g.outcome).toBe('shown');
    if (g.outcome === 'shown') expect(g.text).not.toContain('customer record');
  });

  test('a refusal that names what its anchor holds, or nothing at all, stays a decline or an anchored claim', () => {
    const plain = guardCaseAnswer('The facts do not say who calls the report [L2].', facts);
    expect(plain.sentences[0].verdict).toBe('declined');
    const named = guardCaseAnswer('The evidence does not say when GV_TITLE is filled [L2].', facts);
    expect(named.sentences[0].verdict).toBe('anchored');
  });
});

test.describe('the program decision shows only what was read for this project and its active run (96a9315e60cd)', () => {
  const ready = { state: 'ready' as const, value: 'A' };

  test('a read held for another project or another run is not shown; the same pair and revision is', () => {
    const forA = { key: programReadKey('pA', 'run1'), rev: 0, value: ready };
    expect(heldRead(forA, programReadKey('pA', 'run1'), 0)).toEqual(ready);
    expect(heldRead(forA, programReadKey('pB', 'run1'), 0)).toEqual({ state: 'loading' });
    expect(heldRead(forA, programReadKey('pA', 'run2'), 0)).toEqual({ state: 'loading' });
    expect(heldRead(forA, programReadKey('pA', 'run1'), 1)).toEqual({ state: 'loading' });
    // No id can be read as another pair by joining.
    expect(programReadKey('p1', '23')).not.toBe(programReadKey('p12', '3'));
  });

  test('the hook keys both reads by the pair and reads again when it changes', () => {
    const src = fs.readFileSync(path.join(ROOT, 'hooks/useProgramDecision.ts'), 'utf8');
    expect(src).toContain('programReadKey(projectId, project?.activeRunId)');
    expect(src).toContain('setFindings({ key,');
    expect(src).toContain('setHeld({ key,');
    expect(src).toContain('}, [projectId, hasRun, key]);');
    expect(src).toContain('}, [projectId, hasRun, revision, key]);');
    expect(src).toContain('heldRead(findings, key, 0)');
    expect(src).toContain('heldRead(held, key, revision)');
  });
});

test.describe('the routing work of one drawing is bounded (0ee76ab376fa)', () => {
  const SOURCE = readExample('ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap');
  const drawn = (budget?: number) => {
    const model = buildExportModel(buildProcessSkeleton(SOURCE));
    const layout = layoutModel(model, budget === undefined ? {} : { routingBudget: budget });
    const flows = model.containers.flatMap((c) => c.flows.map((f) => ({ plane: c.id, id: f.id })));
    return { layout, flows };
  };

  test('a spent budget leaves no flow without a line: what was not routed is drawn and counted', () => {
    const { layout, flows } = drawn(2_000);
    const unrouted = [...layout.planes.values()].reduce((n, p) => n + (p.unrouted?.length ?? 0), 0);
    expect(unrouted, 'the small budget is spent on this drawing').toBeGreaterThan(0);
    for (const f of flows) expect(layout.planes.get(f.plane)?.edges.has(f.id), f.id).toBe(true);
  });

  test('the default budget changes nothing for the shipped examples', () => {
    expect(ROUTING_BUDGET).toBeGreaterThan(7_600_000 * 4);
    const unbounded = drawn(Number.POSITIVE_INFINITY).layout;
    const bounded = drawn().layout;
    const edges = (l: typeof bounded) => JSON.stringify([...l.planes].map(([id, p]) => [id, [...p.edges]]));
    expect(edges(bounded)).toBe(edges(unbounded));
  });
});
