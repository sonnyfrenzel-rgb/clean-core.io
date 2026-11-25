import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildProcessSkeleton, buildProcessSkeletonFrom, skeletonReadFor } from '../lib/abap/process-skeleton';
import { buildProcessFacts } from '../lib/abap/process-facts';
import { ENGINE_READS_360_FROM, engineReads360Apply } from '../lib/abap/engine-reads-360-gate';
import { buildBpmnExportFromSource } from '../lib/bpmn/export';
import { deriveBusinessRules } from '../lib/abap/business-rule-set';
import { attachTo, buildBusinessStatements } from '../lib/abap/business-statement';
import { APP_VERSION } from '../lib/version';
import { engineVersionAtLeast } from '../lib/score-rule';

/**
 * The switch of engine 3.6.0 (`lib/abap/engine-reads-360-gate.ts`, `lib/abap/engine4-process.ts`,
 * `docs/design/engine4-go-live.md`): from that engine version engine 4 draws the process map, below it today's
 * builder does, and every consumer of the skeleton reads either one.
 */

const STARTERS = path.join(__dirname, '..', 'public', 'starter-examples');
const starters = fs.readdirSync(STARTERS).filter((f) => /\.(abap|txt)$/.test(f)).sort();
const read = (f: string) => fs.readFileSync(path.join(STARTERS, f), 'utf8');
const BEFORE = '3.5.1';
const FROM = ENGINE_READS_360_FROM;

test('the gate opens at 3.6.0, never for a missing or older version', () => {
  expect(FROM).toBe('3.6.0');
  expect(engineReads360Apply('3.6.0')).toBe(true);
  expect(engineReads360Apply('v3.6.0')).toBe(true);
  expect(engineReads360Apply('3.7.0')).toBe(true);
  expect(engineReads360Apply('3.5.9')).toBe(false);
  expect(engineReads360Apply('3.5.2')).toBe(false);
  expect(engineReads360Apply('3.5.1')).toBe(false);
  expect(engineReads360Apply('3.5.0')).toBe(false);
  expect(engineReads360Apply(null)).toBe(false);
  expect(engineReads360Apply(undefined)).toBe(false);
});

test('this release does not draw with engine 4 yet: the switch waits for the version bump', () => {
  // When APP_VERSION reaches 3.6.0 this test is deleted with the bump; until then the default build is today's.
  test.skip(engineVersionAtLeast(APP_VERSION, FROM), 'APP_VERSION has reached the gate');
  const src = read('Z_MM_PO_APPROVAL.abap');
  // Today's builder for this release's own engine (3.5.x carries its own gated readings, e.g. the 3.5.2 QA fixes).
  const below = buildProcessSkeleton(src, { engineVersion: APP_VERSION });
  expect(JSON.stringify(buildProcessSkeleton(src))).toBe(JSON.stringify(below));
  expect(JSON.stringify(below)).not.toBe(JSON.stringify(buildProcessSkeleton(src, { engineVersion: FROM })));
});

test.describe('engine 3.6.0 on every starter example', () => {
  for (const f of starters) {
    test(`${f}: anchors stand on today's statements, ids follow today's rule, the graph is whole`, () => {
      const src = read(f);
      const sk = buildProcessSkeleton(src, { engineVersion: FROM });
      const old = buildProcessSkeleton(src, { engineVersion: BEFORE });
      expect(JSON.stringify(sk)).not.toBe(JSON.stringify(old));
      const facts = buildProcessFacts(src);
      const ids = new Set(sk.nodes.map((n) => n.id));
      expect(ids.size).toBe(sk.nodes.length);
      expect(sk.nodes.length).toBeGreaterThan(0);
      for (const n of sk.nodes) {
        expect(n.anchor, n.id).not.toBeNull();
        const s = facts.statements[n.anchor!.statementIndex];
        expect(s, n.id).toBeDefined();
        expect(s.lineStart <= n.anchor!.lineStart && n.anchor!.lineStart <= s.lineEnd, `${n.id} at ${n.anchor!.lineStart}`).toBe(true);
        if (!/-[se]$/.test(n.id)) expect(n.id).toMatch(new RegExp(`^nd-${n.anchor!.statementIndex}-\\d+$`));
      }
      for (const e of sk.edges) expect(ids.has(e.from) && ids.has(e.to), `${e.from} → ${e.to}`).toBe(true);
      for (const g of sk.regions) {
        if (g.entryNodeId) expect(ids.has(g.entryNodeId), g.key).toBe(true);
        if (g.endNodeId) expect(ids.has(g.endNodeId), g.key).toBe(true);
      }
      for (const k of sk.entries) expect(sk.regions.some((g) => g.key === k), k).toBe(true);
      for (const r of sk.luw.registrations) expect(facts.statements[r.statementIndex]?.lineStart, 'LUW registration').toBe(r.lineStart);
      // Labels in today's rule: a node both engines draw on the same statement carries today's words.
      const todayLabel = new Map(old.nodes.filter((n) => n.anchor).map((n) => [`${n.kind}@${n.anchor!.statementIndex}`, n.label]));
      for (const n of sk.nodes) {
        const was = n.anchor ? todayLabel.get(`${n.kind}@${n.anchor.statementIndex}`) : undefined;
        if (was !== undefined) expect(n.label, n.id).toBe(was);
        // Engine 4's own spelling of a component (`sy - subrc`) never reaches a label.
        expect(n.label, n.id).not.toMatch(/\w - \w/);
      }
    });

    test(`${f}: the Business view's map, the rules and the business statements read engine 4`, () => {
      const src = read(f);
      const plain = buildBpmnExportFromSource(src, { processName: 'P', sourceFileName: f, exporterVersion: FROM, names: 'plain', source: src });
      expect(plain.xml).toContain('<bpmn:process');
      const technical = buildBpmnExportFromSource(src, { processName: 'P', sourceFileName: f, exporterVersion: FROM, names: 'technical', source: src });
      expect(technical.xml).toContain('<bpmn:process');
      // The rules are read off the facts; the map they hang on is engine 4's.
      expect(deriveBusinessRules(src, FROM).rules.length).toBe(deriveBusinessRules(src, BEFORE).rules.length);
      const sk = buildProcessSkeleton(src, { engineVersion: FROM });
      const statements = buildBusinessStatements(src, { engineVersion: FROM });
      expect(attachTo(sk.nodes, statements).size).toBeGreaterThan(0);
    });
  }
});

test('a skeleton of one engine is rebuilt for the other, across the gate both ways', () => {
  const src = read('Z_SD_FREIGHT_RATE_CHECK.abap');
  const facts = buildProcessFacts(src);
  const old = buildProcessSkeletonFrom(facts, { engineVersion: BEFORE });
  const now = skeletonReadFor(old, facts, FROM);
  expect(now).not.toBe(old);
  expect(JSON.stringify(now)).toBe(JSON.stringify(buildProcessSkeleton(src, { engineVersion: FROM })));
  expect(skeletonReadFor(now, facts, FROM)).toBe(now);
  expect(JSON.stringify(skeletonReadFor(now, facts, BEFORE))).toBe(JSON.stringify(old));
});

test('facts that do not know their source cannot draw an engine 3.6.0 map', () => {
  const facts = { ...buildProcessFacts(read('Z_SALES_ORDER_CREATOR.txt')) };
  expect(() => buildProcessSkeletonFrom(facts, { engineVersion: FROM })).toThrow(/buildProcessFacts/);
  expect(() => buildProcessSkeletonFrom(facts, { engineVersion: BEFORE })).not.toThrow();
});

test('an include that is also an object of its own is drawn once, in the rows of the joined source', () => {
  const src = [
    'REPORT zmain.',
    'START-OF-SELECTION.',
    '  PERFORM run.',
    'FORM run.',
    '  SELECT * FROM mara INTO TABLE @DATA(lt) UP TO 5 ROWS.',
    'ENDFORM.',
    '*INCLUDE zcl_helper.',
    '*>>> Clean-Core.io: include ZCL_HELPER · zcl_helper.clas.abap',
    'CLASS zcl_helper DEFINITION PUBLIC.',
    '  PUBLIC SECTION.',
    '    METHODS go.',
    'ENDCLASS.',
    'CLASS zcl_helper IMPLEMENTATION.',
    '  METHOD go.',
    "    UPDATE mara SET mstae = 'X' WHERE matnr = '1'.",
    '  ENDMETHOD.',
    'ENDCLASS.',
    '*<<< Clean-Core.io: end of include ZCL_HELPER',
    '',
  ].join('\n');
  const sk = buildProcessSkeleton(src, { engineVersion: FROM });
  const writes = sk.nodes.filter((n) => n.kind === 'write');
  expect(writes).toHaveLength(1);
  expect(writes[0].anchor!.lineStart).toBe(15);
  expect(sk.nodes.find((n) => n.kind === 'read')!.anchor!.lineStart).toBe(5);
});

test('a chain of PERFORMs deeper than the floor is drawn and noted, not a stack overflow', () => {
  const lines = ['REPORT z_deep.', 'START-OF-SELECTION.', '  PERFORM step_0001.'];
  const depth = 1200;
  for (let i = 1; i <= depth; i++) {
    const n = String(i).padStart(4, '0');
    lines.push(`FORM step_${n}.`, `  IF gv_amount > ${1000 + i}.`, '    WRITE / gv_amount.', '  ENDIF.');
    if (i < depth) lines.push(`  PERFORM step_${String(i + 1).padStart(4, '0')}.`);
    lines.push('ENDFORM.');
  }
  const sk = buildProcessSkeleton(lines.join('\n'), { engineVersion: FROM });
  const cut = sk.notes.filter((n) => n.reason === 'expansion-depth-reached');
  expect(cut).toHaveLength(1);
  expect(cut[0].detail).toContain('200 calls deep');
});
