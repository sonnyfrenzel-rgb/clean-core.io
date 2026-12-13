import { test as base } from '@playwright/test';

/**
 * The `test` every spec that opens a page imports instead of Playwright's own
 * (roadmap 3.0.18, the emulator's abandoned-channel hang).
 *
 * Playwright's built-in `context` fixture closes the browser context with its
 * pages still open. Closing a context tears the pages down without a
 * `pagehide`, so the handler in `lib/firebase.ts` that terminates Firestore on
 * the way out — and with it sends WebChannel's `TYPE=terminate` — never runs at
 * the end of a test. Every test that used `page` left its last page's Firestore
 * channel open in the emulator, with its listeners, for the rest of the run;
 * enough of them and the emulator stops answering.
 *
 * The fix sits in front of that teardown: this `context` wraps the built-in one
 * and, after the test and after the `page` fixture is done with it, closes every
 * page the context still has. `page.close()` does fire `pagehide`, so each page
 * says goodbye to the emulator before the context goes. It wraps `context`
 * rather than being an `auto` fixture so a spec that never opens a browser still
 * does not get one; a spec that uses `page` uses `context` through it.
 *
 * `runBeforeUnload: false` keeps a page with a "leave this page?" prompt from
 * holding the teardown. A page that is already closed, or crashed, must never
 * fail a test that passed, so every close is wrapped.
 *
 * tests/test-helper-guard.spec.ts keeps every spec that uses `page` or
 * `context` on this import, and proves that the close fires `pagehide`.
 */
/**
 * Analyze's start mode (ADR-146) plays its opening screen and its guide on the first open of a project in a browser —
 * and every test's browser is a new one. A spec about something else would wait behind the opening or find the
 * guide's card between the title and the answer, so in every context of the suite each project reads as opened and
 * the guide as given. A spec about the start mode switches this off with `cc.test.start-mode = on` in `localStorage`
 * (tests/analyze-start-mode-rendered.spec.ts); the product reads no such key.
 */
export function settleStartMode(): void {
  try {
    const marked = Storage.prototype as Storage & { __ccStartModeSettled?: boolean };
    if (marked.__ccStartModeSettled) return;
    marked.__ccStartModeSettled = true;
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (this: Storage, key: string): string | null {
      if (this === window.localStorage && original.call(this, 'cc.test.start-mode') !== 'on') {
        if (key.startsWith('cc.analyze.opened.') || key === 'cc.analyze.guide.done') return '1';
      }
      return original.call(this, key);
    };
  } catch {
    // no storage in this frame: nothing to settle
  }
}

export const test = base.extend<object, object>({
  // Contexts a spec makes itself (`browser.newContext()`, `browser.newPage()`) are settled as well.
  browser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (...args: Parameters<typeof browser.newContext>) => {
        const made = await newContext(...args);
        await made.addInitScript(settleStartMode);
        return made;
      };
      await use(browser);
      browser.newContext = newContext;
    },
    { scope: 'worker' },
  ],
  context: async ({ context }, use) => {
    await context.addInitScript(settleStartMode);
    // eslint-disable-next-line react-hooks/rules-of-hooks -- Playwright's `use`, not React's
    await use(context);
    for (const page of context.pages()) {
      try {
        await page.close({ runBeforeUnload: false });
      } catch {
        // already closed or crashed — nothing left to say goodbye
      }
    }
  },
});

export * from '@playwright/test';
