/**
 * SAP Cloudification Repository — schema, release registry, normalizer.
 *
 * Source: https://github.com/SAP/abap-atc-cr-cv-s4hc (the same content SAP's
 * own ATC check "Usage of Released APIs (Cloudification Repository)" consumes).
 *
 * The sync script (scripts/sync-cloudification-repo.ts) fetches the raw JSON,
 * normalizes it via this module and writes a compact generated artifact to
 * lib/abap/generated/. The catalog-service merges that artifact underneath the
 * hand-curated SAP_API_CATALOG (curated entries always win — they carry
 * field-level knowledge the repository does not have).
 *
 * NOTE (license/attribution): verify the repository LICENSE before shipping and
 * keep the source URL + commit reference in the generated artifact and in the
 * Audit Pack model card for traceability.
 */

/* ---------- raw schema (formatVersion 1) ---------- */

export interface CrSuccessor {
  tadirObject: string;   // e.g. DDLS, CLAS, FUNC, SRVD
  tadirObjName: string;  // e.g. I_PRODUCT
  objectType: string;
  objectKey: string;
}

export interface CrObjectReleaseInfo {
  tadirObject: string;           // TABL, VIEW, CLAS, FUNC, INTF, DDLS, BDEF, CHKV ...
  tadirObjName: string;          // e.g. MARA
  objectType: string;
  objectKey: string;
  softwareComponent?: string;
  applicationComponent?: string;
  state: string;                 // 'released' | 'deprecated' | 'decommissioned' | 'notReleased' ... (kept verbatim)
  successorClassification?: 'oneObject' | 'multipleObjects' | 'concept' | string;
  successors?: CrSuccessor[];
  successorConceptName?: string; // when successorClassification === 'concept'
}

export interface CrFile {
  formatVersion: string;
  objectReleaseInfo: CrObjectReleaseInfo[];
}

/**
 * Second file in the same repository: objectClassifications_SAP.json
 * (formatVersion 2). It classifies objects SAP has NOT released, which is what
 * separates clean core level B from level D:
 *
 *   classicAPI - documented, generally upgrade-stable classic API  -> level B
 *   noAPI      - not intended for customer use                     -> level D
 *
 * The two files are near-disjoint (196 of 8,588 entries overlap), so this is
 * additional coverage, not a restatement of objectReleaseInfo*.json.
 *
 * Structural trap: for FUGR entries `tadirObjName` is the function GROUP and
 * `objectKey` is the function MODULE. Custom code calls the module
 * (CALL FUNCTION 'BAPI_...'), so the module is the unit worth indexing.
 */
export interface CrObjectClassification {
  tadirObject: string;   // FUGR, CLAS, INTF, DDLS
  tadirObjName: string;  // function GROUP for FUGR; object name otherwise
  objectType: string;    // FUNC, CLAS, INTF, CDS_STOB
  objectKey: string;     // function MODULE for FUGR; object name otherwise
  softwareComponent?: string;
  applicationComponent?: string;
  state: string;         // 'classicAPI' | 'noAPI' (kept verbatim)
  labels?: string[];     // e.g. 'remote-enabled', 'transactional-consistent'
  successors?: CrSuccessor[];
}

export interface CrClassificationFile {
  formatVersion: string;
  objectClassifications: CrObjectClassification[];
}

/* ---------- release registry ---------- */

export type CatalogRelease = 'latest' | 'pce-latest' | `pce-${string}`;

const RAW_BASE = 'https://raw.githubusercontent.com/SAP/abap-atc-cr-cv-s4hc/main/src';

/** Well-known release files. PCE (Private Cloud Edition / on-prem) files are versioned. */
export const RELEASE_FILES: Record<string, string> = {
  'latest': `${RAW_BASE}/objectReleaseInfoLatest.json`,        // SAP Cloud ERP (Public)
  'pce-latest': `${RAW_BASE}/objectReleaseInfo_PCELatest.json`, // latest Private edition
  'btp-latest': `${RAW_BASE}/objectReleaseInfo_BTPLatest.json`, // SAP BTP ABAP environment
  // Pinned PCE releases. The clean core level of an object is release-dependent:
  // something released in 2025 is still unreleased against a 2023 target.
  'pce-2025-2': `${RAW_BASE}/objectReleaseInfo_PCE2025_2.json`, // 2025 FPS02 (owner decision 13.12.2026)
  'pce-2025-1': `${RAW_BASE}/objectReleaseInfo_PCE2025_1.json`,
  'pce-2025-0': `${RAW_BASE}/objectReleaseInfo_PCE2025_0.json`,
  'pce-2023-3': `${RAW_BASE}/objectReleaseInfo_PCE2023_3.json`,
  // formatVersion 2 - classicAPI / noAPI classification (see CrClassificationFile).
  'classifications-sap': `${RAW_BASE}/objectClassifications_SAP.json`,
  // formatVersion 2 as well, but a DIRECTORY of files, one per partner namespace
  // (objectClassifications_<NS>.json) - see PARTNER_RELEASE below.
  'classifications-partner': `${RAW_BASE}/partner/`,
};

/** Registry keys whose file uses the formatVersion 2 classification schema. */
export const CLASSIFICATION_RELEASES = new Set(['classifications-sap']);

/* ---------- partner classifications (owner decision 13.12.2026) ---------- */

/**
 * `src/partner/` holds one formatVersion 2 file per partner namespace -
 * objectClassifications_EBY.json for /EBY/, objectClassifications_OTX.json for
 * /OTX/ and so on. A partner generates its file with SAP's report
 * SYCM_API_CLASSIFICATION_MANAGR (SAP Note 3630552) and offers it to SAP as a
 * pull request; SAP merges it. So the statement in each file is the PARTNER's
 * classification of its own objects, merged by SAP - never SAP's own. Every
 * surface that shows a grade from it says so (`partner-classification.ts`).
 *
 * SAP's README requires each file to list "only objects in own namespace". The
 * normalizer enforces that rather than trusting it: an entry outside the file's
 * own namespace is dropped and named in `meta.files[].rejected`, so a partner
 * file can never speak for an SAP object, a customer object or another
 * partner's namespace.
 */
export const PARTNER_RELEASE = 'classifications-partner';

/** The repository path of the partner directory, for the GitHub contents API. */
export const PARTNER_DIR_PATH = 'src/partner';

/** File names the sync accepts from the partner directory; the capture is the namespace. */
export const PARTNER_FILE_NAME = /^objectClassifications_([A-Z0-9]{1,30})\.json$/;

/** SAP's template in the same directory: `{ "formatVersion": "2" }` and nothing else. */
export const PARTNER_TEMPLATE_FILE = 'objectClassifications_NAMESPACE.json';

/** Repository coordinates; the sync fetches every file at one resolved commit. */
export const CR_REPO = 'SAP/abap-atc-cr-cv-s4hc';

/** The raw URL of a registry entry at a pinned commit (the registry itself names `main`). */
export function rawUrlAtCommit(registryUrl: string, commit: string): string {
  return registryUrl.replace('/abap-atc-cr-cv-s4hc/main/', `/abap-atc-cr-cv-s4hc/${commit}/`);
}

/* ---------- normalized, compact artifact ---------- */

export interface NormalizedSuccessor {
  name: string;          // I_PRODUCT
  tadir: string;         // DDLS
}

export interface NormalizedEntry {
  /** verbatim repo state, upper-cased key is the object name */
  state: string;
  tadir: string;                       // object's own tadir type
  successors?: NormalizedSuccessor[];  // absent when none
  conceptNote?: string;                // successorClassification === 'concept'
  appComponent?: string;
  labels?: string[];                   // classification file only
  /** Partner artifact only: the namespace whose file states this entry, e.g. 'EBY'. */
  partner?: string;
}

/** One partner file as the partner artifact records it. */
export interface PartnerFileMeta {
  file: string;          // objectClassifications_EBY.json
  namespace: string;     // EBY
  sha256: string;        // of the raw file SAP served
  entries: number;       // entries kept
  /** Entries dropped because they lie outside the file's own namespace. */
  rejected?: string[];
}

export interface CloudificationArtifact {
  meta: {
    source: string;        // raw URL fetched
    release: string;       // registry key
    formatVersion: string;
    fetchedAt: string;     // ISO
    sourceSha256: string;  // hash of the raw file for traceability
    entryCount: number;
    /**
     * The upstream commit the files were fetched at (since 13.12.2026). Written
     * by the sync with the content; a commit that changes nothing in a file does
     * not rewrite it, so this is the commit the content was last taken from.
     */
    commit?: string;
    /** Partner artifact only: every partner file, with its own digest. */
    files?: PartnerFileMeta[];
  };
  /** objectName (UPPER) -> entry. Filtered to relevant tadir types. */
  entries: Record<string, NormalizedEntry>;
}

/** Tadir types relevant to the evidence scanner / router. Keeps the artifact small. */
export const RELEVANT_TADIR = new Set(['TABL', 'VIEW', 'DDLS', 'CLAS', 'INTF', 'FUNC', 'SRVD', 'SRVB']);

export function normalizeCrFile(
  raw: CrFile,
  meta: { source: string; release: string; sourceSha256: string },
): CloudificationArtifact {
  const entries: Record<string, NormalizedEntry> = {};

  for (const o of raw.objectReleaseInfo ?? []) {
    if (!RELEVANT_TADIR.has((o.tadirObject || '').toUpperCase())) continue;
    const key = (o.tadirObjName || '').toUpperCase();
    if (!key) continue;

    const entry: NormalizedEntry = {
      state: o.state || 'unknown',
      tadir: (o.tadirObject || '').toUpperCase(),
    };
    if (o.successors?.length) {
      entry.successors = o.successors.map((s) => ({
        name: (s.tadirObjName || '').toUpperCase(),
        tadir: (s.tadirObject || '').toUpperCase(),
      }));
    }
    if (o.successorClassification === 'concept' && o.successorConceptName) {
      entry.conceptNote = o.successorConceptName;
    }
    if (o.applicationComponent) entry.appComponent = o.applicationComponent;

    // De-dup: last write wins (repo occasionally lists variants; verbatim keep is fine)
    entries[key] = entry;
  }

  return {
    meta: {
      source: meta.source,
      release: meta.release,
      formatVersion: raw.formatVersion || '1',
      fetchedAt: new Date().toISOString(),
      sourceSha256: meta.sourceSha256,
      entryCount: Object.keys(entries).length,
    },
    entries,
  };
}

/**
 * Normalizer for objectClassifications_SAP.json (formatVersion 2).
 *
 * Produces the same artifact shape as normalizeCrFile() so the sync script, the
 * change detection and the catalog service all stay on one code path.
 *
 * Keying rule: FUGR entries are indexed by `objectKey` (the function module),
 * every other type by `tadirObjName` (where name and key are identical anyway —
 * verified across all 1,744 CLAS, 1,340 INTF and 258 DDLS entries).
 */
export function normalizeClassificationFile(
  raw: CrClassificationFile,
  meta: { source: string; release: string; sourceSha256: string },
): CloudificationArtifact {
  const entries: Record<string, NormalizedEntry> = {};

  for (const o of raw.objectClassifications ?? []) {
    const isFunctionGroup = (o.tadirObject || '').toUpperCase() === 'FUGR';
    // Resolve to the tadir type the evidence scanner actually looks up: a FUGR
    // row describes a function module, so it is indexed as FUNC.
    const tadir = (isFunctionGroup ? 'FUNC' : o.tadirObject || '').toUpperCase();
    if (!RELEVANT_TADIR.has(tadir)) continue;

    const key = ((isFunctionGroup ? o.objectKey : o.tadirObjName) || '').toUpperCase();
    if (!key) continue;

    const entry: NormalizedEntry = {
      state: o.state || 'unknown',
      tadir,
    };
    if (o.successors?.length) {
      entry.successors = o.successors.map((s) => ({
        name: (s.tadirObjName || '').toUpperCase(),
        tadir: (s.tadirObject || '').toUpperCase(),
      }));
    }
    if (o.applicationComponent) entry.appComponent = o.applicationComponent;
    if (o.labels?.length) entry.labels = o.labels;

    entries[key] = entry;
  }

  return {
    meta: {
      source: meta.source,
      release: meta.release,
      formatVersion: raw.formatVersion || '2',
      fetchedAt: new Date().toISOString(),
      sourceSha256: meta.sourceSha256,
      entryCount: Object.keys(entries).length,
    },
    entries,
  };
}

/**
 * One raw partner file as the sync fetched it. `raw` is the parsed JSON, not yet
 * trusted - `normalizePartnerFiles` checks its shape.
 */
export interface RawPartnerFile {
  file: string;
  raw: unknown;
  sha256: string;
}

/**
 * The partner directory as ONE artifact (`cloudification-repo.classifications-partner.json`),
 * same shape as the other two so the sync, the change detection and the catalog
 * service stay on one code path. Each entry carries the namespace of the file
 * that states it (`partner`), and `meta.files` the digest of every file.
 *
 * `meta.sourceSha256` is the directory's digest, taken by the sync over
 * `partnerDirectoryDigestInput` (this module stays free of imports).
 *
 * Fails loudly - throws - on a file name the registry does not accept, on a file
 * without `objectClassifications[]` (SAP's template excepted), and on a key two
 * files claim. Drops, and records in `meta.files[].rejected`, an entry outside
 * its file's own namespace.
 */
export function normalizePartnerFiles(
  files: RawPartnerFile[],
  meta: { source: string; sourceSha256: string; commit?: string },
): CloudificationArtifact {
  const entries: Record<string, NormalizedEntry> = {};
  const fileMeta: PartnerFileMeta[] = [];

  for (const f of [...files].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))) {
    if (f.file === PARTNER_TEMPLATE_FILE) continue;
    const m = PARTNER_FILE_NAME.exec(f.file);
    if (!m) throw new Error(`Unexpected partner file name '${f.file}' - expected objectClassifications_<NAMESPACE>.json.`);
    const namespace = m[1];
    const file = f.raw as CrClassificationFile;
    if (!file || typeof file !== 'object' || !Array.isArray(file.objectClassifications)) {
      throw new Error(`Unexpected schema in partner file '${f.file}' (missing objectClassifications[]) - repo format may have changed.`);
    }
    const one = normalizeClassificationFile(file, { source: f.file, release: PARTNER_RELEASE, sourceSha256: f.sha256 });
    const prefix = `/${namespace}/`;
    const rejected: string[] = [];
    let kept = 0;
    for (const [key, entry] of Object.entries(one.entries)) {
      if (!key.startsWith(prefix) || key.length <= prefix.length) {
        rejected.push(key);
        continue;
      }
      if (entries[key]) throw new Error(`Partner object ${key} is listed by both '${entries[key].partner}' and '${namespace}'.`);
      entries[key] = { ...entry, partner: namespace };
      kept += 1;
    }
    fileMeta.push({ file: f.file, namespace, sha256: f.sha256, entries: kept, ...(rejected.length ? { rejected: rejected.sort() } : {}) });
  }

  return {
    meta: {
      source: meta.source,
      release: PARTNER_RELEASE,
      formatVersion: '2',
      fetchedAt: new Date().toISOString(),
      sourceSha256: meta.sourceSha256,
      entryCount: Object.keys(entries).length,
      ...(meta.commit ? { commit: meta.commit } : {}),
      files: fileMeta,
    },
    entries,
  };
}

/** The digest input of the partner directory: every file's name and digest, in name order, one per line. */
export function partnerDirectoryDigestInput(files: Array<{ file: string; sha256: string }>): string {
  return [...files]
    .filter((f) => f.file !== PARTNER_TEMPLATE_FILE)
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
    .map((f) => `${f.file}:${f.sha256}`)
    .join('\n');
}

/* ---------- released class names for the body guard of the transformation (acceptance run 4) ---------- */

/**
 * The released-class list the transformation's body guard reads (`lib/transformation/markers.ts`): the names of
 * the classes SAP marks `released` in the `latest` (ABAP Cloud) list, lower-case and sorted — ~1,400 names, 9 kB
 * gzip, so the engine chunk can carry it where the 3 MB catalog never travels (tests/client-catalog-boundary.spec.ts).
 * Written beside the catalog by `scripts/sync-cloudification-repo.ts` whenever `latest` is synced.
 */
export interface ReleasedClassList {
  meta: { source: string; release: string; sourceSha256: string; count: number };
  classes: string[];
}

export const RELEASED_CLASSES_FILE = 'released-classes.latest.json';

export function deriveReleasedClasses(artifact: Pick<CloudificationArtifact, 'meta' | 'entries'>): ReleasedClassList {
  const classes = Object.entries(artifact.entries)
    .filter(([, e]) => e.tadir === 'CLAS' && e.state === 'released')
    .map(([name]) => name.toLowerCase())
    .sort();
  return { meta: { source: artifact.meta.source, release: artifact.meta.release, sourceSha256: artifact.meta.sourceSha256, count: classes.length }, classes };
}

/* ---------- released interface names for the same body guard (roadmap 3.0.14 item 4) ---------- */

/**
 * The released-interface list beside the class list (roadmap 3.0.14 item 4): the names of the interfaces SAP marks
 * `released` in the `latest` (ABAP Cloud) list, lower-case and sorted — ~3,400 names, ~20 kB gzip. A body that reads a
 * released interface's constant or type (`if_abap_behv=>mk-on`, `if_oo_adt_classrun=>…`) was refused as "a call
 * outside the logic class" because only classes were listed. A file of its own, so the class list keeps its size;
 * names only, never the catalog. Written by `scripts/sync-cloudification-repo.ts` whenever `latest` is synced.
 */
export interface ReleasedInterfaceList {
  meta: { source: string; release: string; sourceSha256: string; count: number };
  interfaces: string[];
}

export const RELEASED_INTERFACES_FILE = 'released-interfaces.latest.json';

export function deriveReleasedInterfaces(artifact: Pick<CloudificationArtifact, 'meta' | 'entries'>): ReleasedInterfaceList {
  const interfaces = Object.entries(artifact.entries)
    .filter(([, e]) => e.tadir === 'INTF' && e.state === 'released')
    .map(([name]) => name.toLowerCase())
    .sort();
  return { meta: { source: artifact.meta.source, release: artifact.meta.release, sourceSha256: artifact.meta.sourceSha256, count: interfaces.length }, interfaces };
}
