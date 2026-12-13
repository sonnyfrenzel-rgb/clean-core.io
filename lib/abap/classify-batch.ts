import {
  gradeSapObjectUse,
  hasNoReleasedApiPath,
  type CatalogGradedObject,
  type CatalogLookupOptions,
} from '@/lib/abap/catalog-service';
import { gradeKey, objectUseFromAccess, type ObjectUse } from '@/lib/abap/abcd-classification';

/**
 * The object half of `/api/abcd-classify`, without the request around it: which engine a body names, and the grades
 * and "no released API path" facts for its entries. The route checks the account and the body's bounds, then calls
 * these; a spec calls them directly, so the answer a display gets is testable without a server or an account.
 */

/**
 * The longest object name looked up, after trimming. A longer entry is skipped, as an entry that is not a name is.
 * The bound caps the work one entry can cause; it is not the SAP length rule.
 */
export const MAX_CLASSIFY_NAME_LENGTH = 120;

/**
 * The engine of the run the levels are shown for (3.5.8, `ENGINE_READS_358_FROM`): the level rule is versioned with
 * the engine, so a run keeps the levels of its own engine. A value that is not a version string is ignored and the
 * release's own rule answers, as it does when none is sent.
 */
export function engineVersionOfClassifyBody(body: unknown): string | undefined {
  const raw = (body as { engineVersion?: unknown } | null)?.engineVersion;
  return typeof raw === 'string' && /^v?\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(raw.trim()) ? raw.trim() : undefined;
}

/**
 * Grades keyed by `gradeKey(name, use)` and the no-path fact keyed by the upper-cased name, for every entry that is a
 * name or `{ name, use }`. Read from `readKey`'s snapshot under `lookup`'s level rule.
 */
export function classifyObjectEntries(
  entries: readonly unknown[],
  readKey: string | undefined,
  lookup: CatalogLookupOptions,
): { grades: Record<string, CatalogGradedObject>; noPath: Record<string, boolean> } {
  const grades: Record<string, CatalogGradedObject> = {};
  const noPath: Record<string, boolean> = {};
  for (const raw of entries) {
    let name: string;
    let use: ObjectUse | null = null;
    if (typeof raw === 'string') {
      name = raw;
    } else if (raw && typeof raw === 'object' && typeof (raw as { name?: unknown }).name === 'string') {
      name = (raw as { name: string }).name;
      // Only the two uses the rule knows; anything else is graded from the name.
      use = objectUseFromAccess(String((raw as { use?: unknown }).use ?? ''));
    } else {
      continue;
    }
    name = name.trim();
    if (!name || name.length > MAX_CLASSIFY_NAME_LENGTH) continue;
    name = name.toUpperCase();
    const key = gradeKey(name, use);
    if (!grades[key]) grades[key] = gradeSapObjectUse(name, use, readKey, lookup);
    // Keyed by name alone: hasNoReleasedApiPath does not depend on `use`, so one entry serves every use of the same
    // object. Read from the snapshot the grade is read from, so one answer speaks for one catalog.
    if (!(name in noPath)) noPath[name] = hasNoReleasedApiPath(name, readKey);
  }
  return { grades, noPath };
}
