import { test, expect } from './helpers/test';
import fs from 'fs';
import path from 'path';
import { seedStageProject, signInThroughForm } from './helpers/seed-project';
import { pageSettled } from './helpers/design-rendered';
import { TYPE_SCALE_PX } from './helpers/design-rules';
import { stageBackLink, stageHref, workspaceBackHref, WORKSPACE_RETURN } from '../lib/workspace-back-href';

/**
 * The seven stages look like one product, and this is what keeps them that way.
 *
 * They did not. Measured before the fix:
 *
 *   analyze         text-4xl             font-extrabold  gray-900   centred
 *   design          text-2xl sm:text-3xl font-bold       gray-900   left
 *   transformation  text-4xl             font-black      gray-900   left
 *   testing         text-3xl md:text-4xl font-black      #0b1c30    left
 *   documentation   text-3xl md:text-4xl font-black      #0b1c30    left, UPPERCASE
 *   delivery        text-3xl md:text-5xl font-black      gray-900   centred, UPPERCASE
 *   tco             text-3xl md:text-4xl font-black      #0b1c30    left, UPPERCASE
 *
 * Three weights, four scales, two inks, two cases, and two stages with no
 * responsive step at all. The title jumped size, weight and colour as the reader
 * moved from one step to the next — which is the kind of difference that makes a
 * seven-stage flow feel like seven tools.
 *
 * The rendered check is the one that matters: a source guard can be satisfied by
 * a component that quietly accepts a `className` override, computed style cannot.
 *
 * Block D (D.9, E-3, ADR-050) moved the one header from the landing scale
 * (30–36 px / 900) to the workspace's: a stage title stands like the project
 * title — `DESIGN.md` §2.3, 22 px / 800, `-0.02em`, `--cc-ink`, as the `h1` —
 * with "Back to workspace" above it and any icon neutral, without the green
 * bubble. "All seven equal" alone would stay green if all seven drifted
 * together, so the rendered test also pins the values themselves.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.resolve(ROOT, rel), 'utf8');

// All seven, including Economics: the rendered comparison used to visit six and
// the test was still called "on all seven", so a TCO-specific ancestor or
// stylesheet could move that title's colour, size, case or spacing unnoticed
// (QA review of 33471220d6e9, bcbe2c770c8a).
const STAGES = ['analyze', 'design', 'transformation', 'documentation', 'testing', 'tco', 'delivery'];

test.describe('one stage header, defined once', () => {
  test('no stage writes its own title', () => {
    const offenders: string[] = [];
    for (const stage of STAGES) {
      const rel = `app/(app)/project/[projectId]/${stage}/page.tsx`;
      const src = read(rel);
      // Markdown renderers map `h1` for *generated content*, which is not a stage
      // title — those carry `{...props}` and are left alone.
      for (const m of src.matchAll(/<h1\s+className="[^"]*"(?!\s*\{\.\.\.props\})/g)) {
        offenders.push(`${stage}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(offenders, `stage titles written by hand:\n${offenders.join('\n')}`).toEqual([]);
  });

  test('the scale lives in StageHeader and nowhere else', () => {
    const header = read('components/StageHeader.tsx');
    expect(header).toContain('data-stage-title');
    // The title role of §1.2 and the ink, on the h1 — not a size of its own.
    expect(header).toMatch(/<h1\s+data-stage-title\s+className="[^"]*\bcc-text-title\b[^"]*\btext-cc-ink\b/);
    // Code only: the doc comment keeps the measured history, class names included.
    const code = header.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code, 'StageHeader writes a size, weight or ink of its own').not.toMatch(
      /\bfont-black\b|\btext-(?:[2-9]xl|gray-\d+|slate-\d+)\b|\bbg-green-/,
    );
    // The way back, above the title (§2.3) — the family's one form (ADR-140, `familyBackLink`).
    expect(header).toContain('familyBackLink(');
    expect(read('lib/messages/navigation.ts')).toContain("'nav.myWorkspace': 'My workspace'");
    expect(code.indexOf('data-stage-back')).toBeGreaterThan(-1);
    expect(code.indexOf('data-stage-back')).toBeLessThan(code.indexOf('data-stage-title'));
    // The view the tool is read in, with the switch where the views differ, on the row of the way back (ADR-105, ADR-126).
    expect(code.indexOf('<StageViewSwitch')).toBeGreaterThan(code.indexOf('data-stage-back'));
    expect(code.indexOf('<StageViewSwitch')).toBeLessThan(code.indexOf('data-stage-title'));
    const sw = read('components/StageViewSwitch.tsx').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(sw, 'the switch is the shared segmented control, no look of its own').toContain('<CcSegmentedControl');
    expect(sw).not.toMatch(/\bfont-black\b|\btext-(?:[2-9]xl|gray-\d+|slate-\d+)\b|\bbg-green-/);
  });

  test('the cc-text-title role is 22 px / 800 / -0.02em (DESIGN.md §1.2, §2.3)', () => {
    const css = read('app/globals.css');
    const role = css.match(/@utility cc-text-title\s*\{([^}]*)\}/);
    expect(role, 'app/globals.css has no cc-text-title role').not.toBeNull();
    expect(role![1]).toMatch(/font-size:\s*22px/);
    expect(role![1]).toMatch(/font-weight:\s*800/);
    expect(role![1]).toMatch(/letter-spacing:\s*-0\.02em/);
  });

  test('the documentation stage has one name (UX-169)', () => {
    // The stepper's label is the title: `stage=` reads it from `PHASES`.
    const src = read('app/(app)/project/[projectId]/documentation/page.tsx');
    expect(src).toContain('<StageHeader stage="documentation"');
    expect(src).not.toContain('Process Blueprint &amp; Mapping');
    expect(read('lib/workflow-steps.ts')).toContain("{ n: 5, key: 'documentation', label: 'Documentation' }");
  });
});

test.describe('every stage renders its title identically', () => {
  let EMAIL = '';
  let PASSWORD = '';
  let PROJECT_ID = '';

  test.beforeAll(async () => {
    // The fixture lives in tests/helpers/seed-project.ts (D.2), shared with the
    // rendered design guard — populated enough that no stage renders an empty
    // state, because an empty state has a different header and the comparison
    // would be vacuous.
    const seeded = await seedStageProject({ prefix: 'stagestyle', acceptTerms: true });
    EMAIL = seeded.email;
    PASSWORD = seeded.password;
    PROJECT_ID = seeded.projectId;
  });

  test('same font, weight, size, spacing, case and ink on all seven', async ({ page }) => {
    test.setTimeout(180 * 1000);
    await page.setViewportSize({ width: 1440, height: 1000 });

    await page.goto('/');
    await page.click('[data-header-sign-in]');
    await page.waitForSelector('input[type="email"]');
    await page.fill('input[type="email"]', EMAIL);
    await page.fill('input[type="password"]', PASSWORD);
    await page.click('button[type="submit"]:has-text("Sign In")');
    await page.waitForTimeout(4000);

    // DESIGN.md §2.3 — the values themselves, not only their agreement.
    // -0.02em of 22 px is -0.44px; rgb(11, 28, 48) is --cc-ink.
    const WANT: Record<string, string> = {
      tag: 'H1', fontSize: '22px', fontWeight: '800', letterSpacing: '-0.44px', textTransform: 'none', color: 'rgb(11, 28, 48)',
    };

    const seen: { stage: string; key: string }[] = [];
    const offSpec: string[] = [];
    for (const stage of STAGES) {
      await page.goto(`/project/${PROJECT_ID}/${stage}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-stage-title]', { timeout: 30000 });
      const title = page.locator('[data-stage-title]').first();
      const m = await title.evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          key: [s.fontSize, s.fontWeight, s.fontFamily, s.letterSpacing, s.textTransform, s.color].join(' | '),
          values: {
            tag: el.tagName, fontSize: s.fontSize, fontWeight: s.fontWeight,
            letterSpacing: s.letterSpacing, textTransform: s.textTransform, color: s.color,
          } as Record<string, string>,
        };
      });
      seen.push({ stage, key: m.key });
      for (const [prop, value] of Object.entries(WANT)) {
        if (m.values[prop] !== value) offSpec.push(`${stage}: ${prop} ${m.values[prop]}, §2.3 wants ${value}`);
      }

      // The family's one way back above the title (ADR-140) — a link, not a button. Opened without a workspace
      // place in the address, every tool leads to My workspace; with one, to that place (`familyBackLink`).
      // The header's: since 3.5.0 the footer draws the same way back at the end of the page (`StageFooter`).
      const back = page.locator('[data-stage-header] [data-stage-back]');
      await expect(back, `${stage} has no way back`).toHaveCount(1);
      await expect(back).toHaveText(/^(My workspace|IT view|Management view|Business view)/);
      expect(await back.evaluate((el) => el.tagName), `${stage}: the way back is not a link`).toBe('A');
      // …and it leads where its kind says (QA 472315d93455, e5483b2e4ca7).
      const kind = await back.getAttribute('data-stage-back');
      const href = await back.getAttribute('href');
      expect(href, `${stage}: "Back to workspace" leads to ${href}`).toBe(
        kind === 'workspace' ? `/project/${encodeURIComponent(PROJECT_ID)}` : '/dashboard',
      );
      // Both boxes in one read: since roadmap 3.0.1 the way back stands from the
      // first render, and a stage that swaps its loading header for the loaded
      // one between two separate reads would compare a detached element.
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const b = document.querySelector('[data-stage-header] [data-stage-back]')?.getBoundingClientRect();
              const t = document.querySelector('[data-stage-title]')?.getBoundingClientRect();
              return Boolean(b && t && b.height > 0 && t.height > 0 && b.bottom <= t.top);
            }),
          { message: `${stage}: "Back to workspace" is not above the title`, timeout: 15000 },
        )
        .toBe(true);

      // An icon, where a stage has one, stands neutral: no surface, --cc-ink-muted. Since 3.5.0 it is the eyebrow's
      // mark before "Tool · …", 16 px (DESIGN.md §2.12, the family frame), no longer a 20 px header icon.
      // Found and measured in one read, as the way back above: a stage that swaps its loading header for the loaded
      // one between a count and a separate read hands the second read a detached node, whose computed style is empty.
      const look = await page.evaluate(() => {
        const el = document.querySelector('[data-stage-icon]');
        if (!el) return null;
        const svg = el.querySelector('svg');
        return {
          background: getComputedStyle(el).backgroundColor,
          width: svg ? getComputedStyle(svg).width : 'no svg',
          color: svg ? getComputedStyle(svg).color : 'no svg',
        };
      });
      if (look) {
        if (look.background !== 'rgba(0, 0, 0, 0)') offSpec.push(`${stage}: the icon sits on a surface (${look.background})`);
        if (look.width !== '16px') offSpec.push(`${stage}: the icon is ${look.width} wide, §2.12 wants 16px`);
        if (look.color !== 'rgb(75, 85, 99)') offSpec.push(`${stage}: the icon is ${look.color}, §2.3 wants --cc-ink-muted`);
      }
    }

    const distinct = [...new Set(seen.map((s) => s.key))];
    expect(
      distinct,
      `stage titles disagree:\n${seen.map((s) => `${s.stage.padEnd(15)} ${s.key}`).join('\n')}`,
    ).toHaveLength(1);
    expect(offSpec, `stage headers off DESIGN.md §2.3:\n${offSpec.join('\n')}`).toEqual([]);
  });
});

/**
 * The scale, not only the title (D.30).
 *
 * "All seven titles agree" says nothing about the rest of the page: a stage
 * could carry a 30 px / 800 heading under its 22 px title, or a model's
 * Markdown at browser defaults, and the comparison above would stay green. So
 * on every stage of a used project, every text a reader sees sits on the
 * §1.2 scale — 11, 12, 13, 14, 15 or 22 px, never heavier than 800 — the page
 * has one title (the stage's `h1`; generated Markdown in `.cc-prose` keeps its
 * own headings, see CLAUDE.md), and no heading is larger than that title.
 *
 * Read out, by identity: the code surface (`CcCodeSurface`, `pre`, `code`) —
 * quoted code has its own mono sizes — chart SVG, whose tick labels Recharts
 * sizes itself, and visually hidden text (a table caption for screen readers).
 */
test.describe('every stage stays on the type scale', () => {
  test('text on the scale, one title, no heading above it — all seven stages', async ({ page }) => {
    test.setTimeout(10 * 60 * 1000);
    const seeded = await seedStageProject({ prefix: 'stagescale', admin: true, acceptTerms: true, rich: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signInThroughForm(page, { email: seeded.email, password: seeded.password });

    const css = read('app/globals.css');
    const role = css.match(/@utility cc-text-title\s*\{([^}]*)\}/)![1];
    const titlePx = parseFloat(role.match(/font-size:\s*([\d.]+)px/)![1]);
    const scale = [...TYPE_SCALE_PX] as number[];
    expect(scale).toContain(titlePx);
    // The one exception DESIGN.md §1.2 names: Analyze's Clean Core Score at
    // `cc-text-hero` (ADR-093) — once, on Analyze, at the utility's own sizes.
    const heroRole = css.match(/@utility cc-text-hero\s*\{([\s\S]*?)\n\}/)![1];
    const heroPx = [...heroRole.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => parseFloat(m[1]));
    expect(heroPx.length).toBeGreaterThan(0);

    const found: string[] = [];
    let measured = 0;
    for (const stage of STAGES) {
      // Analyze's "On this page" bar is its IT page's; its Business view is the map (ADR-109, the map is the page).
      await page.goto(`/project/${seeded.projectId}/${stage}${stage === 'analyze' ? '?view=it' : ''}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.locator('[data-stage-title]').first().waitFor({ timeout: 90_000 });
      await page.waitForFunction(pageSettled, 750, { polling: 150, timeout: 60_000 });
      const r = await page.evaluate(
        ({ scale, titlePx, heroPx, stage }) => {
          const main = document.querySelector('main') ?? document.body;
          const hidden = (el: Element) => {
            const s = getComputedStyle(el);
            if (s.display === 'none' || s.visibility === 'hidden') return true;
            const box = (el as HTMLElement).getBoundingClientRect();
            return box.width <= 1 && box.height <= 1;
          };
          const out: string[] = [];
          let texts = 0;
          let heroes = 0;
          for (const el of Array.from(main.querySelectorAll('*'))) {
            const own = Array.from(el.childNodes)
              .filter((n) => n.nodeType === Node.TEXT_NODE)
              .map((n) => (n.textContent || '').trim())
              .join('');
            if (!own) continue;
            if (el.closest('[data-cc-code-surface], pre, code, svg')) continue;
            if (hidden(el)) continue;
            texts += 1;
            const s = getComputedStyle(el);
            const px = parseFloat(s.fontSize);
            const weight = parseInt(s.fontWeight, 10) || 400;
            const what = `<${el.tagName.toLowerCase()} class="${(el.getAttribute('class') || '').slice(0, 60)}"> "${own.slice(0, 40)}"`;
            const hero = stage === 'analyze' && el.matches('[data-analyze-score-value]') && heroPx.includes(px);
            if (hero) heroes += 1;
            else if (!scale.includes(px)) out.push(`${px}px off the scale — ${what}`);
            if (weight > 800) out.push(`weight ${weight} — ${what}`);
          }
          for (const h of Array.from(main.querySelectorAll('h1, h2, h3, h4, h5, h6'))) {
            if (hidden(h) || h.hasAttribute('data-stage-title')) continue;
            const what = `<${h.tagName.toLowerCase()}> "${(h.textContent || '').trim().slice(0, 40)}"`;
            if (h.tagName === 'H1' && !h.closest('.cc-prose')) out.push(`a second page title — ${what}`);
            if (parseFloat(getComputedStyle(h).fontSize) > titlePx) out.push(`a heading larger than the title — ${what}`);
          }
          if (heroes > 1) out.push(`${heroes} hero figures — the score is the one`);
          return { out, texts };
        },
        { scale, titlePx, heroPx, stage },
      );
      measured += r.texts;
      for (const line of r.out) found.push(`${stage}: ${line}`);
    }
    expect(measured, 'nothing measured — the check would be vacuous').toBeGreaterThan(200);
    expect(found, 'text off DESIGN.md §1.2 on a stage').toEqual([]);
  });
});

/**
 * The "On this page" bar sits in the same place on every tool that has one
 * (ADR-091) — the rendered half of `tests/page-anchor-guard.spec.ts`.
 *
 * The four bars it replaced each stood somewhere else: Analyze's inside the
 * findings (sticky only until the list ended), Transformation's and Testing's
 * bled into the gutter with negative margins, Delivery's had its own surface.
 * Here, on a used project at desktop width: the bar starts at the frame's x
 * and spans the frame, sticks under the shell bar and the tool's pinned head, says
 * "On this page", stands above every section it names, and is still in view
 * after scrolling to the last of them. Economics carries one since ADR-128 (mock-up E6), Design since it joined the
 * family frame (ADR-130, ADR-140: the shared "On this page" bar on every tool).
 */
test.describe('the "On this page" bar stands in the same place on every tool', () => {
  test('same x, full width, sticky under the shell bar, above its sections — Design included', async ({ page }) => {
    test.setTimeout(6 * 60 * 1000);
    const seeded = await seedStageProject({ prefix: 'stagebar', admin: true, acceptTerms: true, rich: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signInThroughForm(page, { email: seeded.email, password: seeded.password });

    const WITH_BAR = ['analyze', 'design', 'transformation', 'testing', 'tco', 'delivery'];
    const offSpec: string[] = [];
    for (const stage of STAGES) {
      await page.goto(`/project/${seeded.projectId}/${stage}${stage === 'analyze' ? '?view=it' : ''}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.locator('[data-stage-title]').first().waitFor({ timeout: 90_000 });
      await page.waitForFunction(pageSettled, 750, { polling: 150, timeout: 60_000 });
      const bars = page.locator('[data-page-anchors]');
      if (!WITH_BAR.includes(stage) && stage !== 'documentation') {
        await expect(bars, `${stage} carries an anchor bar (ADR-091 says none)`).toHaveCount(0);
        continue;
      }
      // Documentation draws its chapter bar once a description is on record.
      if (stage === 'documentation' && (await bars.count()) === 0) continue;
      await expect(bars, `${stage}: no "On this page" bar`).toHaveCount(1);
      const m = await page.evaluate(() => {
        const bar = document.querySelector('[data-page-anchors]') as HTMLElement;
        const frame = document.querySelector('[data-stage-frame]') as HTMLElement;
        const b = bar.getBoundingClientRect();
        const f = frame.getBoundingClientRect();
        const s = getComputedStyle(bar);
        const targets = Array.from(bar.querySelectorAll('a[href^="#"]')).map((a) => (a.getAttribute('href') || '').slice(1));
        const missing = targets.filter((id) => !document.getElementById(id));
        const tops = targets.map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity);
        // Owner 26.11.2026: the bar is flush with the frame, outer edge on the frame's edge (no bleed into the gutter).
        return {
          left: b.left, width: b.width, frameLeft: f.left, frameWidth: f.width, height: b.height,
          position: s.position, top: s.top, text: bar.textContent || '', missing, targets,
          // Since 3.6.1 the bar sticks under the tool's pinned head: 56 px of shell bar and `--cc-stage-pin`.
          pin: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cc-stage-pin')) || 0,
          aboveAll: tops.every((top) => top >= b.bottom - 1),
        };
      });
      if (Math.abs(m.left - m.frameLeft) > 1) offSpec.push(`${stage}: the bar starts at x=${m.left}, the frame at ${m.frameLeft}`);
      if (Math.abs(m.width - m.frameWidth) > 1) offSpec.push(`${stage}: the bar is ${m.width} px wide, the frame ${m.frameWidth}`);
      if (m.position !== 'sticky' || Math.abs(parseFloat(m.top) - (56 + m.pin)) > 1 || m.pin < 30) {
        offSpec.push(`${stage}: the bar is ${m.position} at ${m.top}, wants sticky at 56px + the pinned head (${m.pin}px)`);
      }
      if (Math.abs(m.height - 48) > 1) offSpec.push(`${stage}: the bar is ${m.height} px high, wants the 48 px strip of ADR-126 (3)`);
      if (!m.text.includes('On this page')) offSpec.push(`${stage}: the bar does not say "On this page"`);
      if (m.missing.length) offSpec.push(`${stage}: the bar names sections that are not on the page: ${m.missing.join(', ')}`);
      if (!m.aboveAll) offSpec.push(`${stage}: the bar stands below a section it names`);

      // Still in view at the last section it names: it was not left behind in a container that ended earlier.
      const last = m.targets.at(-1);
      if (last) {
        await page.evaluate((id) => document.getElementById(id)?.scrollIntoView({ block: 'start' }), last);
        await page.waitForTimeout(300);
        // Since 3.6.1 the tool's head row and tool row stay under the shell bar (`[data-stage-head-pin]`, replacing the
        // slim head of 3.5.4), and the bar right under them. Both strips are measured, so neither can drift alone.
        const at = await page.evaluate(() => {
          const pin = document.querySelector('[data-stage-head-pin]') as HTMLElement | null;
          const r = pin?.getBoundingClientRect();
          return {
            top: (document.querySelector('[data-page-anchors]') as HTMLElement).getBoundingClientRect().top,
            pin: r && r.height > 0 ? { top: r.top, bottom: r.bottom } : null,
          };
        });
        if (!at.pin) offSpec.push(`${stage}: scrolled to #${last}, the pinned head does not stand`);
        else if (Math.abs(at.pin.top - 56) > 2) offSpec.push(`${stage}: scrolled to #${last}, the pinned head is at y=${at.pin.top}, not under the shell bar`);
        if (Math.abs(at.top - (at.pin ? at.pin.bottom : 56)) > 2) offSpec.push(`${stage}: scrolled to #${last}, the bar is at y=${at.top}, not under the head`);
      }
    }
    expect(offSpec, 'the "On this page" bar is off its place').toEqual([]);
  });
});

test.describe('"Back to workspace" leads to the view and layer the stage was opened from (QA 472315d93455, e5483b2e4ca7)', () => {
  test('view and layer are kept, anything unknown is dropped, and the way back is always the workspace', () => {
    expect(workspaceBackHref({ projectId: 'p-1', search: '?view=it&from=it-answers-heading' })).toBe(
      '/project/p-1/analyze?view=it#analyze-answer',
    );
    // Since 3.5.0 the workspace page is a redirect (AB-11): the way back lands on Analyze directly.
    expect(workspaceBackHref({ projectId: 'p-1', search: '' })).toBe('/project/p-1/analyze');
    // A view the workspace does not know, and a layer id that is not an id, are dropped.
    expect(workspaceBackHref({ projectId: 'p-1', search: '?view=admin&from=%3Cscript%3E' })).toBe('/project/p-1/analyze');
    expect(workspaceBackHref({ projectId: 'p 1', search: '' })).toBe('/project/p%201/analyze');
    // Roadmap 3.0.1 (ADR-061): every account has the workspace, so no reader is
    // sent to the dashboard by "Back to workspace" any more.
    expect(workspaceBackHref({ projectId: 'p-1', search: '?view=it' })).toBe('/project/p-1/analyze?view=it');
  });

  test('a workspace account is never sent to the dashboard — no account is, any more (f8d5367e0a00, ba5d2cdeda03)', () => {
    // The wrong way used to be possible while the profile loaded, because the
    // way back depended on the account. Since roadmap 3.0.1 (ADR-061) it does
    // not: the link is the workspace's from the first render, for every reader.
    expect(stageBackLink({ projectId: 'p-1', search: '?view=it' })).toEqual({ kind: 'link', href: '/project/p-1/analyze?view=it' });
    expect(stageBackLink({ projectId: 'p-1', search: '' })).toEqual({ kind: 'link', href: '/project/p-1/analyze' });
    expect(stageBackLink({ projectId: '', search: '' })).toEqual({ kind: 'none' });
    // …and the header and footer render from that decision, not from a second
    // copy of it, and neither reads the profile to make it.
    for (const rel of ['components/StageHeader.tsx', 'components/StageFooter.tsx']) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      // Both draw the family's one way back (ADR-140); the header adds the demo's flag.
      expect(src, rel).toMatch(/familyBackLink\(\{ projectId, search(, demo)?, toMyWorkspace/);
      expect(src, rel).not.toContain('workspaceBackHref(');
      expect(src, `${rel} decides the way back by account`).not.toContain('useUserProfile');
      expect(src, `${rel} still knows a dashboard way back`).not.toContain("'/dashboard'");
    }
    // The family's one way back (ADR-140, `familyBackLink`): My workspace by default and for the project's entry
    // (Analyze, Business — ADR-109, the page's own prop), the workspace's place while the address carries one;
    // decided by the address and the page, never by the account.
    const header = fs.readFileSync(path.join(process.cwd(), 'components/StageHeader.tsx'), 'utf8');
    expect(header).toContain('familyBackLink({ projectId, search, demo, toMyWorkspace: backToMyWorkspace })');
    expect(header).toContain('href={way.href}');
    expect(fs.readFileSync(path.join(process.cwd(), 'components/StageFooter.tsx'), 'utf8')).not.toContain('myWorkspaceHref');
  });

  test('the way in carries what the way back reads — the three workspace links, round trip (D.29)', () => {
    // Toolbar, status line and "Next step" link into a stage with the view and
    // their own place on the page; "Back to workspace" on that stage then
    // returns to exactly that view and place.
    for (const from of Object.values(WORKSPACE_RETURN)) {
      for (const view of ['business', 'it', 'management'] as const) {
        const href = stageHref({ base: '/project/p-1', path: 'design', view, from });
        expect(href).toBe(`/project/p-1/design?view=${view}&from=${from}`);
        const search = href.slice(href.indexOf('?'));
        // The workspace's return points are the tool header's now (AB-11): back to Analyze in that view, at its top.
        expect(workspaceBackHref({ projectId: 'p-1', search })).toBe(`/project/p-1/analyze${view === 'business' ? '?view=business' : `?view=${view}`}`);
      }
    }
    // The demo has no workspace to return to, and an unknown view is dropped.
    expect(stageHref({ base: '/demo', path: 'tco' })).toBe('/demo/tco');
    expect(stageHref({ base: '/project/p-1', path: 'tco', view: 'admin', from: WORKSPACE_RETURN.tools })).toBe('/project/p-1/tco');
    // And the two components build their links through it, not by hand.
    for (const rel of ['ToolBar', 'StatusLine']) {
      const src = fs.readFileSync(path.join(process.cwd(), `components/workspace/${rel}.tsx`), 'utf8');
      expect(src, `${rel} builds its stage link by hand`).toMatch(/href=\{stageHref\(\{/);
    }
  });
});
