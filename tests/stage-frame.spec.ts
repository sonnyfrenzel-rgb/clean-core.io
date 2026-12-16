import { test, expect } from './helpers/test';
import fs from 'fs';
import path from 'path';
import { seedStageProject, signInThroughForm } from './helpers/seed-project';
import {
  demoWorkspaceBackHref,
  LAYER_LABELS,
  layerParam,
  stageBackPlace,
  stageHref,
  workspaceBackHref,
  WORKSPACE_RETURN,
} from '../lib/workspace-back-href';
import { LAYER_ADDRESSES, LAYERS, toolMark, workspaceLayers } from '../lib/workspace-model';
import { buildDemoProject } from '../lib/demo-project';
import type { PhaseKey, PhaseState } from '../lib/workflow-steps';

/**
 * The seven stages are tools of the workspace (ADR-008, ADR-050, mockup s8).
 *
 * In the workspace a stage opens under a tool header — "Back to project
 * workspace · <project> · Business view, Evidence & controls", the eyebrow "Tool · <project>", the title — and
 * without the old seven-circle stepper: how far each phase has got is said once,
 * in the workspace, and the tools bar carries its marks. Until roadmap 3.0.1 an
 * account without the workspace kept the stepper and its rail; since then
 * (ADR-061) every account has the workspace, the stepper, the rail and the
 * linear footer are gone, and every account gets the same tool header and bar.
 * Checked here on the rendered page, for an administrator and for an ordinary
 * account alike.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.resolve(ROOT, rel), 'utf8');
const DEMO_RAIL = buildDemoProject().rail;
const STAGES = ['analyze', 'design', 'transformation', 'documentation', 'testing', 'tco', 'delivery'];

test.describe('the way back names the view and the layer', () => {
  test('the layer names are the Anchor Bar\'s own', () => {
    const fromModel = Object.fromEntries(workspaceLayers(null).map((l) => [l.key, l.label]));
    // Every address a way back may carry has a name — the retired
    // *Changes & commitments* (ADR-087) included, which no bar shows any more.
    const { changes, ...live } = LAYER_LABELS;
    expect(changes).toBe('Changes & commitments');
    expect(live).toEqual(fromModel);
    expect(Object.keys(live).sort()).toEqual([...LAYERS].sort());
    expect(Object.keys(LAYER_LABELS).sort()).toEqual([...LAYER_ADDRESSES].sort());
  });

  test('a layer travels into the stage and back, and is said in words', () => {
    const href = stageHref({ base: '/project/p-1', path: 'testing', view: 'it', from: WORKSPACE_RETURN.tools, layer: '#need' });
    expect(href).toBe('/project/p-1/testing?view=it&from=workspace-tools&layer=need');
    const search = href.slice(href.indexOf('?'));
    // The layer wins over the control: the workspace holds the layer in its
    // fragment. IT has no layers since ADR-086, so a stage opened from one
    // (a link from before 3.0.7) returns to where that content lives now —
    // Need & process to the Business map — and says so.
    expect(workspaceBackHref({ projectId: 'p-1', search })).toBe('/project/p-1/analyze?view=business#process-map');
    expect(stageBackPlace(search)).toBe('Business view, Process map');
    const itBack = (layer: string) => workspaceBackHref({ projectId: 'p-1', search: `?view=it&from=workspace-tools&layer=${layer}` });
    // Standard fit is IT's own section since ADR-096 (owner, 12.10.2026).
    expect(itBack('standard')).toBe('/project/p-1/analyze?view=it#standard');
    // The section at #standard is "Where it touches SAP standard" since 22.10.2026 (owner decision).
    expect(stageBackPlace('?view=it&layer=standard')).toBe('IT view, Where it touches SAP standard');
    expect(itBack('architecture')).toBe('/project/p-1/analyze?view=it#analyze-touch');
    expect(itBack('evidence')).toBe('/project/p-1/analyze?view=it#it-trust');
    expect(itBack('changes')).toBe('/project/p-1/redesign?view=management#decide');
    // Costs live in a tool; a way back never leads into a tool, so it returns
    // to the IT view at the control it left by.
    expect(itBack('costs')).toBe('/project/p-1/analyze?view=it');
    expect(stageBackPlace('?view=it&layer=architecture')).toBe('IT view, Objects & dependencies');
    expect(stageBackPlace('?view=it&layer=changes')).toBe('Management view, Decision');
    expect(stageBackPlace('?view=it&layer=costs')).toBe('IT view');
    // Management has no layers since ADR-087: a stage opened from one returns
    // to where that content lives now — the costs to the Costs row of the
    // decision, the changes to the decision, the rest to Business and IT.
    const mgmtBack = (layer: string) =>
      workspaceBackHref({ projectId: 'p-1', search: `?view=management&from=workspace-tools&layer=${layer}` });
    expect(mgmtBack('costs')).toBe('/project/p-1/redesign?view=management#decide');
    expect(mgmtBack('changes')).toBe('/project/p-1/redesign?view=management#decide');
    expect(mgmtBack('need')).toBe('/project/p-1/analyze?view=business#process-map');
    expect(mgmtBack('standard')).toBe('/project/p-1/analyze?view=it#standard');
    expect(mgmtBack('architecture')).toBe('/project/p-1/analyze?view=it#analyze-touch');
    expect(mgmtBack('evidence')).toBe('/project/p-1/analyze?view=it#it-trust');
    expect(stageBackPlace('?view=management&layer=costs')).toBe('Management view, Costs');
    expect(stageBackPlace('?view=management&layer=architecture')).toBe('IT view, Objects & dependencies');
    // Business has no Need & process since ADR-080: a link from before it
    // returns to the map, and says so.
    const old = '?view=business&from=workspace-tools&layer=need';
    expect(workspaceBackHref({ projectId: 'p-1', search: old })).toBe('/project/p-1/analyze?view=business#process-map');
    expect(stageBackPlace(old)).toBe('Business view, Process map');
    // Standard fit left Business for IT (ADR-096): a stage opened from it in
    // Business returns to IT, where the content lives now, and says so.
    expect(workspaceBackHref({ projectId: 'p-1', search: '?view=business&layer=standard' })).toBe('/project/p-1/analyze?view=it#standard');
    expect(stageBackPlace('?view=business&layer=standard')).toBe('IT view, Where it touches SAP standard');
    // Business's own layer still returns to Business.
    expect(workspaceBackHref({ projectId: 'p-1', search: '?view=business&layer=evidence' })).toBe('/project/p-1/analyze?view=it#it-trust');
    expect(stageBackPlace('?view=it')).toBe('IT view');
    expect(stageBackPlace('')).toBeNull();
    // Nothing the workspace does not know is carried or said.
    expect(layerParam('L231')).toBeNull();
    expect(stageHref({ base: '/project/p-1', path: 'tco', view: 'it', layer: '<script>' })).toBe('/project/p-1/tco?view=it');
    expect(stageBackPlace('?view=admin&layer=%3Cscript%3E')).toBeNull();
  });

  test('a demo stage leads back to the demo workspace by the same rule (owner 02.10.2026)', () => {
    const href = stageHref({ base: '/demo', path: 'tco', view: 'it', from: WORKSPACE_RETURN.tools, layer: 'costs' });
    expect(href).toBe('/demo/tco?view=it&from=workspace-tools&layer=costs');
    // IT has no Costs section since ADR-086: back to the control it left by.
    expect(demoWorkspaceBackHref(href.slice(href.indexOf('?')))).toBe('/demo/workspace?view=it#workspace-tools');
    // Management has no layers since ADR-087; the demo's way back follows the
    // workspace's rule (the demo's costs card carries the Costs row's address).
    expect(demoWorkspaceBackHref('?view=management&layer=costs')).toBe('/demo/workspace?view=management#decision-rests-on-cost');
    expect(demoWorkspaceBackHref('?view=it&from=workspace-tools')).toBe('/demo/workspace?view=it#workspace-tools');
    expect(demoWorkspaceBackHref('')).toBe('/demo/workspace');
    expect(demoWorkspaceBackHref('?view=admin&layer=%3Cscript%3E')).toBe('/demo/workspace');
  });

  test('no stage draws a stepper, a rail or a linear footer — for any account', () => {
    // Roadmap 3.0.1 (ADR-061): the stepper and its rail were the way across for
    // an account without the workspace. Every account has the workspace now,
    // so they are gone, and the footer is the way back and nothing else.
    for (const gone of ['components/StageProgress.tsx', 'components/Stepper.tsx', 'components/VerificationRail.tsx', 'components/NavigationButtons.tsx']) {
      expect(fs.existsSync(path.resolve(ROOT, gone)), `${gone} came back`).toBe(false);
    }
    const footer = read('components/StageFooter.tsx');
    expect(footer).toContain('export default function StageFooter(');
    expect(footer, 'the footer draws its own way back instead of the family one').toContain('familyBackLink(');
    expect(footer, 'the footer offers a way forward again').not.toMatch(/proceedPath|proceedLabel|Proceed to|Continue to/);
    for (const st of STAGES) {
      const src = read(`app/(app)/project/[projectId]/${st}/page.tsx`);
      expect(src, `${st} imports the stepper itself`).not.toContain("from '@/components/Stepper'");
      expect(src, `${st} renders the old footer itself`).not.toContain('<NavigationButtons');
      expect(src, `${st} draws a progress frame`).not.toContain('<StageProgress');
      expect(src, `${st} hands the footer a way forward`).not.toContain('proceedPath=');
    }
  });
});

test.describe('a stage as a tool, rendered', () => {
  test.describe.configure({ mode: 'serial' });

  test('in the workspace: tool header, no stepper, no rail', async ({ page }) => {
    test.setTimeout(420 * 1000);
    const acct = await seedStageProject({ prefix: 'stageframe', admin: true, acceptTerms: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, acct);
    let marks: string[] | undefined;
    for (const st of STAGES) {
      await page.goto(`/project/${acct.projectId}/${st}?view=business&from=workspace-tools&layer=evidence`, {
        waitUntil: 'domcontentloaded',
      });
      await page.waitForSelector('[data-stage-title]', { timeout: 60000 });
      // The header's way back (the footer draws the same one at the end of the page, `StageFooter`). The separator
      // is a padded "·" without spaces of its own, so the text reads "My workspace·<program>".
      const back = page.locator('[data-stage-header] [data-stage-back]');
      if (st === 'analyze') {
        // ADR-109's one exception: Analyze in the Business view is where a project opens; its way back is My workspace.
        await expect(back, `${st}: the way back`).toHaveText(/^My workspace\s*·\s*\S.*/, { timeout: 30000 });
        await expect(back).toHaveAttribute('href', '/dashboard');
      } else {
        // The family's one way back (ADR-140): the place the address carries, then the program. The workspace page
        // dissolved into Analyze (AB-11), and the old Evidence layer lives in IT's Run & trust now
        // (`lib/workspace-redirect.ts`), so the way back is Analyze, IT view, at that place.
        await expect(back, `${st}: the way back`).toHaveText(/^Analyze, IT view\s*·\s*\S.*/, { timeout: 30000 });
        await expect(back).toHaveAttribute('href', `/project/${acct.projectId}/analyze?view=it#it-trust`);
      }
      await expect(page.locator('[data-stage-tool]'), `${st}: the tool eyebrow`).toContainText('Tool ·');
      await expect(page.locator('nav[aria-label="Workflow phases"]'), `${st}: the old stepper`).toHaveCount(0);
      await expect(page.locator('[aria-label^="Workflow progress"], [data-rail-phase]'), `${st}: the rail`).toHaveCount(0);
      await expect(page.locator('body'), `${st}: linear-flow footer`).not.toContainText(/Proceed to |Continue to /);

      // The way across (ADR-060, Sonny 02.10.2026): the seven tools under the
      // way back, the current one marked, every other one a link that keeps
      // the view, the origin and the layer — so the next stage's way back
      // still leads to where the reader left the workspace.
      const bar = page.locator('[data-stage-tools="open"]');
      await expect(bar, `${st}: the tools bar`).toBeVisible({ timeout: 30000 });
      await expect(page.locator('[data-stage-tools="menu"]'), `${st}: a menu beside the open bar`).toBeHidden();
      const tools = bar.locator('a[data-workspace-tool]');
      await expect(tools).toHaveCount(7);
      await expect(bar.locator('a[aria-current="page"]'), `${st}: the current tool`).toHaveCount(1);
      await expect(bar.locator(`a[data-workspace-tool="${st}"]`)).toHaveAttribute('aria-current', 'page');
      const other = STAGES.find((s) => s !== st)!;
      await expect(bar.locator(`a[data-workspace-tool="${other}"]`)).toHaveAttribute(
        'href',
        `/project/${acct.projectId}/${other}?view=business&from=workspace-tools&layer=evidence`,
      );
      // One project, one reading: every stage shows the same marks. The bar stands before the project is read (every
      // phase empty); wait for the reading — the seeded project's analysis is done.
      await expect(bar.locator('a[data-workspace-tool="analyze"]')).toHaveAttribute('data-phase-state', 'done', { timeout: 60000 });
      const reading = await tools.evaluateAll((els) =>
        els.map((el) =>
          [
            el.getAttribute('data-workspace-tool'),
            el.getAttribute('data-phase-state'),
            el.getAttribute('data-workspace-tool-mark-meaning'),
            el.querySelectorAll('[data-workspace-tool-mark="check"]').length,
            el.querySelectorAll('[data-workspace-tool-mark="dot"]').length,
            el.querySelectorAll('[data-workspace-tool-mark="half"]').length,
          ].join(':'),
        ),
      );
      marks ??= reading;
      expect(reading, `${st}: the bar reads the project differently here`).toEqual(marks);
      // Each mark is the tools-bar rule (ADR-060, owner 02.10.2026): a check
      // where the tool was used, a dot where it is out of date, nothing else.
      for (const r of reading) {
        const [key, state, meaning, checks, dots, halves] = r.split(':');
        const want = toolMark({ key: key as PhaseKey, state: state as PhaseState });
        expect(`${key}:${meaning}:${checks}:${dots}:${halves}`, `${st}: ${key}`).toBe(
          `${key}:${want.meaning}:${want.kind === 'check' ? 1 : 0}:${want.kind === 'dot' ? 1 : 0}:${want.kind === 'half' ? 1 : 0}`,
        );
      }
      // The legend is there on request (3.5.4, Q4): a quiet toggle at the end of the row on every stage, the key
      // itself closed until asked for.
      await expect(bar.locator('[data-tools-legend]'), `${st}: the legend stands open`).toHaveCount(0);
      await expect(bar.locator('[data-info-popover="tools-legend"]'), `${st}: the legend toggle`).toBeVisible();
    }

    // And a link to another tool goes there, with the way back intact.
    await page.locator('[data-stage-tools="open"] a[data-workspace-tool="analyze"]').click();
    await page.waitForURL(`**/project/${acct.projectId}/analyze?view=business&from=workspace-tools&layer=evidence`, { timeout: 60000 });
    await expect(page.locator('[data-stage-header="analyze"]')).toBeVisible({ timeout: 60000 });
    // ADR-109 (2): Analyze in Business is the project's entry; its way back is My workspace, as in the loop above.
    await expect(page.locator('[data-stage-header] [data-stage-back]')).toHaveText(/^My workspace\s*·\s*\S.*/, { timeout: 30000 });
    await expect(page.locator('[data-stage-header] [data-stage-back]')).toHaveAttribute('href', '/dashboard');
    await expect(page.locator('[data-stage-tools="open"] a[aria-current="page"]')).toHaveAttribute('data-workspace-tool', 'analyze');
  });

  test('an ordinary account gets the same tool header and bar — no stepper, no rail (3.0.1)', async ({ page }) => {
    test.setTimeout(180 * 1000);
    // No admin claim, no `isAdmin`: the account every community member has.
    const acct = await seedStageProject({ prefix: 'stageframe-plain', acceptTerms: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, acct);
    await page.goto(`/project/${acct.projectId}/documentation`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-stage-title]', { timeout: 60000 });
    // No workspace place in the address: the family's way back is My workspace (ADR-140, `familyBackLink`).
    await expect(page.locator('[data-stage-back]')).toHaveAttribute('href', '/dashboard', { timeout: 30000 });
    // The eyebrow names the project once it is read; the way back does not wait for it.
    await expect(page.locator('[data-stage-tool]')).toContainText('Tool ·', { timeout: 60000 });
    const bar = page.locator('[data-stage-tools="open"]');
    await expect(bar).toBeVisible({ timeout: 30000 });
    await expect(bar.locator('a[data-workspace-tool]')).toHaveCount(7);
    await expect(bar.locator('a[data-workspace-tool="documentation"]')).toHaveAttribute('aria-current', 'page');
    // One way across, not two: the bar is the one navigation here.
    await expect(page.locator('nav[aria-label="Workflow phases"]')).toHaveCount(0);
    await expect(page.locator('[aria-label^="Workflow progress"], [data-rail-phase]')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/Proceed to |Continue to /);
    // And the footer leads back where the header does: the family's one way back, My workspace here (ADR-140).
    await expect(page.locator('[data-stage-footer] a')).toHaveAttribute('href', '/dashboard');
    await expect(page.locator('[data-stage-footer] a')).toHaveAttribute('data-stage-back', 'my-workspace');
    await expect(page.locator('[data-stage-header] [data-stage-back]')).toHaveAttribute('data-stage-back', 'my-workspace');
  });

  test('the demo stages carry the same bar instead of the stepper', async ({ page }) => {
    test.setTimeout(240 * 1000);
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const st of STAGES) {
      // The demo's Analyze opens in Business since v3.1.0 (the map page, which needs an account and leads back
      // to My workspace, AB-2, O10); its stage page with the way back to the demo workspace is its IT view.
      await page.goto(st === 'analyze' ? '/demo/analyze?view=it' : `/demo/${st}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('[data-demo-ready="true"]')).toBeAttached({ timeout: 60000 });
      const bar = page.locator('[data-stage-tools="open"]');
      await expect(bar, `demo ${st}: the tools bar`).toBeVisible();
      await expect(bar.locator('a[data-workspace-tool]')).toHaveCount(7);
      await expect(bar.locator(`a[data-workspace-tool="${st}"]`)).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('nav[aria-label="Workflow phases"]'), `demo ${st}: a second navigation`).toHaveCount(0);
      // The same rule on the demo's own rail: a check where it has something on
      // record, a dot where it is out of date, nothing else — and the legend.
      await expect(bar.locator('[data-tools-legend]'), `demo ${st}: the legend stands open`).toHaveCount(0);
      await expect(bar.locator('[data-info-popover="tools-legend"]'), `demo ${st}: the legend toggle`).toBeVisible();
      for (const step of DEMO_RAIL) {
        const link = bar.locator(`a[data-workspace-tool="${step.key}"]`);
        const want = toolMark(step);
        await expect(link.locator('[data-workspace-tool-mark="check"]'), `demo ${st}: ${step.key} check`).toHaveCount(want.kind === 'check' ? 1 : 0);
        await expect(link.locator('[data-workspace-tool-mark="dot"]'), `demo ${st}: ${step.key} dot`).toHaveCount(want.kind === 'dot' ? 1 : 0);
        await expect(link.locator('[data-workspace-tool-mark="half"]'), `demo ${st}: ${step.key} started`).toHaveCount(want.kind === 'half' ? 1 : 0);
        await expect(link, `demo ${st}: ${step.key} claims proof`).not.toHaveAccessibleName(/prove|proof|verif/i);
      }
      // The way back, above the tools, as on a project's stage (owner 02.10.2026).
      const back = page.locator('[data-stage-back]');
      await expect(back, `demo ${st}: the way back`).toHaveCount(1);
      // Analyze is opened in IT here, and its way back keeps the view it was read in.
      await expect(back).toHaveAttribute('href', st === 'analyze' ? '/demo/workspace?view=it' : '/demo/workspace');
      await expect(back).toHaveText(st === 'analyze' ? /^IT view/ : /^Demo workspace/);
      const [backTop, barTop] = await Promise.all([
        back.evaluate((el) => el.getBoundingClientRect().top),
        bar.evaluate((el) => el.getBoundingClientRect().top),
      ]);
      expect(backTop, `demo ${st}: the way back stands above the tools`).toBeLessThan(barTop);
    }
    await page.locator('[data-stage-tools="open"] a[data-workspace-tool="design"]').click();
    await page.waitForURL('**/demo/design', { timeout: 60000 });
    await expect(page.locator('[data-stage-tools="open"] a[aria-current="page"]')).toHaveAttribute('data-workspace-tool', 'design');

    // On a phone the link is there too, above the "Tools" menu.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo/tco', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-demo-ready="true"]')).toBeAttached({ timeout: 60000 });
    await expect(page.locator('[data-stage-back]')).toBeVisible();
    await expect(page.locator('[data-stage-back]')).toHaveAttribute('href', '/demo/workspace');

    // Signed out, the demo workspace leads to the public demo showcase, never to sign-in.
    await page.locator('[data-stage-back]').click();
    await page.waitForURL((url) => url.pathname === '/demo' && !url.search.includes('auth='), { timeout: 60000 });
  });

  test('from the demo workspace into a demo stage and back, in the same view', async ({ page }) => {
    test.setTimeout(240 * 1000);
    const acct = await seedStageProject({ prefix: 'stageframe-demo', acceptTerms: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, acct);
    await page.goto('/demo/workspace?view=it', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-demo-workspace="it"][data-demo-ready="true"]')).toBeAttached({ timeout: 90000 });
    await page.locator('[data-demo-stages] a', { hasText: 'Economics' }).click();
    await page.waitForURL(/\/demo\/tco\?view=it&from=workspace-tools/, { timeout: 60000 });
    const back = page.locator('[data-stage-back]');
    await expect(back).toHaveCount(1, { timeout: 60000 });
    // The "·" is drawn between two spans (its spacing is the flex gap and padding, not text) and is aria-hidden, so
    // the text has no space around it; the name a screen reader says does have one between the place and the project.
    await expect(back).toHaveText(/^IT view, Tools\s*·\s*.+|^IT view\s*·\s*.+/);
    await expect(back).toHaveAccessibleName(/^IT view(, Tools)? \S.+/);
    await back.click();
    await page.waitForURL(/\/demo\/workspace\?view=it/, { timeout: 60000 });
    await expect(page.locator('[data-demo-workspace="it"]')).toBeAttached({ timeout: 90000 });
  });
});

/**
 * One frame for every stage (owner 02.10.2026, translated: "when I switch from
 * analyze to design the whole screen has moved to the left, all screens have
 * to feel the same for each form factor"; ADR-063).
 *
 * Each stage used to pick its own container — Analyze `max-w-5xl mx-auto`,
 * Transformation and Delivery `max-w-7xl mx-auto`, Design and Documentation the
 * shell's wide frame, the rest the shell's narrow one — so the way back, the
 * tools bar, the title and the content started at a different x on every tool,
 * and switching tools moved the whole page sideways. Now every stage renders
 * inside `StageFrame` (`[data-stage-frame]`) and the shell gives every stage the
 * same width. Checked on the rendered page, signed in and in the demo, at the
 * five form factors: the left edge of the frame, the way back, the tools bar
 * and the title line, and the frame's width, are the same on all fourteen
 * pages to the pixel. The title is measured by its line (the `h1` and the
 * neutral icon some stages set before it), because the icon belongs to the
 * title, not to its own column.
 */
test.describe('one frame for every stage, rendered', () => {
  test.describe.configure({ mode: 'serial' });
  const WIDTHS = [390, 768, 1024, 1440, 1920];

  type Box = { left: number; width: number } | null;
  type Measure = { frame: Box; header: Box; back: Box; bar: Box; title: Box };

  async function measure(page: import('@playwright/test').Page): Promise<Measure> {
    return page.evaluate(() => {
      const box = (el: Element | null | undefined) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return r.width === 0 && r.height === 0 ? null : { left: Math.round(r.left), width: Math.round(r.width) };
      };
      return {
        frame: box(document.querySelector('[data-stage-frame]')),
        // The header is `display: contents` since 3.6.1 (ADR-148; its rows stick for the whole page); its block is the title's.
        header: box(document.querySelector('[data-stage-header] [data-stage-head-main]')),
        back: box(document.querySelector('[data-stage-header] [data-stage-back]')),
        bar: box(document.querySelector('[data-stage-toolbar]')),
        title: box(document.querySelector('[data-stage-title]')?.parentElement),
      };
    });
  }

  test('every stage and every demo stage stands in the same frame at every width', async ({ page }) => {
    test.setTimeout(900 * 1000);
    const acct = await seedStageProject({ prefix: 'stageframe-x', admin: true, acceptTerms: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, acct);

    const pages = [
      ...STAGES.map((st) => ({ name: st, url: `/project/${acct.projectId}/${st}?view=business&from=workspace-tools&layer=need`, demo: false })),
      ...STAGES.map((st) => ({ name: `demo ${st}`, url: `/demo/${st}`, demo: true })),
    ];
    const seen: Record<number, Array<{ name: string; m: Measure }>> = {};
    for (const p of pages) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(p.url, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-stage-title]', { timeout: 60000 });
      if (p.demo) await expect(page.locator('[data-demo-ready="true"]')).toBeAttached({ timeout: 60000 });
      else await expect(page.locator('[data-stage-header] [data-stage-back]'), `${p.name}: the way back`).toBeVisible({ timeout: 90000 });
      // The page settled: the tools bar drawn and, in the product, the project read
      // (the eyebrow names it) — a stage still loading has a header of its own.
      await expect(page.locator('[data-stage-toolbar]'), `${p.name}: the tools bar`).toBeVisible({ timeout: 90000 });
      if (!p.demo) await expect(page.locator('[data-stage-tool]'), `${p.name}: the project read`).toContainText('Tool ·', { timeout: 60000 });
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 900 });
        // Let the layout follow the new width before reading it.
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        (seen[w] ??= []).push({ name: p.name, m: await measure(page) });
      }
    }

    // Soft, so one run names every page that is out of line, not only the first.
    const near = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? Infinity : Math.abs(a - b));
    for (const w of WIDTHS) {
      const rows = seen[w];
      const first = rows[0];
      for (const { name, m } of rows) {
        const at = `${name} at ${w}px`;
        // Across pages: the header block at the same x as on the first stage.
        expect.soft(near(m.title?.left, first.m.title?.left), `${at}: title x vs ${first.name}`).toBeLessThanOrEqual(1);
        expect.soft(near(m.bar?.left, first.m.bar?.left), `${at}: tools bar x vs ${first.name}`).toBeLessThanOrEqual(1);
        if (m.back && first.m.back) expect.soft(near(m.back.left, first.m.back.left), `${at}: way back x vs ${first.name}`).toBeLessThanOrEqual(1);
        // The content: one frame, the same x and the same width everywhere.
        expect.soft(m.frame, `${at}: no [data-stage-frame]`).not.toBeNull();
        expect.soft(near(m.frame?.left, first.m.frame?.left), `${at}: frame x vs ${first.name}`).toBeLessThanOrEqual(1);
        expect.soft(near(m.frame?.width, first.m.frame?.width), `${at}: frame width vs ${first.name}`).toBeLessThanOrEqual(1);
        // Inside one page: the header block starts where the content starts.
        expect.soft(near(m.header?.left, m.frame?.left), `${at}: header vs frame`).toBeLessThanOrEqual(1);
        expect.soft(near(m.title?.left, m.frame?.left), `${at}: title vs frame`).toBeLessThanOrEqual(1);
        expect.soft(near(m.bar?.left, m.frame?.left), `${at}: tools bar vs frame`).toBeLessThanOrEqual(1);
        if (m.back) expect.soft(near(m.back.left, m.frame?.left), `${at}: way back vs frame`).toBeLessThanOrEqual(1);
      }
    }
  });
});

test.describe('a stage reached through a choice leads back to the place that asked (package A)', () => {
  test('stageHref carries an origin of the list and a place, and is unchanged without them', () => {
    // Byte for byte what it was without the two new fields.
    expect(stageHref({ base: '/project/p-1', path: 'design', view: 'it', from: WORKSPACE_RETURN.tools, layer: 'standard' })).toBe(
      '/project/p-1/design?view=it&from=workspace-tools&layer=standard',
    );
    expect(stageHref({ base: '/project/p-1', path: 'design', view: 'it', origin: null, hash: null })).toBe('/project/p-1/design?view=it');
    expect(stageHref({ base: '/demo', path: 'tco' })).toBe('/demo/tco');
    // With them: the origin last in the query, the place as the fragment.
    expect(stageHref({ base: '/project/p-1', path: 'design', view: 'it', from: WORKSPACE_RETURN.nextStep, origin: 'it.next-step', hash: 'architect-sign-off' })).toBe(
      '/project/p-1/design?view=it&from=next-step&origin=it.next-step#architect-sign-off',
    );
    expect(stageHref({ base: '/project/p-1', path: 'tco', hash: '#economics-compare' })).toBe('/project/p-1/tco#economics-compare');
    expect(stageHref({ base: '/demo', path: 'delivery', origin: 'management.options' })).toBe('/demo/delivery?origin=management.options');
    // Nothing that is not an origin of the list, or not an id, is carried.
    expect(stageHref({ base: '/project/p-1', path: 'tco', view: 'it', origin: '//evil' as never, hash: 'a b' })).toBe('/project/p-1/tco?view=it');
    expect(stageHref({ base: '/project/p-1', path: 'tco', hash: 'javascript:alert(1)' })).toBe('/project/p-1/tco');
  });

  test('the header draws the origin link in place of the workspace link, and the footer keeps the workspace', () => {
    const header = read('components/StageHeader.tsx');
    expect(header).toMatch(/\{back\.origin \? \(\s*(\/\/[^\n]*\n\s*)*<ChoiceBackLink href=\{back\.origin\.href\} label=\{back\.origin\.label\} stage \/>/);
    // Otherwise the family's one way back (ADR-140): My workspace, the workspace's place, or the demo workspace.
    expect(header).toContain('data-stage-back={way.to}');
    const link = read('components/ChoiceBackLink.tsx');
    expect(link).toContain("data-stage-back={stage ? 'origin' : undefined}");
    expect(link, 'navigation prints').toMatch(/data-choice-back="header"[\s\S]*cc-no-print/);
    expect(link, 'the pill prints').toMatch(/data-choice-back="pill"[\s\S]*cc-no-print[\s\S]*sm:hidden/);
    expect(read('components/StageFooter.tsx')).not.toContain('ChoiceBackLink');
  });

  test('rendered: the phone pill shows only while the header link is out of view, and stands above a sticky bar', async ({ page }) => {
    test.setTimeout(120_000);
    const out = path.resolve(ROOT, 'tmp', 'choice-back-link');
    fs.mkdirSync(out, { recursive: true });
    const linkStub = path.join(out, 'link-stub.tsx');
    fs.writeFileSync(linkStub, `import React from 'react';
export default function Link({ href, ...rest }: { href: string } & React.ComponentProps<'a'>) { return <a href={href} {...rest} />; }
`);
    const entry = path.join(out, 'entry.tsx');
    fs.writeFileSync(entry, `import React from 'react';
import { createRoot } from 'react-dom/client';
import ChoiceBackLink from '@/components/ChoiceBackLink';
function App() {
  const bar = location.search.includes('bar');
  return (
    <div>
      <ChoiceBackLink href="/project/p-1/redesign?view=management#decide" label={{ lead: 'Back to', place: 'Management view, Options' }} stage />
      <div style={{ height: 3000 }} />
      {bar ? <div className="sticky" data-test-bar="" style={{ position: 'sticky', bottom: 0, height: 64, background: '#eee' }}>Save</div> : null}
      <div style={{ height: 400 }} />
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
`);
    const { build } = await import('esbuild');
    const code = (
      await build({
        entryPoints: [entry],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        jsx: 'automatic',
        alias: { '@': ROOT, 'next/link': linkStub },
        define: { 'process.env.NODE_ENV': '"production"' },
        // `BackLink` (for its class) reads the profile, whose Firebase config reads the environment.
        banner: { js: 'var process = { env: {} };' },
        logLevel: 'silent',
      })
    ).outputFiles[0].text;
    // The few utility classes the pill's place depends on, as Tailwind emits them.
    const css = '.fixed{position:fixed}.left-4{left:16px}@media (min-width:640px){.sm\\:hidden{display:none}}';
    await page.route('http://choice.test/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html><head><style>${css}</style></head><body style="margin:0"><div id="root"></div><script>${code.replace(/<\/script/g, '<\\/script')}</script></body></html>`,
      }),
    );
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const pill = page.locator('[data-choice-back="pill"]');
    const header = page.locator('[data-choice-back="header"]');

    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('http://choice.test/');
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
    await expect(header).toHaveAttribute('data-stage-back', 'origin');
    await expect(header).toHaveAttribute('href', '/project/p-1/redesign?view=management#decide');
    await expect(header).toContainText('Back to');
    await expect(header).toContainText('Management view, Options');
    await expect(pill, 'the header link is in view').toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect(pill).toBeVisible();
    await expect(pill).toHaveAttribute('href', '/project/p-1/redesign?view=management#decide');
    const box = (await pill.boundingBox())!;
    expect(Math.round(box.y + box.height), 'the pill stands at the foot').toBe(700 - 16);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(pill, 'back in view, the pill goes').toHaveCount(0);

    // A sticky bar at the foot: the pill rises above it.
    await page.goto('http://choice.test/?bar');
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect(pill).toBeVisible();
    const barTop = await page.locator('[data-test-bar]').evaluate((el) => Math.round(el.getBoundingClientRect().top));
    expect(barTop).toBe(700 - 64);
    await expect.poll(async () => Math.round(((await pill.boundingBox())!.y + (await pill.boundingBox())!.height))).toBeLessThanOrEqual(barTop - 16);

    // Desktop: no pill, whatever the scroll.
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.goto('http://choice.test/');
    await page.evaluate(() => window.scrollTo(0, 1500));
    await page.waitForTimeout(300);
    await expect(pill).toBeHidden();
  });
});
