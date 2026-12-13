import fs from 'fs';
import path from 'path';
import { test, expect, devices, type Browser, type BrowserContext } from './helpers/test';
import { PUBLIC_SHELL_ROUTES } from '../lib/shell-routes';
import { PHASES } from '../lib/workflow-steps';
import { SIGNED_IN_HINT_KEY } from '../lib/auth-hint';

/**
 * Privacy policy section 7: the public pages contact nobody but clean-core.io
 * before sign-in (`noRequestWithoutSignIn`, lib/legal/open-values.ts). This is
 * the network capture behind that sentence: every request a signed-out visit
 * makes is recorded, and every one has to go to the page's own origin.
 *
 * Twice per page: as a desktop browser, and as an iPhone. The second matters —
 * the Firebase Auth SDK loads Google's sign-in frame (apis.google.com, the
 * project's firebaseapp.com domain) as soon as Auth is initialised on a mobile
 * browser or Safari, which a desktop capture never shows (@firebase/auth
 * `_shouldInitProactively`). In an emulator build the same mistake shows as a
 * request to the Auth emulator on 127.0.0.1:9099, which is another origin too.
 *
 * Each visit runs in a fresh context — no cookies, no storage, so no signed-in
 * hint (lib/auth-hint.ts) — and is watched for at least `MIN_WATCH_MS` after
 * its load event and until the network has been quiet for `QUIET_MS`, so a
 * deferred load is caught as well (see `watchUntilQuiet`).
 *
 * Covered: the landing (also with a legal dialog open, which shares the
 * component with sign-in), the public pages outside the signed-in shell, and
 * every public page inside it (`app/(app)/layout.tsx`: About, Knowledge, Trust,
 * the demo …) — read from lib/shell-routes.ts, so a new public page of the
 * shell is captured without an edit here. `/demo/workspace` needs an account
 * and sends a visitor without the hint to the sign-in dialog; so does
 * `/demo/analyze` in its Business view, where the demo opens since v3.1.0 (AB-2,
 * O10) — both have a test of their own below. `/demo` itself is the public
 * demo showcase since 3.5.0 (app/demo/page.tsx, outside the shell): captured on
 * load, at a step's address and at its end, and walked through all ten steps
 * by a test of its own below. The demo's Analyze stage in IT
 * (`/demo/analyze?view=it`) stays public and is captured with the rest.
 */

/** A route of lib/shell-routes.ts as addresses to visit: a dynamic segment becomes every value the page renders. */
function shellAddresses(route: string): string[] {
  // `analyze` has its own page since v3.1.0 (app/(app)/demo/analyze/page.tsx), see SIGN_IN_FIRST.
  if (route === '/demo/[stage]') return PHASES.filter((phase) => phase.key !== 'analyze').map((phase) => `/demo/${phase.key}`);
  // Only Design has a requirements page (app/(app)/demo/[stage]/requirements/page.tsx).
  if (route === '/demo/[stage]/requirements') return ['/demo/design/requirements'];
  if (route.includes('[')) throw new Error(`no addresses known for ${route} — add them here`);
  return [route];
}

/** Sends a visitor without the hint to sign in, which starts Auth by design; see its own test. */
const SIGN_IN_FIRST = new Set(['/demo/workspace', '/demo/analyze']);

/** A demo address, which a sign-in-first visit is counted on until it leaves for the sign-in. */
const isDemoPath = (pathname: string) => pathname === '/demo' || pathname.startsWith('/demo/');

const SHELL_PAGES = PUBLIC_SHELL_ROUTES.filter((route) => !SIGN_IN_FIRST.has(route)).flatMap(shellAddresses);

const PAGES = [
  '/',
  '/?legal=privacy',
  '/?legal=impressum',
  '/datenschutz',
  '/datenschutz/de',
  '/impressum',
  '/terms',
  '/terms/de',
  '/licenses',
  '/report',
  '/facts',
  '/method/levels',
  '/catalog',
  '/reference-analysis',
  '/whitepaper',
  // The public demo showcase (roadmap 3.5.0 item 8), outside the shell: its start, a step's address and its end.
  '/demo',
  '/demo#step=5',
  '/demo#step=end&lens=it',
  ...SHELL_PAGES,
  // Deep links into the shell: a query and a fragment change nothing.
  '/knowledge?q=clean-core#levels',
  '/how-to#first-run',
  // The demo's Analyze stage in IT: public, as every demo stage (its Business view needs an account).
  '/demo/analyze?view=it',
];

/** A device's context options; the browser type is the suite's (Chromium), only the device is emulated. */
function contextOptions(name: string) {
  const { defaultBrowserType, ...options } = devices[name];
  void defaultBrowserType;
  return options;
}

const PROFILES = {
  desktop: contextOptions('Desktop Chrome'),
  // The user agent is what @firebase/auth reads to decide whether to load Google's frame at once.
  iphone: contextOptions('iPhone 13'),
};

/**
 * How long a visit is watched at least, from its load event. The latest a
 * deferred load can start on these pages is an idle callback with a 2000 ms
 * timeout (the landing mounted its dialogs that way until 3.0; the product's
 * one idle callback today, on Transformation, has 2000 ms too), and Auth's
 * proactive start on a phone runs synchronously when Auth is first asked for.
 * 2500 ms covers the idle timeout with room for the hydration that registers
 * it. Until 13.12.2026 a visit waited for `networkidle` and then a fixed
 * 3000 ms on top, and 500 ms after the scroll: about 4 s of every one of the
 * ~75 visits, 7.4 minutes for the file on run 47145090449.
 */
const MIN_WATCH_MS = 2500;
/** No request open and none started for this long: what `networkidle` means, here as a condition we can repeat. */
const QUIET_MS = 500;
/** A page that never goes quiet is watched this long and then judged on what it asked (as `networkidle` did with its catch). */
const QUIET_CAP_MS = 15_000;

/**
 * Counts the context's open requests and waits until none is open and none has
 * started for `QUIET_MS` — and at least until `notBefore`. A request that starts
 * during the wait restarts the quiet period, so a load chained to a deferred one
 * (an idle callback that imports a chunk that starts Auth) is still inside the
 * window when it asks a foreign origin.
 */
function quietWatcher(context: BrowserContext) {
  let open = 0;
  let last = Date.now();
  const started = () => {
    open += 1;
    last = Date.now();
  };
  const ended = () => {
    open = Math.max(0, open - 1);
    last = Date.now();
  };
  context.on('request', started);
  context.on('requestfinished', ended);
  context.on('requestfailed', ended);
  return async (notBefore: number) => {
    const giveUp = Date.now() + QUIET_CAP_MS;
    for (;;) {
      const now = Date.now();
      if (now >= notBefore && open === 0 && now - last >= QUIET_MS) return;
      if (now >= giveUp && now >= notBefore) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
}

async function foreignRequests(browser: Browser, profile: keyof typeof PROFILES, url: string, baseURL: string) {
  const options = PROFILES[profile];
  const context = await browser.newContext({ ...options, baseURL });
  const own = new URL(baseURL).origin;
  const foreign: string[] = [];
  context.on('request', (request) => {
    const target = request.url();
    if (/^(data|blob|about):/.test(target)) return;
    if (new URL(target).origin !== own) foreign.push(`${request.resourceType()} ${target.split('?')[0]}`);
  });
  const quiet = quietWatcher(context);
  try {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await quiet(Date.now() + MIN_WATCH_MS);
    // A scroll can start what waits for the reader (a lazy image, an observer): watched until quiet again.
    await page.mouse.wheel(0, 2000);
    await quiet(Date.now() + QUIET_MS);
  } finally {
    await context.close();
  }
  return foreign;
}

test("the demo's entry is the public showcase, outside the signed-in shell", () => {
  // `/demo` is captured above as a page of its own; it is no longer the shell's
  // redirect to the demo project's Analyze, which sent a visitor to sign in.
  expect(fs.existsSync(path.resolve(__dirname, '..', 'app', 'demo', 'page.tsx'))).toBe(true);
  expect(fs.existsSync(path.resolve(__dirname, '..', 'app', '(app)', 'demo', 'page.tsx'))).toBe(false);
  expect(PUBLIC_SHELL_ROUTES).not.toContain('/demo');
});

test('walking the whole showcase, step by step to its end, contacts only its own origin', async ({ browser, baseURL }) => {
  test.setTimeout(180000);
  for (const profile of Object.keys(PROFILES) as (keyof typeof PROFILES)[]) {
    const base = baseURL ?? 'http://localhost:3000';
    const context = await browser.newContext({ ...PROFILES[profile], baseURL: base });
    const own = new URL(base).origin;
    const foreign: string[] = [];
    context.on('request', (request) => {
      const target = request.url();
      if (/^(data|blob|about):/.test(target)) return;
      if (new URL(target).origin !== own) foreign.push(`${request.resourceType()} ${target.split('?')[0]}`);
    });
    try {
      const page = await context.newPage();
      await page.goto('/demo', { waitUntil: 'load' });
      await expect(page.locator('[data-showcase-ready="true"]')).toBeAttached({ timeout: 60000 });
      for (let step = 2; step <= 11; step++) {
        await page.keyboard.press('ArrowRight');
        await expect(page.locator('[data-showcase]')).toHaveAttribute('data-showcase-step', step === 11 ? 'end' : String(step));
      }
      await page.waitForTimeout(1500);
    } finally {
      await context.close();
    }
    expect(foreign, `the showcase asked someone other than its own origin (${profile})`).toEqual([]);
  }
});

test.describe('a signed-out visit contacts only its own origin', () => {
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  for (const profile of Object.keys(PROFILES) as (keyof typeof PROFILES)[]) {
    for (const url of PAGES) {
      test(`${url} as ${profile}`, async ({ browser, baseURL }) => {
        const foreign = await foreignRequests(browser, profile, url, baseURL ?? 'http://localhost:3000');
        expect(foreign, `${url} (${profile}) asked someone other than its own origin`).toEqual([]);
      });
    }
  }

  test('opening the sign-in dialog is what loads Auth, and only then', async ({ browser, baseURL }) => {
    // The control for the tests above: on a phone, initialising Auth loads
    // Google's gapi script (apis.google.com) and the sign-in frame — from the
    // project's firebaseapp.com domain, or from the Auth emulator in an emulator
    // build. The open dialog has to cause that, or a capture that finds nothing
    // proves nothing.
    const foreign = await foreignRequests(browser, 'iphone', '/?auth=signin', baseURL ?? 'http://localhost:3000');
    expect(foreign.length, 'the sign-in dialog initialised Auth without a request').toBeGreaterThan(0);
  });

  // `/demo/analyze` is the demo's Analyze, Business since v3.1.0 (components/demo/DemoAnalyzeBusiness.tsx), with
  // the same gate as the demo workspace; both send the reader back to the demo workspace after the sign-in.
  // `/demo` with them while its first stage is Analyze: the redirect is the same visit.
  for (const address of [...SIGN_IN_FIRST]) {
    test(`${address} sends a visitor without the hint to the public demo, and asks nobody on the way`, async ({ browser, baseURL }) => {
      // It needs an account (components/demo/DemoWorkspaceShell.tsx, DemoAnalyzeBusiness.tsx). Without the
      // hint the shell reports "signed out" without starting Auth, and the page
      // moves on to the sign-in dialog — which starts Auth by design, so only
      // the requests made while the address is still the demo's count here.
      const base = baseURL ?? 'http://localhost:3000';
      const context = await browser.newContext({ ...PROFILES.iphone, baseURL: base });
      const own = new URL(base).origin;
      const foreign: string[] = [];
      try {
        const page = await context.newPage();
        context.on('request', (request) => {
          const target = request.url();
          if (/^(data|blob|about):/.test(target)) return;
          if (new URL(target).origin === own) return;
          if (isDemoPath(new URL(page.url()).pathname)) foreign.push(`${request.resourceType()} ${target.split('?')[0]}`);
        });
        await page.goto(address, { waitUntil: 'load' });
        // Owner go 26.11.2026 (Q8): a visitor without an account lands on the public demo, never on sign-in.
        await expect.poll(() => new URL(page.url()).pathname, { timeout: 20000 }).toBe('/demo');
        expect(new URL(page.url()).searchParams.get('auth')).toBeNull();
      } finally {
        await context.close();
      }
      expect(foreign, `${address} asked someone other than its own origin before it sent the visitor to the public demo`).toEqual([]);
    });
  }

  test('a stale signed-in hint costs one Auth start, which removes it', async ({ browser, baseURL }) => {
    // The hint says "an account was signed in here", but there is no session:
    // the shell starts Auth once, Firebase answers "nobody", and the hint goes
    // (lib/firebase-app.ts) — the next visit asks nobody again.
    const base = baseURL ?? 'http://localhost:3000';
    const context = await browser.newContext({ ...PROFILES.iphone, baseURL: base });
    const quiet = quietWatcher(context);
    const own = new URL(base).origin;
    let counting = false;
    const foreign: string[] = [];
    context.on('request', (request) => {
      const target = request.url();
      if (!counting || /^(data|blob|about):/.test(target)) return;
      if (new URL(target).origin !== own) foreign.push(`${request.resourceType()} ${target.split('?')[0]}`);
    });
    try {
      const page = await context.newPage();
      await page.goto('/knowledge', { waitUntil: 'load' });
      await page.evaluate((key) => window.localStorage.setItem(key, '1'), SIGNED_IN_HINT_KEY);
      await page.reload({ waitUntil: 'load' });
      await expect
        .poll(() => page.evaluate((key) => window.localStorage.getItem(key), SIGNED_IN_HINT_KEY), { timeout: 20000 })
        .toBeNull();
      // The shell shows the signed-out control once Firebase has answered.
      await expect(page.locator('[data-shell-sign-in]')).toBeVisible();
      counting = true;
      await page.reload({ waitUntil: 'load' });
      await quiet(Date.now() + MIN_WATCH_MS);
      await expect(page.locator('[data-shell-sign-in]')).toBeVisible();
    } finally {
      await context.close();
    }
    expect(foreign, 'the visit after the stale hint was removed asked someone other than its own origin').toEqual([]);
  });
});
