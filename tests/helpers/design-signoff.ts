import { expect, type Locator, type Page } from './test';
import { pageSettled } from './design-rendered';

/**
 * Opens Design's sign-off dialog with "Change target" (`DesignConfirmTarget`) once the page has settled.
 *
 * Waits until the page is still (no skeleton, nothing busy, text and element count unchanged for 750 ms), then clicks
 * the button once — Playwright's own click waits for it to be attached, visible and enabled — and expects the dialog.
 * A click that lands and opens no dialog fails here: there is no second click. "Change target" stays on the page only
 * while the decided target is inside Design's priced range, so the specs that use it decide a target the side-by-side
 * seed prices (CAP); a target outside it hides the button once the evidence lands.
 */
export async function openSignOff(page: Page, change: Locator, dialog: Locator): Promise<void> {
  await page.waitForFunction(pageSettled, 750, { polling: 150, timeout: 60_000 }).catch(() => undefined);
  await change.click({ timeout: 30_000 });
  await expect(dialog, 'one click on "Change target" opens the sign-off dialog').toBeVisible({ timeout: 15_000 });
}
