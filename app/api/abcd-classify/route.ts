import { NextResponse } from 'next/server';
import { verifyRequestAuth } from '@/lib/firebase-admin';
import {
  assertSnapshot,
  CatalogSnapshotNotShipped,
  getCatalogSnapshotRef,
  getPartnerClassificationsRef,
  functionModuleCatalogAnswer,
  type CatalogGradedObject,
  getLevelRuleVersion,
  gradeSapObjectUse,
  type FunctionModuleCatalogAnswer,
  type PartnerFunctionModuleAnswer,
  hasNoReleasedApiPath,
} from '@/lib/abap/catalog-service';
import { gradeKey, objectUseFromAccess, type ObjectUse } from '@/lib/abap/abcd-classification';
import { profileCoverage, PROFILE_VERSION, type AssessmentProfile } from '@/lib/assessment-profile';
import { catalogSnapshotKeyFor } from '@/lib/abap/catalog-snapshots';
import { readBoundedRequestJson } from '@/lib/url-validation';

/**
 * Resolve clean core levels — and, since roadmap "SAP-Katalog im
 * Browser-Bundle", the catalog's "no released API path" verdict — for a batch
 * of SAP object names.
 *
 * An entry is either a name — graded from the name alone, keyed by the name, as
 * this route has always answered — or `{ name, use }` for a table the code
 * reads, writes, or depends on as a type, graded for that use and keyed
 * `NAME@use` (`gradeKey`). The use changes the answer for a table like KNA1: C
 * to read it or to name it as a type, D to write it.
 *
 * `noPath` answers a second, use-independent question — `catalog-service.ts`'s
 * `hasNoReleasedApiPath()`, whether the Cloudification Repository shows no
 * released successor and no extension path — keyed by the plain, upper-cased
 * name. It lives in its own map rather than inside `GradedObject` because it
 * does not vary with `use`, and duplicating it under both `NAME@read` and
 * `NAME@write` would invite the two to silently disagree after a future edit.
 * `components/analyze/UsageRiskMatrix.tsx` (via `lib/abap/usage-join.ts`) and
 * `components/workspace/PublicCloudFitPanel.tsx` (via
 * `lib/abap/public-cloud-fit-resolver.ts`) both need exactly this fact and
 * are client components, which is why it is answered here rather than by
 * importing `hasNoReleasedApiPath` where they run.
 *
 * Why a route at all: both lookups run against ~4 MB of generated catalog
 * artifacts. The views that need them are client components, so importing the
 * catalog there would ship both maps to the browser. The client sends names
 * and gets grades (and path facts) back.
 *
 * Read-only over public reference data (the same data /catalog serves without a
 * login), but still auth-gated to match the posture of every other route here
 * and to keep the endpoint from being used as a free bulk catalog dump.
 *
 * **Which snapshot answered (roadmap 7.10, CR-02).** Every answer names the
 * catalog snapshot it was read from — registry key and the digest of the file
 * SAP served — so a grade is never a grade "from the catalog" in general.
 * Two optional fields make the lookup a lookup *under a target profile*:
 *
 *   - `snapshot`: the registry key the caller wants the answer from. A key this
 *     build does not ship is refused (422, `snapshot-not-shipped`) — `latest`
 *     never answers in place of `pce-2023-3`.
 *   - `profile: { edition, release }`: the target. The answer then carries
 *     `coverage` (`lib/assessment-profile.ts`): `covered`, `unconfirmed` with the
 *     sentences saying why (a Private Edition target read against the Public
 *     list, a named release with only a moving snapshot), or — for an edition
 *     nothing can be looked up for — a 422 with the sentence and no grades at
 *     all. A refused profile never comes back as grades with a footnote.
 *
 * **Function modules (roadmap 3.0.6, ADR-081).** `functionModules: string[]`
 * asks a third question: what SAP's files say about each name as a function
 * module (`functionModuleCatalogAnswer`) — SAP's verbatim state, the file, and
 * the sentence a surface may print, or `null` where the catalog does not answer.
 * Never the A–D letter, and never a statement about what a call does at
 * runtime. The workspace's open questions use it so a local call the catalog
 * already answers is not asked again — without the catalog in the browser.
 * Read from the same snapshot as the grades; bounded like `objects`.
 *
 * **Partner classifications (owner decision 13.12.2026).** Grades and function
 * module answers also read the partner classic-API files SAP merges into its
 * repository (`src/partner/`), where SAP's own files are silent. A grade read
 * from one carries `partnerClassification` (namespace, file, commit) and the
 * response names the partner artifact (`partnerClassifications`: directory
 * digest and commit) — the partner's statement, never presented as SAP's.
 */
export const runtime = 'nodejs';

/** Bounded so a single call cannot be used to enumerate the whole catalog. */
const MAX_OBJECTS = 500;

/**
 * The longest object name looked up, after trimming. An object entry whose name is longer is skipped — left out of
 * `grades` and `noPath` — as an entry that is not a name is; skipped rather than refused, so one stray token in a
 * batch the browser extracted from code does not cost the other grades. The bound is a ceiling on the work one entry
 * can cause, not the SAP length rule: the longest name in the shipped catalog files is 30 characters, and a name of
 * 31 to 120 characters is still looked up and simply finds nothing. 120 is the length function module names are cut
 * to below.
 */
const MAX_NAME_LENGTH = 120;

/**
 * The body bound: room for MAX_OBJECTS entries of `{ name, use }` and MAX_OBJECTS function modules at
 * MAX_NAME_LENGTH each, with the snapshot and the profile beside them (about 150 KB at most).
 */
const CLASSIFY_BODY_LIMITS = { maxBytes: 256 * 1024, timeoutMs: 10_000 };

export async function POST(req: Request) {
  const auth = await verifyRequestAuth(req);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const read = await readBoundedRequestJson(req, CLASSIFY_BODY_LIMITS);
  if (read.tooLarge) return NextResponse.json({ error: 'The request is too large.', code: 'too-large' }, { status: 413 });
  // An empty body, or one that is not JSON, is refused with 400 as before.
  if (read.body === null) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  const body: unknown = read.body;

  const rawEntries = (body as { objects?: unknown })?.objects;
  const rawModules = (body as { functionModules?: unknown })?.functionModules;
  if (rawModules !== undefined && !Array.isArray(rawModules)) {
    return NextResponse.json({ error: 'Expected functionModules to be an array of names.' }, { status: 400 });
  }
  const modules = Array.isArray(rawModules) ? rawModules : [];
  if (modules.length > MAX_OBJECTS) {
    return NextResponse.json(
      { error: `Too many function modules (${modules.length}); the limit is ${MAX_OBJECTS}.` },
      { status: 400 },
    );
  }
  // A request for function modules alone needs no objects.
  const entries = rawEntries === undefined && Array.isArray(rawModules) ? [] : rawEntries;
  if (!Array.isArray(entries)) {
    return NextResponse.json(
      { error: 'Expected { objects: Array<string | { name: string; use: "read" | "write" }> }' },
      { status: 400 },
    );
  }
  if (entries.length > MAX_OBJECTS) {
    return NextResponse.json(
      { error: `Too many objects (${entries.length}); the limit is ${MAX_OBJECTS}.` },
      { status: 400 },
    );
  }

  // Which release file answers: the one the caller names, else the one the
  // target reads (pinned Private Edition file for a named release, the
  // edition's moving list otherwise), else the default file.
  const requested = (body as { snapshot?: unknown })?.snapshot;
  const rawProfile = (body as { profile?: unknown })?.profile;
  const p = (rawProfile && typeof rawProfile === 'object' ? rawProfile : {}) as Record<string, unknown>;
  const edition = String(p.edition ?? '');
  const release = typeof p.release === 'string' ? p.release.trim().slice(0, 40) : '';
  let readKey: string | undefined;
  if (requested !== undefined) {
    readKey = typeof requested === 'string' ? requested : String(requested);
    try {
      assertSnapshot(readKey);
    } catch (err) {
      if (err instanceof CatalogSnapshotNotShipped) {
        return NextResponse.json(
          { error: err.message, code: 'snapshot-not-shipped', snapshot: getCatalogSnapshotRef() },
          { status: 422 },
        );
      }
      throw err;
    }
  } else if (rawProfile !== undefined) {
    readKey = catalogSnapshotKeyFor(edition, release);
  }
  const snapshot = getCatalogSnapshotRef(readKey);
  // The engine of the run the levels are shown for (3.5.8, `ENGINE_READS_358_FROM`): the level rule is versioned
  // with the engine, so a run keeps the levels of its own engine. A value that is not a version string is ignored
  // and the release's own rule answers, as it does when none is sent.
  const rawEngine = (body as { engineVersion?: unknown })?.engineVersion;
  const engineVersion = typeof rawEngine === 'string' && /^v?\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(rawEngine.trim()) ? rawEngine.trim() : undefined;
  const lookup = { partner: true, engineVersion };

  // The target, when the caller names one. Built with the snapshot this
  // lookup actually reads and the level rule's own version, so the coverage
  // speaks about this answer and not about an ideal one.
  let coverage: ReturnType<typeof profileCoverage> | null = null;
  if (rawProfile !== undefined) {
    const profile: AssessmentProfile = {
      profileVersion: PROFILE_VERSION,
      edition: edition as AssessmentProfile['edition'],
      release,
      components: [],
      catalogSnapshot: snapshot,
      ruleVersion: `levels ${getLevelRuleVersion(engineVersion).fingerprint}`,
      languageVersions: [],
    };
    coverage = profileCoverage(profile);
    if (coverage.state === 'rejected') {
      return NextResponse.json(
        { error: coverage.sentence, code: 'profile-rejected', snapshot, coverage },
        { status: 422 },
      );
    }
  }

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
    if (!name || name.length > MAX_NAME_LENGTH) continue;
    name = name.toUpperCase();
    const key = gradeKey(name, use);
    if (!grades[key]) grades[key] = gradeSapObjectUse(name, use, readKey, lookup);
    // Keyed by name alone — hasNoReleasedApiPath does not depend on `use`, so
    // one entry serves every use of the same object. Read from the snapshot
    // the grade is read from, so one answer speaks for one catalog.
    if (!(name in noPath)) noPath[name] = hasNoReleasedApiPath(name, readKey);
  }

  const functionModules: Record<string, FunctionModuleCatalogAnswer | PartnerFunctionModuleAnswer | null> = {};
  for (const raw of modules) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim().toUpperCase().slice(0, 120);
    if (!name || name in functionModules) continue;
    functionModules[name] = functionModuleCatalogAnswer(name, readKey, lookup);
  }

  const partnerRef = getPartnerClassificationsRef();
  return NextResponse.json({
    grades,
    noPath,
    snapshot,
    ...(partnerRef ? { partnerClassifications: { sourceSha256: partnerRef.sourceSha256, commit: partnerRef.commit } } : {}),
    ...(Array.isArray(rawModules) ? { functionModules } : {}),
    ...(coverage ? { coverage } : {}),
  });
}
