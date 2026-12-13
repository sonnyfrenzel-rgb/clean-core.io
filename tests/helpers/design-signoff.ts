import { expect, type Locator, type Page } from './test';
import { pageSettled } from './design-rendered';

/**
 * Opens Design's sign-off dialog with "Change target" (`DesignConfirmTarget`) once the page has settled.
 *
 * The flake of run 47145090449 (demo-design.spec.ts:206, design-signoff-dialog.spec.ts:64; Playwright review
 * 13.12.2026): the first click landed and no dialog came, and the retry spent its five minutes on "element was
 * detached from the DOM" and "<html> intercepts pointer events". The cause is NOT established (no trace was kept;
 * deploy.yml uploads them on failure since). Hypothesis, unverified: the dialog's open state lives in the button's own
 * component (`DesignConfirmTarget`), which `card.moreActions` on the Design page unmounts whenever `recorded`,
 * `isOwner` or `outside` flips while the page's reads land, so a click before the last read is lost.
 * So: wait until the page is still (no skeleton, nothing busy, text and element count unchanged for 750 ms), then
 * click; should the dialog still not stand, click again — never while it stands, so a second click can never close
 * or cover it. A button that never opens the dialog still fails, within a minute instead of five.
 */
export async function openSignOff(page: Page, change: Locator, dialog: Locator): Promise<void> {
  await page.waitForFunction(pageSettled, 750, { polling: 150, timeout: 60_000 }).catch(() => undefined);
  await expect(async () => {
    if (!(await dialog.isVisible())) await change.click({ timeout: 10_000 });
    await expect(dialog).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
}
