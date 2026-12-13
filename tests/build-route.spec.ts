import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildRouteOf, buildRouteString, decidedBuildTarget } from '../lib/build-route';
import { isAbapUnitRoute } from '../lib/test-runnability';
import { outsideReading } from '../lib/sap-test-results';
import { abapTestEvidenceOfProject } from '../lib/testing-abap-unit';
import { testingClosureBasis, workflowSteps } from '../lib/workflow-steps';
import { IN_APP_ROUTE, SIDE_BY_SIDE_ROUTE } from '../lib/sap-naming';
import type { Project, TestCase } from '../lib/types';

/**
 * Owner decision 13.12.2026 (roadmap row "later — owner question (from the 3.5.6 build, 03.12.2026)"): the decided
 * target wins over the engine's route everywhere. `lib/build-route.ts` is the one answer; every place that asks
 * "ABAP Cloud or side by side?" for the *build* — Testing, Delivery, the outside result, the test-results route, the
 * phase contract, Design's prompt and export, Transformation's words — reads it. Server-free.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ENGINE_RAP = IN_APP_ROUTE; // 'In-App (ABAP Cloud)'
const ENGINE_CAP = SIDE_BY_SIDE_ROUTE; // 'Side-by-Side (SAP BTP)'

test.describe('the rule', () => {
  const cases: Array<[string, Parameters<typeof buildRouteOf>[0], ReturnType<typeof buildRouteOf>]> = [
    ['no decision: the engine route stands (ABAP Cloud)', { extensibilityRoute: ENGINE_RAP }, { route: ENGINE_RAP, source: 'engine', decided: null }],
    ['no decision: the engine route stands (BTP)', { extensibilityRoute: ENGINE_CAP }, { route: ENGINE_CAP, source: 'engine', decided: null }],
    ['no decision, no engine route: nothing', {}, { route: null, source: 'engine', decided: null }],
    ['decided CAP over an engine reading ABAP Cloud', { extensibilityRoute: ENGINE_RAP, targetArchitecture: 'cap', approvedByArchitect: true }, { route: SIDE_BY_SIDE_ROUTE, source: 'decision', decided: 'cap' }],
    ['decided RAP over an engine reading BTP', { extensibilityRoute: ENGINE_CAP, targetArchitecture: 'rap', approvedByArchitect: true }, { route: IN_APP_ROUTE, source: 'decision', decided: 'rap' }],
    ['decided as the engine reads: same route, from the decision', { extensibilityRoute: ENGINE_RAP, targetArchitecture: 'rap', approvedByArchitect: true }, { route: IN_APP_ROUTE, source: 'decision', decided: 'rap' }],
    ['a decision without a route of its own (keep) leaves the engine route', { extensibilityRoute: ENGINE_RAP, targetArchitecture: 'keep', approvedByArchitect: true }, { route: ENGINE_RAP, source: 'engine', decided: null }],
    ['retire likewise', { extensibilityRoute: ENGINE_CAP, targetArchitecture: 'retire', approvedByArchitect: true }, { route: ENGINE_CAP, source: 'engine', decided: null }],
    ['key user likewise', { extensibilityRoute: ENGINE_RAP, targetArchitecture: 'keyuser', approvedByArchitect: true }, { route: ENGINE_RAP, source: 'engine', decided: null }],
    ['a target without a standing sign-off is not a decision', { extensibilityRoute: ENGINE_RAP, targetArchitecture: 'cap' }, { route: ENGINE_RAP, source: 'engine', decided: null }],
    ['a revoked sign-off (both fields cleared) is not a decision', { extensibilityRoute: ENGINE_RAP, targetArchitecture: null, approvedByArchitect: false }, { route: ENGINE_RAP, source: 'engine', decided: null }],
    ['a truthy non-boolean sign-off is not a decision', { extensibilityRoute: ENGINE_RAP, targetArchitecture: 'cap', approvedByArchitect: 'true' }, { route: ENGINE_RAP, source: 'engine', decided: null }],
  ];
  for (const [name, subject, expected] of cases) {
    test(name, () => {
      expect(buildRouteOf(subject)).toEqual(expected);
      expect(buildRouteString(subject)).toBe(expected.route);
      expect(decidedBuildTarget(subject)).toBe(expected.decided);
    });
  }

  test('null and undefined read as no project', () => {
    expect(buildRouteOf(null)).toEqual({ route: null, source: 'engine', decided: null });
    expect(buildRouteOf(undefined)).toEqual({ route: null, source: 'engine', decided: null });
  });

  test('an outdated decision still wins: the record stands until the account decides again', () => {
    // An outdated confirmed decision is a confirmed record whose evidence or costs moved since. Nothing about that
    // touches `targetArchitecture`/`approvedByArchitect` — only deciding again (or revoking) does — so the route stays
    // the decided one, and the code generated for it is tested and handed over as what it is.
    const outdated = {
      extensibilityRoute: ENGINE_RAP,
      targetArchitecture: 'cap',
      approvedByArchitect: true,
      decision: { status: 'confirmed', bindings: [{ key: 'run', revision: 'an-older-run' }] },
    };
    expect(buildRouteOf(outdated)).toEqual({ route: SIDE_BY_SIDE_ROUTE, source: 'decision', decided: 'cap' });
  });

  test('a withdrawn decision record leaves the sign-off, and so the route, in place', () => {
    const withdrawn = { extensibilityRoute: ENGINE_RAP, targetArchitecture: 'cap', approvedByArchitect: true, decision: { status: 'withdrawn' } };
    expect(buildRouteOf(withdrawn).decided).toBe('cap');
  });

  test('the module is pure: its only import is the naming constants', () => {
    const src = read('lib/build-route.ts');
    const imports = [...src.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports).toEqual(['./sap-naming']);
  });
});

/* ------------------------------------------------------------------------------------------------- behaviour */

const cases: TestCase[] = [
  { id: 't1', name: 'Totals', category: 'Unit', description: 'd', priority: 'High' },
  { id: 't2', name: 'Rounding', category: 'Unit', description: 'd', priority: 'Medium' },
];

function decidedCap(over: Partial<Project> = {}): Project {
  return {
    name: 'Decided CAP',
    legacyCode: 'REPORT z_cap.\n',
    activeRunId: 'run-1',
    extensibilityRoute: ENGINE_RAP,
    targetArchitecture: 'cap',
    approvedByArchitect: true,
    solutionDesign: '# Target architecture\n',
    generatedCode: JSON.stringify({ files: [{ path: 'srv/service.ts', content: 'export const ok = true;\n' }] }),
    testCases: cases,
    testSuite: { code: "import { test } from 'node:test';\ntest('t1', () => {});\n" },
    ...over,
  } as Project;
}

test.describe('every consumer follows the decided target', () => {
  test('Testing and the execution hook: decided CAP over an engine reading ABAP Cloud is no ABAP Unit route', () => {
    expect(isAbapUnitRoute(decidedCap())).toBe(false);
    expect(isAbapUnitRoute(decidedCap({ targetArchitecture: 'rap', extensibilityRoute: ENGINE_CAP }))).toBe(true);
    // Without a decision, the engine as before.
    expect(isAbapUnitRoute(decidedCap({ targetArchitecture: undefined, approvedByArchitect: false }))).toBe(true);
  });

  test('the outside (ABAP Unit) result is not read on a decided CAP project', () => {
    const outsideTestResult = { kind: 'confirmed', scenarioCount: 2, passed: 2, failed: 0, skipped: 0, subject: {} };
    expect(outsideReading(decidedCap({ outsideTestResult } as Partial<Project>))).toEqual({ state: 'none' });
  });

  test('no ABAP test evidence is built for a decided CAP project', () => {
    expect(abapTestEvidenceOfProject(decidedCap())).toBeNull();
  });

  test('the phase contract: testing on a decided CAP project is not closed as "nothing here runs ABAP Unit"', () => {
    const basis = testingClosureBasis(decidedCap());
    expect(basis.ok && basis.basis.kind === 'no-runner').toBe(false);
    const rap = testingClosureBasis(decidedCap({ targetArchitecture: 'rap', extensibilityRoute: ENGINE_CAP }));
    expect(rap.ok && rap.basis.kind).toBe('no-runner');
    // The rail still reads the project (nothing thrown, a testing step present).
    expect(workflowSteps(decidedCap()).some((s) => s.key === 'testing')).toBe(true);
  });
});

/* ---------------------------------------------------------------------------------------------------- guards */

test.describe('source guards', () => {
  test('isAbapUnitRoute asks the build route, not extensibilityRoute', () => {
    const src = read('lib/test-runnability.ts');
    expect(src).toContain("return (buildRouteString(project) || '').includes('ABAP Cloud');");
    expect(src).not.toMatch(/project\?\.extensibilityRoute/);
  });

  const consumers: Array<[string, string]> = [
    ['app/(app)/project/[projectId]/testing/page.tsx', 'const isAbapCloud = isAbapUnitRoute(project);'],
    ['hooks/useTestExecution.ts', 'if (isAbapUnitRoute(project)) {'],
    ['hooks/useTestGeneration.ts', 'const isAbapCloud = isAbapUnitRoute(project);'],
    ['app/(app)/project/[projectId]/delivery/page.tsx', '  const isAbapCloud = isAbapUnitRoute(project);'],
    ['app/(app)/project/[projectId]/delivery/page.tsx', '      const isAbapCloud = isAbapUnitRoute(project);'],
    ['lib/delivery-facts.ts', "route: isAbapUnitRoute(project) ? 'abap-cloud' : 'side-by-side',"],
    ['lib/sap-test-results.ts', 'if (!project || !isAbapUnitRoute(project)) return { state: \'none\' };'],
    ['lib/testing-abap-unit.ts', '!isAbapUnitRoute(project)'],
    ['lib/workflow-steps.ts', 'if (isAbapUnitRoute(project)) {'],
    ['app/(app)/dashboard/LegacyDashboard.tsx', 'const isAbapCloud = isAbapUnitRoute(project);'],
    ['app/(app)/project/[projectId]/design/page.tsx', 'const route = buildRouteString(projData) || SIDE_BY_SIDE_ROUTE;'],
    ['app/(app)/project/[projectId]/design/requirements/page.tsx', 'const builtOn = buildRouteString(project);'],
    ['lib/design-export.ts', 'isSideBySideRoute(buildRouteString(currentProject) || SIDE_BY_SIDE_ROUTE)'],
    ['app/(app)/project/[projectId]/transformation/page.tsx', 'isAbapCloudTrack(buildRouteString(project))'],
  ];
  for (const [i, [file, line]] of consumers.entries()) {
    test(`${i + 1}. ${file} reads the build route`, () => {
      expect(read(file)).toContain(line);
    });
  }

  test('the test-results route decides from the server record, inside its transaction', () => {
    const src = read('app/api/projects/[projectId]/test-results/route.ts');
    const tx = src.slice(src.indexOf('db.runTransaction'));
    const fresh = tx.indexOf('const stored = fresh.exists ? fresh.data() || {} : null;');
    const gate = tx.indexOf("if (!isAbapUnitRoute(data)) return { kind: 'not-abap' as const };");
    expect(fresh).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(fresh);
    // `data` is the Admin SDK's read of the project (with its stored artefacts), never the request body.
    expect(tx.slice(fresh, gate)).toContain('await withStoredArtefacts(tx, projectRef, stored)');
    expect(src).not.toMatch(/body\.(targetArchitecture|approvedByArchitect|extensibilityRoute)/);
  });

  test('no build path reads the engine route for the track directly', () => {
    // The only remaining direct reads of the route's words are the engine's recommendation *shown* as one (Analyze's
    // matrix, Design's routing rationale) and the stored-route vocabulary of the sign-off check.
    const allowed = new Set(['components/analyze/ExtensibilityDecisionMatrix.tsx', 'components/design/RoutingRationale.tsx']);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) {
          if (rel !== 'lib/abap') walk(rel);
        } else if (/\.(ts|tsx)$/.test(e.name) && !allowed.has(rel)) {
          const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
          if (/extensibilityRoute[^;\n]{0,40}includes\('ABAP Cloud'\)|isAbapCloudTrack\([^)]*extensibilityRoute|isSideBySideRoute\([^)]*extensibilityRoute/.test(src)) offenders.push(rel);
        }
      }
    };
    for (const dir of ['app', 'lib', 'hooks', 'components']) walk(dir);
    expect(offenders).toEqual([]);
  });
});
