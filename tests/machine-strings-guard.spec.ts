import { test, expect } from './helpers/test';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { seedStageProject, signInThroughForm } from './helpers/seed-project';
import { adminMergeDoc } from './helpers/admin-seed';
import { STAGES } from './helpers/design-rendered';
import { machineStringsIn, walkForMachineStrings, type WalkRoute } from './helpers/machine-strings';

/**
 * No machine strings on a screen a person reads.
 *
 * The 3.0 gap audit (01.10.2026) read, on the Management view of an ordinary
 * project, "It waits for … condition contract:coverage-incomplete:6 × local
 * function-module call", "blocked:qualified:AC-1/side-by-side-cap+592e7a6c667f"
 * and "(roadmap 3.5)", and on the Analyze stage "standard-table-write" as if it
 * were a word. None of it was wrong, all of it was for the code. The patterns
 * live in `tests/helpers/machine-strings.ts`; this spec applies them twice:
 *
 *   rendered  every app route a signed-in reader opens — the three views and the
 *             seven stages of a populated project, the demo workspace in its three
 *             views and the demo's seven stages, the dashboard and the settings —
 *             is read as a person reads it: visible text only, outside code blocks
 *             (`pre`, `code`), where ABAP and generated code are the content.
 *             Tooltips (`title`) and collapsed technical details are not visible
 *             text and keep the ids that are useful there.
 *   source    every string in the message catalogues (`lib/cc-messages.ts`,
 *             `lib/messages/*`, the content modules and the plain-language layer)
 *             — a catalogue exists to be shown, so a key in a value is on a screen
 *             the moment something renders it.
 */

const ROOT = path.resolve(__dirname, '..');

const CATALOGUES = [
  'lib/cc-messages.ts',
  'lib/workspace-messages.ts',
  ...fs.readdirSync(path.join(ROOT, 'lib/messages')).filter((f) => f.endsWith('.ts')).map((f) => `lib/messages/${f}`),
  'lib/features-content.ts',
  'lib/how-to-content.ts',
  'lib/new-project-content.ts',
  'lib/abap/plain-language.ts',
  'lib/abap/plain-glossary.ts',
  'lib/abap/german-terms.ts',
];

/** Every string literal and template text of a module — comments are not read. */
function stringsOf(rel: string): { line: number; text: string }[] {
  const file = path.join(ROOT, rel);
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out: { line: number; text: string }[] = [];
  const visit = (n: ts.Node) => {
    if (
      ts.isStringLiteral(n) ||
      ts.isNoSubstitutionTemplateLiteral(n) ||
      ts.isTemplateHead(n) ||
      ts.isTemplateMiddle(n) ||
      ts.isTemplateTail(n)
    ) {
      // An import path or a property key is not text.
      const parent = n.parent;
      const isKey = parent && (ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) && parent.name === n;
      const isImport = parent && (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent));
      if (!isKey && !isImport) out.push({ line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: n.text });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

test.describe('machine strings — source', () => {
  test('the message catalogues carry no key, id, hash or build reference in a value', () => {
    const hits: string[] = [];
    let read = 0;
    for (const rel of CATALOGUES) {
      for (const { line, text } of stringsOf(rel)) {
        read++;
        // A lone identifier (a key used as a value, a CSS class, an enum literal compared against) is not prose.
        if (!/\s/.test(text.trim())) continue;
        for (const h of machineStringsIn(text)) hits.push(`${rel}:${line}  [${h.id}] ${h.match}  ← ${text.replace(/\s+/g, ' ').slice(0, 120)}`);
      }
    }
    expect(read, 'the catalogues were read').toBeGreaterThan(200);
    expect(hits, `machine strings in a message catalogue:\n${hits.join('\n')}`).toEqual([]);
  });

  test('the patterns catch what the audit found, and leave prose alone', () => {
    const found = (s: string) => machineStringsIn(s).map((h) => h.id);
    expect(found('It waits for condition contract:coverage-incomplete:6 × local call')).toContain('contract-key');
    expect(found('cannot be bound: blocked:qualified:AC-1/side-by-side-cap+592e7a6c667f')).toEqual(
      expect.arrayContaining(['revision-tag', 'revision-hash']),
    );
    expect(found('Assumption revision: unconfirmed:no-currency@no-horizon/no-cadence#3opt+7bb12ca381e8')).toContain('revision-tag');
    expect(found('so no need could be stated (roadmap 3.5).')).toContain('roadmap-ref');
    expect(found('A range, never a point (ADR-035).')).toContain('adr-ref');
    expect(found('standard-table-write')).toContain('raw-enum');
    expect(found('Move the residual rule side-by-side, end-to-end, as a follow-up.')).toEqual([]);
    expect(found('IF gs_eban-waers <> sy-subrc')).toEqual([]);
  });
});

// ── rendered ─────────────────────────────────────────────────────────────────

test.describe('machine strings — rendered', () => {
  test.describe.configure({ mode: 'serial' });

  // The demo's routes are walked by tests/machine-strings-demo.spec.ts (Playwright review, 13.12.2026): one walk of
  // ~25 routes was 410 s in one file, which the shard plan cannot split; two files run on two shards.
  test('no route of a signed-in reader\'s project shows a machine string', async ({ page }) => {
    test.setTimeout(12 * 60 * 1000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const acct = await seedStageProject({ prefix: 'machine-strings', admin: true, acceptTerms: true, rich: true });
    // The example the demo and the mockups use: a real program with rules, decisions and a contract to reason about.
    const src = fs
      .readFileSync(path.join(ROOT, 'public/starter-examples/Z_MM_PO_APPROVAL.abap'), 'utf8')
      .replace(/\r\n/g, '\n');
    await adminMergeDoc('projects', acct.projectId, { name: 'Emergency purchase approval', legacyCode: src, sourceFileName: 'Z_MM_PO_APPROVAL.abap' });
    await adminMergeDoc(`projects/${acct.projectId}/runs`, acct.runId, { legacyCode: src });

    await page.setViewportSize({ width: 1440, height: 1000 });
    await signInThroughForm(page, acct);

    const routes: WalkRoute[] = [
      { url: '/dashboard', ready: 'h1' },
      { url: '/settings', ready: 'h1' },
      // Analyze in its three views (the workspace page redirects there since 3.5.0, AB-11), and Re-design, the way on (ADR-143).
      { url: `/project/${acct.projectId}/analyze?view=business`, ready: '[data-analyze-business="ready"] h1' },
      { url: `/project/${acct.projectId}/analyze?view=it`, ready: '[data-analyze-it] [data-answer-card]' },
      { url: `/project/${acct.projectId}/analyze?view=management`, ready: '[data-analyze-management="ready"] [data-answer-card]' },
      { url: `/project/${acct.projectId}/redesign`, ready: '[data-redesign="ready"] [data-decide], [data-redesign="ready"] [data-decide-result]' },
      ...STAGES.map((s) => ({ url: `/project/${acct.projectId}/${s}`, ready: '[data-stage-title]' })),
    ];

    const { hits, read } = await walkForMachineStrings(page, routes, [acct.email, acct.projectId, acct.runId, acct.email.split('@')[0]], acct.projectId);
    expect(read, 'the walk read text').toBeGreaterThan(500);
    expect(hits, `machine strings on screen:\n${hits.join('\n')}`).toEqual([]);
  });
});
