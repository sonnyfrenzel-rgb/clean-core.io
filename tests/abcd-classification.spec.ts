/**
 * F-05: unit coverage for the A/B/C/D + Unknown clean-core readiness derivation.
 * Pure-function tests (no page/server) — asserts the derivation is honest:
 * missing evidence yields Unknown (not a guessed grade), and objects roll up to
 * their worst finding.
 */
import { test, expect } from '@playwright/test';
import {
  gradeFromCoupling,
  gradeFromInventory,
  gradeFromCatalogState,
  gradeFromSapStates,
  gradeFromSapStatesForUse,
  gradeKey,
  objectUseFromAccess,
  isCustomerObject,
  gradeDistribution,
  worstGrade,
  ABCD_META,
  ALL_GRADES,
} from '../lib/abap/abcd-classification';
import {
  gradeSapObject,
  gradeSapObjectUse,
  gradeSapObjectUses,
  getPublishedGradeDistribution,
} from '../lib/abap/catalog-service';
import { readFileSync } from 'fs';
import { CLEAN_CORE_LEVEL } from '../lib/clean-core-level';
import { join } from 'path';

/**
 * The level rule before engine 3.5.8 (`ENGINE_READS_358_FROM`), named outright so the cases below keep pinning it
 * after the release moves `APP_VERSION`; each pin of the 3.5.8 rule stands beside it (and in
 * tests/engine-358-sap-levels.spec.ts).
 */
const BEFORE_358 = { engineVersion: '3.5.5' };
const FROM_358 = { engineVersion: '3.5.8' };

test.describe('A/B/C/D readiness derivation', () => {
  test('gradeFromCoupling maps access + risk to B/C/D — an estimate is never A', () => {
    // C4 (DSAG ABAP guideline review, 13.10.2026): level A means released (C1)
    // objects only; a risk estimate has no released object behind it.
    expect(gradeFromCoupling({ accessType: 'Read', riskLevel: 'Low' })).toBe('B');
    expect(gradeFromCoupling({ accessType: 'Write', riskLevel: 'Low' })).toBe('B');
    expect(gradeFromCoupling({ accessType: 'Read', riskLevel: 'Medium' })).toBe('B');
    expect(gradeFromCoupling({ accessType: 'Read', riskLevel: 'High' })).toBe('C');
    expect(gradeFromCoupling({ accessType: 'Write', riskLevel: 'Medium' })).toBe('C');
    expect(gradeFromCoupling({ accessType: 'Write', riskLevel: 'High' })).toBe('D');
  });

  test('gradeFromCoupling returns Unknown when risk evidence is missing', () => {
    expect(gradeFromCoupling({ accessType: 'Read' })).toBe('Unknown');
    expect(gradeFromCoupling({ accessType: 'Write', riskLevel: '' })).toBe('Unknown');
  });

  test('gradeFromInventory maps type + criticality, Unknown on missing criticality', () => {
    // SAP Note 3578329 (owner, 13.10.2026): classic Dynpro / SAP GUI is Level B, not D.
    expect(gradeFromInventory({ type: 'Dynpro' })).toBe('B');
    expect(gradeFromInventory({ type: 'Screen' })).toBe('B');
    expect(gradeFromInventory({ type: 'Dynpro', criticality: 'High' })).toBe('C');
    expect(gradeFromInventory({ type: 'Class', criticality: 'High' })).toBe('C');
    expect(gradeFromInventory({ type: 'Class', criticality: 'Low' })).toBe('B');
    expect(gradeFromInventory({ type: 'Class', criticality: 'Medium' })).toBe('B');
    expect(gradeFromInventory({ type: 'Class' })).toBe('Unknown');
  });

  test('what the changelog says about a Dynpro\'s level is what gradeFromInventory does (QA leftovers of hotfix 2)', () => {
    // A high-criticality screen reads C, so "estimates as level B" may not stand unqualified.
    expect(gradeFromInventory({ type: 'Dynpro', criticality: 'High' })).toBe('C');
    const changelog = readFileSync(join(__dirname, '..', 'CHANGELOG.md'), 'utf8').replace(/\s+/g, ' ');
    const sentence = /a classic Dynpro or SAP GUI screen estimates as level B[^.]*\./.exec(changelog)?.[0] ?? '';
    expect(sentence).not.toBe('');
    expect(sentence).toMatch(/level C when its criticality is high/);
  });

  test('no heuristic yields A: only a released catalog state does (C4)', () => {
    const heuristic = [
      ...['High', 'Medium', 'Low', undefined].flatMap((riskLevel) =>
        ['Read', 'Write', 'Reference', undefined].map((accessType) => gradeFromCoupling({ accessType, riskLevel }))),
      ...['High', 'Medium', 'Low', undefined].flatMap((criticality) =>
        ['Class', 'Report', 'Dynpro', undefined].map((type) => gradeFromInventory({ type, criticality }))),
    ];
    expect(heuristic).not.toContain('A');
  });

  test('gradeFromCatalogState maps release state, Unknown on unknown state', () => {
    expect(gradeFromCatalogState('released')).toBe('A');
    expect(gradeFromCatalogState('notToBeReleased')).toBe('D');
    expect(gradeFromCatalogState('deprecated', true)).toBe('C');
    expect(gradeFromCatalogState('deprecated', false)).toBe('D');
    expect(gradeFromCatalogState(undefined)).toBe('Unknown');
    expect(gradeFromCatalogState('mystery-state')).toBe('Unknown');
  });

  test('worstGrade rolls up to the most severe finding', () => {
    expect(worstGrade(['A', 'C', 'B'])).toBe('C');
    expect(worstGrade(['A', 'A'])).toBe('A');
    expect(worstGrade(['B', 'D', 'C'])).toBe('D');
    expect(worstGrade(['Unknown', 'A'])).toBe('A');       // Unknown ignored when something is assessable
    expect(worstGrade(['Unknown', 'Unknown'])).toBe('Unknown');
    expect(worstGrade([])).toBe('A');                      // no findings → clean
  });

  test('gradeDistribution counts all five buckets', () => {
    const dist = gradeDistribution(['A', 'A', 'C', 'Unknown']);
    expect(dist).toEqual({ A: 2, B: 0, C: 1, D: 0, Unknown: 1 });
  });

  test('ABCD_META covers every grade including Unknown', () => {
    for (const g of ALL_GRADES) {
      expect(ABCD_META[g]).toBeTruthy();
      expect(ABCD_META[g].badge).toBeTruthy();
      expect(ABCD_META[g].atcReading).toBeTruthy();
    }
  });

  test('a level wears the colour of its semantic state — tokens only, never green (D.29, DESIGN.md §1.8)', () => {
    // The fixed list is `lib/clean-core-level.ts`; `ABCD_META.badge` writes the
    // same answer out as classes. Both are read here, so the two cannot drift
    // into an A that is blue in the workspace and green on the catalog page.
    for (const g of ALL_GRADES) {
      const state = CLEAN_CORE_LEVEL[g].state;
      expect(ABCD_META[g].badge, `${g}`).toBe(`bg-cc-${state}-bg text-cc-${state} border-cc-${state}-border`);
      expect(ABCD_META[g].badge, `${g} is green`).not.toMatch(/success|green|emerald/);
    }
    expect(CLEAN_CORE_LEVEL.A.state).toBe('information');
    // The hex colour field is gone; a chart takes lib/chart-colors.ts.
    for (const g of ALL_GRADES) expect(Object.keys(ABCD_META[g])).not.toContain('color');
  });
});

test.describe('catalog-backed A/B/C/D grading (SAP published data)', () => {
  test('maps each SAP state to its clean core level', () => {
    expect(gradeFromSapStates({ releaseState: 'released' })).toMatchObject({ grade: 'A', provenance: 'catalog' });
    expect(gradeFromSapStates({ classificationState: 'classicAPI' })).toMatchObject({ grade: 'B', provenance: 'catalog' });
    expect(gradeFromSapStates({ classificationState: 'noAPI' })).toMatchObject({ grade: 'D', provenance: 'catalog' });
    expect(gradeFromSapStates({ releaseState: 'notToBeReleased' })).toMatchObject({ grade: 'D', provenance: 'catalog' });
    expect(gradeFromSapStates({ releaseState: 'deprecated', hasSuccessor: true })).toMatchObject({ grade: 'C' });
    expect(gradeFromSapStates({ releaseState: 'deprecated', hasSuccessor: false })).toMatchObject({ grade: 'D' });
  });

  test('the release state decides before the classification state', () => {
    // 180 objects appear in both repository files. 158 are released; the other
    // 22 are classicAPI AND notToBeReleased/deprecated, and 21 of those carry an
    // explicit successor (CL_HTTP_CLIENT -> IF_WEB_HTTP_CLIENT). Checking
    // classicAPI first published level B for all 22.
    //
    // Two independent code reviews in September 2026 read this order as a bug and
    // filed it as a priority-zero defect — "SAP's own file says classicAPI and we
    // publish D". Both had read the function body without the reasoning above it.
    // An agent handed either review would have reordered these four lines and
    // silently regraded the mail and HTTP classes that appear in a large share of
    // real custom ABAP. If the rule is ever to change, the argument belongs here,
    // not in a patch that looks like a one-line fix.
    expect(gradeFromSapStates({ releaseState: 'released', classificationState: 'classicAPI' }))
      .toMatchObject({ grade: 'A', state: 'released' });
    expect(gradeFromSapStates({ releaseState: 'notToBeReleased', classificationState: 'classicAPI' }))
      .toMatchObject({ grade: 'D', state: 'notToBeReleased' });
    expect(gradeFromSapStates({ releaseState: 'deprecated', hasSuccessor: true, classificationState: 'classicAPI' }))
      .toMatchObject({ grade: 'C', state: 'deprecated' });
    // classicAPI on its own is still level B.
    expect(gradeFromSapStates({ classificationState: 'classicAPI' }))
      .toMatchObject({ grade: 'B', state: 'classicAPI' });
  });

  test('real conflicted objects resolve to the release state', () => {
    expect(gradeSapObject('CL_HTTP_CLIENT', undefined, BEFORE_358)).toMatchObject({ grade: 'D', state: 'notToBeReleased' });
    expect(gradeSapObject('IF_AUNIT_CONSTANTS', undefined, BEFORE_358)).toMatchObject({ grade: 'C', state: 'deprecated' });
    // From 3.5.8 the classification decides beside notToBeReleased, and a deprecated object keeps its classification.
    expect(gradeSapObject('CL_HTTP_CLIENT', undefined, FROM_358)).toMatchObject({ grade: 'B', state: 'classicAPI' });
    expect(gradeSapObject('IF_AUNIT_CONSTANTS', undefined, FROM_358)).toMatchObject({ grade: 'A', state: 'deprecated' });
  });

  test('both source views travel with the grade', () => {
    // The letter is a merge of two files that answer different questions, and
    // with only the letter on screen the merge is unreadable — which is how two
    // reviews came to opposite conclusions about CL_BCS. The halves are reported
    // so a reader can check the answer instead of reconstructing it.
    expect(gradeSapObject('CL_BCS', undefined, BEFORE_358)).toMatchObject({
      grade: 'D',
      cloudView: 'not-usable',
      classicView: 'classic-api',
    });
    // The halves are the same under 3.5.8; the letter follows the classification (B).
    expect(gradeSapObject('CL_BCS', undefined, FROM_358)).toMatchObject({
      grade: 'B',
      cloudView: 'not-usable',
      classicView: 'classic-api',
    });
    expect(gradeFromSapStates({ releaseState: 'released' }))
      .toMatchObject({ grade: 'A', cloudView: 'usable', classicView: 'unlisted' });
    expect(gradeFromSapStates({ isSapObject: true }))
      .toMatchObject({ cloudView: 'unlisted', classicView: 'unlisted' });
  });

  test('a reserved-namespace object SAP does not list is not claimed as SAP-internal', () => {
    // /ACME/ could be SAP, a partner or the customer. Grading it residual C
    // asserts knowledge we do not have; it must fall through to the heuristic.
    expect(gradeSapObject('/ACME/TABLE1')).toMatchObject({ provenance: 'heuristic' });
    // …while a namespaced object SAP DOES list keeps its catalog grade.
    expect(gradeSapObject('/AIF/CL_TRANSFORM_DATA')).toMatchObject({ grade: 'D', provenance: 'catalog' });
  });

  test('an unlisted SAP object is level C by definition, not a guess', () => {
    expect(gradeFromSapStates({ isSapObject: true }))
      .toMatchObject({ grade: 'C', provenance: 'catalog-residual' });
  });

  test('customer objects fall through to the heuristic', () => {
    expect(isCustomerObject('ZMY_TABLE')).toBe(true);
    expect(isCustomerObject('YOLD_REPORT')).toBe(true);
    expect(isCustomerObject('VBAK')).toBe(false);
    expect(gradeFromSapStates({ isSapObject: false }))
      .toMatchObject({ grade: 'Unknown', provenance: 'heuristic' });
  });

  test('real objects resolve against the generated artifacts', () => {
    // VBAK/BSEG are notToBeReleased in SAP's own release data.
    expect(gradeSapObject('VBAK', undefined, BEFORE_358)).toMatchObject({ grade: 'D', provenance: 'catalog', state: 'notToBeReleased' });
    // From 3.5.8 an internal SAP object, not classified as classic API: C (SAP's rendition of Note 3578329).
    expect(gradeSapObject('VBAK', undefined, FROM_358)).toMatchObject({ grade: 'C', provenance: 'catalog', state: 'notToBeReleased' });
    expect(gradeSapObject('ZDOES_NOT_EXIST')).toMatchObject({ provenance: 'heuristic' });
  });

  test('published distribution covers both artifacts and leaves nothing Unknown', () => {
    const { distribution, totalObjects } = getPublishedGradeDistribution(BEFORE_358.engineVersion);
    // Every key in either artifact carries a state, so none may fall through.
    expect(distribution.Unknown).toBe(0);
    // Pinned to the synced artifacts (both checked against SAP on 2026-12-03; release file content unchanged since
    // 2026-09-15, classifications 8,600 -> 8,977 with SAP's updates of 12.11. and 18.11.2026; the 377 new objects
    // are pinned one by one in the next tests): a sync that moves these numbers has to be looked at, not absorbed.
    expect(distribution.A).toBe(24893);
    expect(distribution.B).toBe(8288);
    expect(distribution.C).toBe(76);
    expect(distribution.D).toBe(971);
    expect(totalObjects).toBe(
      distribution.A + distribution.B + distribution.C + distribution.D + distribution.Unknown,
    );
    // The same artifacts under the rule of 3.5.8: 259 deprecated objects move to A, the 31 notToBeReleased +
    // classicAPI to B, the 284 notToBeReleased alone to C; D is the 473 noAPI objects. Measured on 13.12.2026.
    const from = getPublishedGradeDistribution(FROM_358.engineVersion);
    expect(from.distribution).toEqual({ A: 25152, B: 8319, C: 284, D: 473, Unknown: 0 });
    expect(from.totalObjects).toBe(totalObjects);
  });

  test('every object only the classification file names grades by its own state: classicAPI is B, noAPI is D', () => {
    // Object by object, not only the totals: an object the release file does not name takes its level from SAP's
    // classification state alone, so a classicAPI object is Level B and a noAPI object Level D, whatever moved.
    const cls = JSON.parse(readFileSync(join(__dirname, '../lib/abap/generated/cloudification-repo.classifications-sap.json'), 'utf8')).entries as Record<string, { state: string }>;
    const rel = JSON.parse(readFileSync(join(__dirname, '../lib/abap/generated/cloudification-repo.latest.json'), 'utf8')).entries as Record<string, unknown>;
    const expected: Record<string, string> = { classicAPI: 'B', noAPI: 'D' };
    const wrong: string[] = [];
    let checked = 0;
    for (const [name, entry] of Object.entries(cls)) {
      if (name in rel || !(entry.state in expected)) continue;
      checked++;
      const grade = gradeSapObject(name).grade;
      if (grade !== expected[entry.state]) wrong.push(`${name}: ${entry.state} graded ${grade}`);
    }
    expect(checked).toBeGreaterThan(8000);
    expect(wrong, wrong.slice(0, 10).join('; ')).toEqual([]);
  });

  test("each object SAP added on 12.11. and 18.11.2026 grades by itself: classicAPI, B unless the release file names it", () => {
    // Object by object against the list of the update (derived from the committed file before and after the sync),
    // so an offsetting change elsewhere cannot hide a new object graded otherwise. The release file wins where it
    // names an object (`gradeSapObject`): 26 of the 377 are released there and grade A; the other 351 grade B.
    const added = JSON.parse(readFileSync(join(__dirname, 'fixtures/sap-classifications-added-2026-11.json'), 'utf8')) as { count: number; objects: string[] };
    const cls = JSON.parse(readFileSync(join(__dirname, '../lib/abap/generated/cloudification-repo.classifications-sap.json'), 'utf8')).entries as Record<string, { state: string }>;
    const rel = JSON.parse(readFileSync(join(__dirname, '../lib/abap/generated/cloudification-repo.latest.json'), 'utf8')).entries as Record<string, unknown>;
    expect(added.objects).toHaveLength(added.count);
    expect(added.count).toBe(377);
    const wrong: string[] = [];
    let b = 0;
    let named = 0;
    for (const name of added.objects) {
      if (cls[name]?.state !== 'classicAPI') wrong.push(`${name}: state ${cls[name]?.state ?? 'missing'} in the classification file`);
      const grade = gradeSapObject(name);
      if (name in rel) {
        named++;
        if (grade.grade !== 'A' || grade.provenance !== 'catalog') wrong.push(`${name}: named by the release file, graded ${grade.grade}`);
      } else {
        b++;
        if (grade.grade !== 'B' || grade.provenance !== 'catalog') wrong.push(`${name}: graded ${grade.grade} (${grade.provenance})`);
      }
    }
    expect(wrong, wrong.slice(0, 10).join('; ')).toEqual([]);
    expect([b, named]).toEqual([351, 26]);
  });
});

/**
 * Roadmap 2.11, defect families (a) and (b): the level of a *use*.
 *
 * The reference corpus graded nine reads of KNA1/KNB1/KNVV C where the engine
 * said D, and four programs writing their own Z table B where the engine said
 * Unknown. One root each: the grade knew only the object's name. Reading a
 * table SAP will not release is using an internal object (C, corpus R01);
 * writing to it directly is D (R02); the customer's own table is classic ABAP
 * working on its own data (B, R20/R03).
 *
 * The last root of family (a) was a third access. CC-045 names KNA1 four times
 * as a *type* — TABLES, SELECT-OPTIONS … FOR, INCLUDE STRUCTURE, DATA … TYPE —
 * and never reads a row; the grade knew only read and write, found neither, and
 * fell back to the name: D, where the corpus answers C. R29 settles it — a type
 * dependency is "a dependency, not yet a level", and the level then follows
 * the object's state in the target profile (R01, internal, C).
 */
test.describe('the level of a use: read, write, type reference, own table', () => {
  test('a table SAP will not release is C to read and D to write', () => {
    const states = { releaseState: 'notToBeReleased', hasSuccessor: true, isSapObject: true };
    expect(gradeFromSapStatesForUse(states, 'read')).toMatchObject({
      grade: 'C',
      provenance: 'catalog',
      state: 'notToBeReleased',
      use: 'read',
      objectGrade: 'D',
    });
    expect(gradeFromSapStatesForUse(states, 'write')).toMatchObject({ grade: 'D', use: 'write' });
    expect(gradeFromSapStatesForUse(states, 'write').objectGrade).toBeUndefined();
    // Without a use nothing moves: the catalog page and the census keep the answer for the name.
    expect(gradeFromSapStatesForUse(states, null)).toEqual(gradeFromSapStates(states));
    // The successor does not decide it — R01 is about the state, not about a named replacement.
    expect(gradeFromSapStatesForUse({ ...states, hasSuccessor: false }, 'read').grade).toBe('C');
  });

  test('a table SAP will not release is C when the code only depends on its type', () => {
    // Corpus CC-045: `TABLES: kna1`, `SELECT-OPTIONS … FOR kna1-kunnr`,
    // `INCLUDE STRUCTURE kna1`, `DATA … TYPE kna1`. Nothing is read and nothing
    // is written, and the corpus answers C. R29 puts it plainly: a type
    // dependency is "a dependency, not yet a level" and the level then
    // follows the object's state in the target profile — R01, internal, C.
    // Before this the access was unknown to the grade, so it fell back to the
    // name and published D: "you bypassed the application that owns the rows"
    // about a program that never touches a row.
    const states = { releaseState: 'notToBeReleased', hasSuccessor: true, isSapObject: true };
    expect(gradeFromSapStatesForUse(states, 'reference')).toMatchObject({
      grade: 'C',
      provenance: 'catalog',
      state: 'notToBeReleased',
      use: 'reference',
      objectGrade: 'D',
    });
    // A write is still D: direction is what the two share, not the statement.
    expect(gradeFromSapStatesForUse(states, 'write').grade).toBe('D');
  });

  test('the classic file still decides where it speaks', () => {
    // The contested overlap keeps the precedence /method/levels argues for, and
    // noAPI is not for customer use whatever the access.
    expect(
      gradeFromSapStatesForUse({ releaseState: 'notToBeReleased', classificationState: 'classicAPI', isSapObject: true }, 'read').grade,
    ).toBe('D');
    expect(gradeFromSapStatesForUse({ classificationState: 'noAPI', isSapObject: true }, 'read').grade).toBe('D');
    // Read, a released object keeps its A. Written directly it no longer does —
    // that expectation stood here as `write → A` until codex code-engine-05 and
    // is the rule change, not a regression; see the next test.
    expect(gradeFromSapStatesForUse({ releaseState: 'released', isSapObject: true }, 'read').grade).toBe('A');
    expect(gradeFromSapStatesForUse({ isSapObject: true }, 'read')).toMatchObject({ grade: 'C', provenance: 'catalog-residual' });
  });

  test('an SAP object written directly is D, and its own grade stays beside it (codex code-engine-05)', () => {
    // A direct INSERT / UPDATE / MODIFY / DELETE on SAP's rows bypasses the
    // application that owns them. The object's grade answers a different
    // question — may it be used — and used to be the whole answer: USR02
    // written was C (listed nowhere), a released object written was A, while
    // the evidence model called the same statement a Critical direct write.
    const cases: { states: Parameters<typeof gradeFromSapStatesForUse>[0]; own: string; provenance: string }[] = [
      { states: { isSapObject: true }, own: 'C', provenance: 'catalog-residual' },
      { states: { releaseState: 'released', isSapObject: true }, own: 'A', provenance: 'catalog' },
      { states: { classificationState: 'classicAPI', isSapObject: true }, own: 'B', provenance: 'catalog' },
      { states: { releaseState: 'deprecated', hasSuccessor: true, isSapObject: true }, own: 'C', provenance: 'catalog' },
    ];
    for (const c of cases) {
      expect(gradeFromSapStates(c.states).grade).toBe(c.own);
      expect(gradeFromSapStatesForUse(c.states, 'write'), JSON.stringify(c.states)).toMatchObject({
        grade: 'D',
        use: 'write',
        objectGrade: c.own,
        provenance: c.provenance,
      });
      // Nothing else moves: the read and the type reference keep the object's grade.
      expect(gradeFromSapStatesForUse(c.states, 'read').grade).toBe(c.own);
      expect(gradeFromSapStatesForUse(c.states, 'reference').grade).toBe(c.own);
      expect(gradeFromSapStatesForUse(c.states, null).grade).toBe(c.own);
    }
    // Already D on its own: D, with no second letter to show.
    const kna1 = { releaseState: 'notToBeReleased', hasSuccessor: true, isSapObject: true };
    expect(gradeFromSapStatesForUse(kna1, 'write')).toMatchObject({ grade: 'D' });
    expect(gradeFromSapStatesForUse(kna1, 'write').objectGrade).toBeUndefined();
    // Not SAP's: the customer's own table keeps B, and a namespaced name nobody
    // lists is not assumed to be SAP's and is not graded D.
    expect(gradeFromSapStatesForUse({ isSapObject: false, isCustomerObject: true }, 'write')).toMatchObject({ grade: 'B', provenance: 'own-object' });
    expect(gradeFromSapStatesForUse({ isSapObject: false, isCustomerObject: false }, 'write').grade).toBe('Unknown');
  });

  test('real SAP objects written directly, against the synced artifacts', () => {
    // USR02 is in neither file: residual C to read, D to write directly.
    expect(gradeSapObjectUse('USR02', 'read')).toMatchObject({ grade: 'C', provenance: 'catalog-residual' });
    expect(gradeSapObjectUse('USR02', 'write')).toMatchObject({ grade: 'D', provenance: 'catalog-residual', objectGrade: 'C' });
    // I_PRODUCT is released: A to read, D written directly — released for use, not for writing its rows.
    expect(gradeSapObjectUse('I_PRODUCT', 'read')).toMatchObject({ grade: 'A', state: 'released' });
    expect(gradeSapObjectUse('I_PRODUCT', 'write')).toMatchObject({ grade: 'D', state: 'released', objectGrade: 'A' });
    // A BAPI is called, not written: graded by name, and the write rule never reaches it.
    expect(gradeSapObjectUse('BAPI_SALESORDER_CHANGE', null)).toMatchObject({ grade: 'B', state: 'classicAPI' });
    expect(gradeSapObjectUse('ZCC_DECISION', 'write')).toMatchObject({ grade: 'B', provenance: 'own-object' });
  });

  test("the customer's own table is B when the code reads or writes it, and nothing else is", () => {
    const own = { isSapObject: false, isCustomerObject: true };
    expect(gradeFromSapStatesForUse(own, 'write')).toMatchObject({ grade: 'B', provenance: 'own-object', use: 'write' });
    expect(gradeFromSapStatesForUse(own, 'read')).toMatchObject({ grade: 'B', provenance: 'own-object', use: 'read' });
    // A customer object the code only calls has an implementation nobody read.
    expect(gradeFromSapStatesForUse(own, null)).toMatchObject({ grade: 'Unknown', provenance: 'heuristic' });
    // Nor does a type reference to an own name reach B: `DATA row TYPE
    // zcc_log_row` names a structure whose definition is not in the slice, so
    // "the analysis has seen the whole dependency" — the premise of the B — is
    // not true. Corpus CC-020 and CC-038 answer Unknown for exactly that.
    expect(gradeFromSapStatesForUse(own, 'reference')).toMatchObject({ grade: 'Unknown', provenance: 'heuristic' });
    // A namespaced object SAP does not list is not assumed to be the customer's.
    expect(gradeFromSapStatesForUse({ isSapObject: false, isCustomerObject: false }, 'write')).toMatchObject({
      grade: 'Unknown',
      provenance: 'heuristic',
    });
  });

  test('real objects, graded for their use against the synced artifacts', () => {
    expect(gradeSapObjectUse('KNA1', 'read', undefined, BEFORE_358)).toMatchObject({ grade: 'C', state: 'notToBeReleased', objectGrade: 'D' });
    expect(gradeSapObjectUse('kna1', 'write', undefined, BEFORE_358)).toMatchObject({ grade: 'D', state: 'notToBeReleased' });
    // From 3.5.8 KNA1 is C on its own: the read moves nothing, and no object grade is kept beside it.
    expect(gradeSapObjectUse('KNA1', 'read', undefined, FROM_358)).toEqual(expect.not.objectContaining({ objectGrade: expect.anything() }));
    expect(gradeSapObjectUse('KNA1', 'read', undefined, FROM_358)).toMatchObject({ grade: 'C', state: 'notToBeReleased' });
    expect(gradeSapObjectUse('kna1', 'write', undefined, FROM_358)).toMatchObject({ grade: 'D', objectGrade: 'C' });
    expect(gradeSapObjectUse('ZCC_DECISION', 'write')).toMatchObject({ grade: 'B', provenance: 'own-object' });
    expect(gradeSapObjectUse('/ACME/TABLE1', 'write')).toMatchObject({ provenance: 'heuristic' });
    expect(gradeSapObjectUse('I_CUSTOMER', 'read')).toMatchObject({ grade: 'A', state: 'released' });
    expect(gradeSapObjectUse('KNA1', null)).toEqual(gradeSapObject('KNA1'));
  });

  test('the catalog page gets both answers only where the access decides the level', () => {
    expect(gradeSapObjectUses('KNA1', BEFORE_358.engineVersion)).toMatchObject({ read: { grade: 'C' }, write: { grade: 'D' } });
    // From 3.5.8 KNA1 is C by its name: the read moves nothing, so the page shows one answer (the write's D is the
    // general direct-write row on /method/levels).
    expect(gradeSapObjectUses('KNA1', FROM_358.engineVersion)).toBeNull();
    // A released view, a class in the contested overlap, and a class SAP will not
    // release: one answer each, because reading and writing do not apply or do not matter.
    expect(gradeSapObjectUses('I_CUSTOMER')).toBeNull();
    // Nor a released view whose direct write is D since code-engine-05: that D
    // is the general rule on /method/levels, not a fact about the object, and
    // ABAP SQL cannot write a CDS view at all.
    expect(gradeSapObjectUses('I_PRODUCT')).toBeNull();
    expect(gradeSapObjectUses('CL_BCS')).toBeNull();
    expect(gradeSapObjectUses('CL_HTTP_CLIENT')).toBeNull();
  });

  test('access types and lookup keys', () => {
    expect(objectUseFromAccess('Read')).toBe('read');
    expect(objectUseFromAccess('Write')).toBe('write');
    expect(objectUseFromAccess('Read/Write')).toBe('write');
    expect(objectUseFromAccess('Reference')).toBe('reference');
    expect(objectUseFromAccess(undefined)).toBeNull();
    expect(objectUseFromAccess('call')).toBeNull();
    expect(gradeKey(' kna1 ', 'read')).toBe('KNA1@read');
    expect(gradeKey('kna1', 'reference')).toBe('KNA1@reference');
    expect(gradeKey('kna1', null)).toBe('KNA1');
  });

  test('the corpus comparison grades through the function the product shows', () => {
    // tests/korpus/baseline.json measures the engine's level through
    // tests/helpers/korpus-comparison.ts. If that helper graded objects any other
    // way than /api/abcd-classify does, the ratchet could go green on a grade no
    // user ever sees.
    const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
    const route = read('app/api/abcd-classify/route.ts');
    const comparison = read('tests/helpers/korpus-comparison.ts');
    // Roadmap 7.10: the route passes the snapshot the target reads as a third
    // argument; it is still the same function the corpus grades through.
    // The snapshot argument is required, not optional: without it the route
    // would grade against the default catalog while the path verdict reads the
    // pinned one (QA slice review of 953575fcc9bf, 196d98e94aae).
    // Owner decision 13.12.2026: the route also reads the partner classifications
    // (`{ partner: true }`). That layer answers only where both SAP files are
    // silent, for a partner's own /NAMESPACE/ objects; for every object SAP lists
    // — everything the corpus grades — the answer is the one the corpus sees.
    // Since 3.5.8 (`ENGINE_READS_358_FROM`) the options also carry the engine of the run the levels are shown for;
    // without one — the corpus's case — the release's own rule answers, the one the corpus grades with.
    expect(route).toContain('const lookup = { partner: true, engineVersion };');
    // The grading loop lives in lib/abap/classify-batch.ts since 3.5.9; the route hands it its entries, snapshot and lookup.
    const batch = read('lib/abap/classify-batch.ts');
    expect(route).toContain('classifyObjectEntries(entries, readKey, lookup)');
    expect(batch).toMatch(/gradeSapObjectUse\(name, use, readKey, lookup\)/);
    expect(batch).not.toMatch(/\bgradeSapObject\(/);
    // With the engine version measured (KORPUS_ENGINE_VERSION; unset, the release's) — the route's `engineVersion` option.
    expect(comparison).toMatch(/gradeSapObjectUse\(name, uses\.get\(name\) \?\? null, undefined, \{ engineVersion: ENGINE_VERSION \}\)/);
    expect(comparison).not.toMatch(/\bgradeSapObject\(/);
    expect(route).not.toMatch(/\bgradeSapObject\(/);
  });
});
