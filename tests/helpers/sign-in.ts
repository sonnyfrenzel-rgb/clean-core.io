import type { Page } from '@playwright/test';

/**
 * Sign-in through the real landing-page form — the one sequence that used to be
 * copied into every browser spec (test audit, stage 1, 30.09.2026).
 *
 * Stage 2 of that audit (Playwright review, 13.12.2026): the fixed pause after
 * the submit — 4000 ms in most copies, 3500 or 3000 in some, 167 calls — is a
 * wait for the dialog's own outcome now. On success `LandingModals` sends the
 * account on with `router.push('/dashboard')` 850 ms after Firebase has signed
 * it in and persisted the session; the helper returns once the address has left
 * the landing page. A second factor (`?auth=mfa`) or a refusal (the dialog's
 * error strip) is an outcome too, so a spec that signs in to see one of them
 * returns as soon as it shows. Nothing here asserts: a spec that expected a
 * success fails at its own next step, as it did after the pause.
 *
 * Options:
 *   - `alsoGermanLabel`: those four click `Sign In` *or* `Anmelden`;
 *   - `gotoTimeout`: one spec loads the landing page with a raised timeout.
 *
 * What some copies do *after* the sign-in (`window.stop()`, a viewport change,
 * the first navigation into a project) stays in the spec: it is the spec's
 * business, not the sign-in's.
 */
export interface LandingSignInOptions {
  /** Also accept the German submit label ("Anmelden"). Default false. */
  alsoGermanLabel?: boolean;
  /** A timeout for loading `/`; omitted, `page.goto` uses its default. */
  gotoTimeout?: number;
}

/** How long the dialog may take to answer before the spec goes on regardless (a compiling dev server under load). */
export const SIGN_IN_OUTCOME_TIMEOUT_MS = 60_000;

const SUBMIT = 'button[type="submit"]:has-text("Sign In")';
const SUBMIT_OR_GERMAN = 'button[type="submit"]:has-text("Sign In"), button[type="submit"]:has-text("Anmelden")';

/** True once the sign-in has an outcome: the address left the landing, the second factor is asked, or the dialog refused. */
export function signInSettled(): boolean {
  const url = new URL(window.location.href);
  if (url.pathname !== '/') return true;
  if (url.searchParams.get('auth') === 'mfa') return true;
  return document.querySelector('[data-access-dialog] [data-cc-message-strip="error"], [role="dialog"] [data-cc-message-strip="error"]') !== null;
}

/**
 * Waits for the outcome of a submitted sign-in, polling in the page (the address
 * changes by a client push, so neither `load` nor a navigation event marks it
 * reliably). A navigation that replaces the document mid-poll is retried.
 */
export async function waitForSignInOutcome(page: Page, timeout = SIGN_IN_OUTCOME_TIMEOUT_MS): Promise<void> {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const remaining = until - Date.now();
    const settled = await page
      .waitForFunction(signInSettled, undefined, { polling: 100, timeout: Math.max(1, remaining) })
      .then(() => true)
      .catch((e: Error) => (/Execution context was destroyed|navigation/i.test(e.message) ? null : false));
    if (settled !== null) return;
  }
}

export async function signInViaLanding(
  page: Page,
  email: string,
  password: string,
  options: LandingSignInOptions = {},
): Promise<void> {
  const { alsoGermanLabel = false, gotoTimeout } = options;
  if (gotoTimeout === undefined) await page.goto('/');
  else await page.goto('/', { timeout: gotoTimeout });
  // The header's "Sign in" is a link to `?auth=signin`. A click that lands before the landing has hydrated opens
  // nothing on a dev server under load; the address it leads to opens the same dialog on any server.
  await page.click('[data-header-sign-in]');
  if (!(await page.locator('input[type="email"]').isVisible().catch(() => false))) {
    await page.waitForSelector('input[type="email"]', { timeout: 20_000 }).catch(async () => {
      await page.goto('/?auth=signin');
      await page.waitForSelector('input[type="email"]');
    });
  }
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click(alsoGermanLabel ? SUBMIT_OR_GERMAN : SUBMIT);
  await waitForSignInOutcome(page);
}
