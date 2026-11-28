/**
 * How the SAP catalog is kept current, said once for /catalog, /facts, /facts.json, /method/levels and llms.txt
 * (roadmap 3.5.5 item (3)).
 *
 * The weekly sync (`.github/workflows/sync-catalog.yml`, Mondays) fetches every catalog file the app ships, the
 * classification file behind Level A–D among them, and rewrites a file only when SAP changed it; the change then
 * reaches the site through review on `dev`. So the date the pages show — the newest `fetchedAt` of the two files
 * (`getCatalogStats`) — is the last change taken in, not the last check: a check that found nothing writes nothing,
 * and there is no date of it to show. A bare "as of" date read as a stale sync; the sentence says what the date is.
 *
 * Pure, no imports.
 */
export const CATALOG_CHECK_SENTENCE =
  "SAP's repository is checked every week; a change SAP makes reaches this catalog after review.";

/** The label of the date beside it. */
export const CATALOG_CHANGE_LABEL = 'Last SAP change taken in';

/** Both in one line, for a page or a text that shows the date. */
export function catalogFreshness(date: string): string {
  return date ? `${CATALOG_CHECK_SENTENCE} ${CATALOG_CHANGE_LABEL}: ${date}.` : CATALOG_CHECK_SENTENCE;
}
