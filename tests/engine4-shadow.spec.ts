import { test, expect } from '@playwright/test';
import { runShadow, categorize } from '../scripts/engine4/shadow';
import { runDamageShadow } from '../scripts/engine4/shadow-damage';
import { compareItems } from '../scripts/engine4/shadow-facets';

/**
 * Engine 4.0 (ADR-125 (3)): the shadow comparison of L0/L1 against the shipping
 * statement reader, over the starter examples and the benchmark learn halves
 * (never the holdout). It shows progress; it is wired into nothing.
 *
 * The floors are the numbers of the first step (14.11.2026); a change that
 * lowers one, or a disagreement no category explains, fails here and is then
 * either fixed or explained in `scripts/engine4/shadow.ts` and
 * `docs/design/engine4.md`.
 */
test('the new statement layer agrees with the shipping one, and every difference is explained', () => {
  const r = runShadow();
  expect(r.files).toBeGreaterThanOrEqual(390);
  expect(r.uncoveredCharacters).toBe(0);
  expect(r.lexErrors).toBe(0);
  expect(r.aligned / r.oldStatements).toBeGreaterThanOrEqual(0.998);
  expect(r.endLineAgree).toBe(r.aligned);
  expect(r.classAgree / r.aligned).toBeGreaterThanOrEqual(0.996);
  expect(r.openerAgree).toBe(r.aligned);
  expect(r.newUnknown).toBe(0);
  const unexplained = Object.keys(r.categories).filter((k) => k.endsWith(':unexplained'));
  expect(unexplained, JSON.stringify(unexplained.map((k) => r.samples[k]), null, 1)).toEqual([]);
  // L2 against readBlocks on the clean corpus: the same blocks, ranges, containers and enclosing chains, and no block flagged.
  const l2 = r.l2;
  expect(l2.oldBlocks).toBeGreaterThanOrEqual(2700);
  expect(l2.newBlocks).toBe(l2.oldBlocks);
  expect(l2.matched).toBe(l2.oldBlocks);
  expect(l2.sameRange).toBe(l2.matched);
  expect([l2.oldUnterminated, l2.newUnclosed]).toEqual([0, 0]);
  // ADR-134 Q9: the three HR cases' `GET peras` blocks are events in L2 (BM-141, BM-146, BM-151);
  // in BM-151 the GET event cuts the START-OF-SELECTION before it, where the shipping reader runs on.
  const getNew = r.categories['l2-container-new-only:get-node-is-an-event'] ?? 0;
  const getRange = r.categories['l2-container-range:get-node-is-an-event'] ?? 0;
  expect([getNew, getRange]).toEqual([3, 1]);
  expect(l2.containersAgree + getRange).toBe(l2.oldContainers);
  expect(l2.newContainers).toBe(l2.oldContainers + getNew);
  expect(l2.enclosingAgree).toBe(r.aligned);
});

/**
 * L2 recovery (docs/design/engine4.md, L2): one closer line deleted at three
 * places per corpus file, read by both engines. The floors are the numbers of
 * 14.11.2026; every outcome that differs from the old engine's has a category.
 */
test('on damaged code the new block layer flags the right block and disturbs less than the shipping one', () => {
  const r = runDamageShadow();
  expect(r.damages).toBeGreaterThanOrEqual(950);
  expect(r.new.victimFlagged).toBeGreaterThanOrEqual(r.damages - 1);
  expect(r.new.victimFlagged).toBeGreaterThanOrEqual(r.old.victimFlagged);
  expect(r.new.falseFlags).toBeLessThanOrEqual(2);
  expect(r.new.collateral).toBeLessThanOrEqual(r.old.collateral);
  expect(r.categories.unexplained, JSON.stringify(r.samples.unexplained, null, 1)).toBeUndefined();
});

test('the categories name what they say', () => {
  expect(categorize('SELECT COUNT(*) INTO :lv FROM vbak ENDEXEC', '[NativeSql/native] SELECT COUNT(*)')).toBe('native-sql-region');
  expect(categorize('DATA(lv) = 1', '[Assignment] DATA ( lv ) = 1')).toBe('inline-declaration-is-an-assignment');
  expect(categorize('check( ls )', '[MethodCall] check ( ls )')).toBe('call-or-assignment-starting-with-a-keyword-name');
  expect(categorize('CLASS a DEFINITION LOCAL FRIENDS b', '[ClassLocalFriends] CLASS a DEFINITION LOCAL FRIENDS b')).toBe('class-interface-not-an-opener');
  expect(categorize('FOO', '[Unknown] FOO')).toBe('unknown-statement');
});

test('QA 3.6.0 (34a84634b77a): the facet shadow keeps how often a key stands on each side', () => {
  const lane = { facet: 'lane' as const, key: 'program|', what: 'program' };
  const c = compareItems([lane, { ...lane }], [lane]);
  expect(c.both).toBe(1);
  expect(c.today.map((x) => x.key)).toEqual(['program|']);
  expect(c.l6).toEqual([]);
  expect(compareItems([lane], [lane, { ...lane }])).toMatchObject({ both: 1, today: [], l6: [lane] });
});
