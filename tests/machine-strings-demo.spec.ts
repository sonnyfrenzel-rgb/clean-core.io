import { test, expect } from './helpers/test';
import { seedStageProject, signInThroughForm } from './helpers/seed-project';
import { STAGES } from './helpers/design-rendered';
import { walkForMachineStrings, type WalkRoute } from './helpers/machine-strings';

/**
 * No machine strings on a screen a person reads — the demo's half of the rendered walk
 * (`tests/machine-strings-guard.spec.ts` walks a project's routes and holds the source half and the patterns,
 * `tests/helpers/machine-strings.ts`). A file of its own since 13.12.2026 (Playwright review): the walk of both was
 * one 410 s test in one file, which the shard plan places whole on one shard; two files run on two.
 *
 * The demo's Business view and its workspace views need an account (`DemoAnalyzeBusiness`, `DemoWorkspaceShell`),
 * so the walk signs in; the demo's stages are public.
 */
test.describe('machine strings — rendered, the demo', () => {
  test.describe.configure({ mode: 'serial' });

  test('no route of the demo a signed-in reader opens shows a machine string', async ({ page }) => {
    test.setTimeout(12 * 60 * 1000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const acct = await seedStageProject({ prefix: 'machine-strings-demo', acceptTerms: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signInThroughForm(page, acct);

    const routes: WalkRoute[] = [
      // The demo opens like a project since v3.1.0 (O10): its Business view is `/demo/analyze`.
      { url: '/demo/analyze', ready: '[data-analyze-business="ready"][data-demo-ready="true"] h1' },
      ...(['it', 'management'] as const).map((v) => ({
        url: `/demo/workspace?view=${v}`,
        ready: '[data-demo-ready="true"] h1',
      })),
      ...STAGES.map((s) => ({ url: `/demo/${s}`, ready: 'h1' })),
    ];

    const { hits, read } = await walkForMachineStrings(page, routes, [acct.email, acct.email.split('@')[0]], null);
    expect(read, 'the walk read text').toBeGreaterThan(200);
    expect(hits, `machine strings on screen:\n${hits.join('\n')}`).toEqual([]);
  });
});
