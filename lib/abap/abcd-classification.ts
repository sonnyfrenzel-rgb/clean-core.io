/**
 * SAP Clean Core object classification — A / B / C / D.
 *
 * SAP's Cloudification Repository governs which technical objects are Clean-Core
 * ready. SAP's clean core level concept (2025) replaced the earlier three-tier
 * extensibility model with four levels, driven by API release status, upgrade
 * safety and extensibility compliance:
 *
 *   A = released SAP APIs & extension points (ABAP Cloud / BTP)
 *   B = classic SAP APIs, following SAP recommendations
 *   C = internal SAP APIs — conditionally clean (changelog check)
 *   D = not-recommended objects & technologies (modifications, …)
 *
 * The severity each level maps to in the ABAP Test Cockpit is recorded per grade
 * as `atcReading`. The mapping is now sourced: SAP's rendition of Note 3761018
 * (v3) states that a Classic ABAP customer object is level B, C or D by its worst
 * finding of the three clean core checks — information (priority 3) B, warning
 * (priority 2) C, error (priority 1) D — and that level A is decided by the
 * ABAP language version (ABAP for Cloud Development, ABAP for Key Users), not
 * by the absence of findings. The field keeps its name: it is the mapping as
 * SAP summarises it, read here from a rendition, not from the note itself.
 *
 * Clean-Core.io derives this grade DETERMINISTICALLY — from the Cloudification
 * Repository release state where an object is known, and otherwise from the
 * evidence the engine already computes (access type, risk level, custom flag).
 * It is a *derived* readiness grade aligned to the A–D scheme. Where no SAP state
 * applies the grade is an estimate, labelled as one, and an estimate is never A:
 * level A means released (C1) objects only, and only SAP's release file can say
 * that an object is released.
 */

export type CloudReadinessGrade = 'A' | 'B' | 'C' | 'D' | 'Unknown';

/** The four assessable SAP clean-core levels (used for the legend). */
export const GRADES: CloudReadinessGrade[] = ['A', 'B', 'C', 'D'];

/** All grades incl. the Unknown / insufficient-evidence bucket (distribution bar). */
export const ALL_GRADES: CloudReadinessGrade[] = ['A', 'B', 'C', 'D', 'Unknown'];

export interface GradeMeta {
  grade: CloudReadinessGrade;
  label: string;
  short: string;
  description: string;
  /** OUR reading of the matching ABAP Test Cockpit severity — not an SAP-published mapping. */
  atcReading: string;
  /**
   * The letter's identifier classes — tokens of the level's semantic state,
   * the fixed list in `lib/clean-core-level.ts` (`DESIGN.md` §1.8, ADR-024): A
   * `information`, B `neutral`, C `warning`, D `error`, Unknown `neutral`.
   * Never `success`: the level is imported from SAP's classification file, not
   * proven, so a green A would say "verified clean" about a row somebody else
   * wrote down. Written out rather than imported so this module stays free of
   * imports; `tests/abcd-classification.spec.ts` holds the two lists together.
   * (A hex `color` for charts stood here and went in block D, D.29 — its one
   * reader tinted a card with it; charts take `lib/chart-colors.ts`.)
   */
  badge: string;
}

// Aligned to SAP's official clean core level concept (ABAP extensibility guide, 2025)
// and the matching ABAP Test Cockpit behaviour.
// SAP clean core skills@e2f5d450 plugins/clean-core-skills/skills/clean-core-extensibility/knowledge/10-sap-note-3761018-object-types.md — SAP's rendition of Note 3761018 v3: priority 3 = B, 2 = C, 1 = D
export const ABCD_META: Record<CloudReadinessGrade, GradeMeta> = {
  A: {
    grade: 'A',
    label: 'Released SAP APIs & extension points',
    short: 'Cloud-ready',
    description: 'Released SAP APIs (local & remote) and extension points — ABAP Cloud on-stack, or side-by-side on SAP BTP. Fully supported and upgrade-stable.',
    atcReading: 'No message',
    badge: 'bg-cc-information-bg text-cc-information border-cc-information-border',
  },
  B: {
    grade: 'B',
    label: 'Classic SAP APIs — SAP-recommended',
    short: 'Classic OK',
    description: 'Classic SAP APIs and extension points that follow SAP recommendations — used where no Level A path is available.',
    atcReading: 'Priority 3 · info',
    badge: 'bg-cc-neutral-bg text-cc-neutral border-cc-neutral-border',
  },
  C: {
    grade: 'C',
    label: 'Internal SAP APIs — conditional',
    short: 'Internal',
    description: 'Uses internal SAP objects/APIs — conditionally clean if verified via the changelog-for-SAP-objects approach before each upgrade.',
    atcReading: 'Priority 2 · warning',
    badge: 'bg-cc-warning-bg text-cc-warning border-cc-warning-border',
  },
  D: {
    grade: 'D',
    label: 'Not recommended — replace',
    short: 'Replace',
    description: 'Not-recommended objects & technologies — modifications, implicit enhancements, direct table writes, non-released access. Not clean; replace before upgrade.',
    atcReading: 'Priority 1 · error',
    badge: 'bg-cc-error-bg text-cc-error border-cc-error-border',
  },
  Unknown: {
    grade: 'Unknown',
    label: 'Insufficient evidence',
    short: 'Unknown',
    description: 'Not enough evidence to assign a clean-core level. Provide risk/criticality or import ATC results to classify — shown honestly instead of a guessed grade.',
    atcReading: 'Not assessed',
    badge: 'bg-cc-neutral-bg text-cc-neutral border-cc-neutral-border',
  },
};

/** Map a Cloudification Repository release state to an A–D grade. */
export function gradeFromCatalogState(state?: string, hasSuccessor?: boolean): CloudReadinessGrade {
  switch (state) {
    case 'released':
      return 'A';
    case 'deprecated':
      return hasSuccessor ? 'C' : 'D';
    case 'notToBeReleased':
      return 'D';
    default:
      return 'Unknown'; // F-05: unknown catalog state → Unknown, not a guessed C
  }
}

/**
 * Grade a detected data-coupling dependency from the deterministic evidence
 * (access type + risk level). Writes are graded more strictly than reads.
 */
export function gradeFromCoupling(c: { accessType?: string; riskLevel?: string; isCustom?: boolean }): CloudReadinessGrade {
  // F-05: don't fabricate a level when the risk signal is missing — return Unknown
  // instead of silently defaulting to Medium (avoids false precision).
  const risk = c.riskLevel;
  if (risk !== 'High' && risk !== 'Medium' && risk !== 'Low') return 'Unknown';
  // A type reference (`Reference`, 2.11) reads no row and writes none. A missing
  // access type still grades as a write, as it did: the stricter reading.
  const access = (c.accessType || '').toLowerCase();
  const isWrite = access !== 'read' && access !== 'reference';
  if (risk === 'High') return isWrite ? 'D' : 'C';
  if (risk === 'Medium') return isWrite ? 'C' : 'B';
  // Low risk: at most B. Level A is "released (C1) objects only", and a risk
  // estimate has no released object behind it — only a catalog lookup
  // (`gradeFromSapStates`) can say A.
  // DSAG ABAP guideline: clean-core/solution-approach.md § Level Concept
  return 'B';
}

/** Grade a custom code object from its criticality and type. */
export function gradeFromInventory(item: { criticality?: string; type?: string }): CloudReadinessGrade {
  const t = (item.type || '').toLowerCase();
  // A classic Dynpro / SAP GUI screen is Level B, not D: SAP Note 3578329 counts
  // SAP GUI, Dynpro and ALV grid used through documented classic APIs as
  // "leverage classic APIs" (owner, 13.10.2026), and SAP's classification file
  // lists the GUI classes it builds on (CL_GUI_ALV_GRID, CL_SALV_TABLE,
  // CL_GUI_*_CONTAINER) as classicAPI. A screen of low or medium criticality, or
  // of none stated, estimates as B; one of high criticality as C, like any other
  // object — never D, and only a catalog lookup can say otherwise.
  const screen = t.includes('dynpro') || t.includes('screen');
  // F-05: Unknown when the criticality signal is missing (no silent Medium default).
  const crit = item.criticality;
  if (crit !== 'High' && crit !== 'Medium' && crit !== 'Low') return screen ? 'B' : 'Unknown';
  if (crit === 'High') return 'C';
  // Low and Medium criticality: B, never A — a criticality estimate has no
  // released (C1) object behind it, and level A means exactly that.
  // DSAG ABAP guideline: clean-core/solution-approach.md § Level Concept
  return 'B';
}

/** Count grades into an ordered A→D (+Unknown) distribution. */
export function gradeDistribution(grades: CloudReadinessGrade[]): Record<CloudReadinessGrade, number> {
  const dist: Record<CloudReadinessGrade, number> = { A: 0, B: 0, C: 0, D: 0, Unknown: 0 };
  for (const g of grades) dist[g] += 1;
  return dist;
}

/** Severity order for rolling a customer object up to its worst finding. */
const GRADE_SEVERITY: Record<CloudReadinessGrade, number> = { Unknown: 0, A: 1, B: 2, C: 3, D: 4 };

/**
 * F-05: worst-finding rollup. SAP rolls a customer object's clean-core level up to
 * its most-severe relevant finding. Unknown findings are ignored unless nothing is
 * assessable (then the object is Unknown); an empty list is treated as clean (A).
 *
 * The letter therefore says nothing about how many inputs were Unknown. A
 * caller that shows it must show that count beside it — the only caller,
 * `buildLevelOverlay` in lib/process-overlays.ts, writes "· N not determined"
 * (tests/process-overlays.spec.ts, bfbbcc22a9f2).
 */
export function worstGrade(grades: CloudReadinessGrade[]): CloudReadinessGrade {
  const assessable = grades.filter((g) => g !== 'Unknown');
  if (assessable.length === 0) return grades.length ? 'Unknown' : 'A';
  return assessable.reduce<CloudReadinessGrade>(
    (worst, g) => (GRADE_SEVERITY[g] > GRADE_SEVERITY[worst] ? g : worst),
    'A',
  );
}

/* ------------------------------------------------------------------ *
 * Catalog-backed grading (SAP data) vs. heuristic grading (our guess)
 * ------------------------------------------------------------------ */

/**
 * Where a grade came from. Shown next to every grade so a reader can tell a
 * looked-up fact from a derived estimate without reading the docs.
 *
 *   catalog          - the object is listed in SAP's own data with a state that
 *                      maps to a level. This is a lookup, not an inference.
 *   catalog-residual - the object is in neither SAP list. Per the clean core
 *                      level concept that IS the definition of level C ("SAP
 *                      internal objects, not classified or intended for
 *                      customer use") — a derived-but-principled verdict.
 *   own-object       - the customer's own table or view (Z*, Y*), read or
 *                      written by the code. SAP's files do not classify it, and
 *                      that is not the same as knowing nothing: classic ABAP
 *                      working on its own data is level B. Only a *data* use
 *                      gets this — a customer function or class the code calls
 *                      has an implementation that was not read, so it stays
 *                      heuristic.
 *   heuristic        - no SAP data applies (custom Z/Y objects, or evidence
 *                      without an object name). Falls back to risk/criticality — at most B,
 *                      since only a released object is level A.
 */
export type GradeProvenance = 'catalog' | 'catalog-residual' | 'own-object' | 'heuristic';

/**
 * How the code touches a data object — the input the object's own grade does
 * not have.
 *
 * The same table is two different things depending on the statement. Reading
 * KNA1 is using an internal SAP object: level C, with a changelog check before
 * each upgrade. Writing to KNA1 directly bypasses the application that owns it:
 * level D. A grade computed from the name alone has to pick one of the two, and
 * it used to pick D for both — which told everyone who only reads a customer
 * record to replace code that is conditionally clean.
 *
 * Only what the engine actually knows is modelled: `extractDataCoupling` sees
 * reads, writes and — since roadmap 2.11 — type references (`TABLES`, `TYPE`,
 * `INCLUDE STRUCTURE`, `SELECT-OPTIONS … FOR`, a logical-database node). A call
 * still has no use here and gets the object's own grade.
 *
 * `reference` is a use of its own and not a read: no row is fetched. What it
 * shares with a read is the direction — nothing is written — and that is what
 * decides the level. A program that only names KNA1 as a type depends on SAP's
 * internal data model exactly as a reader does, and grading it D said it
 * bypassed the application that owns the rows, which it does not.
 */
export type ObjectUse = 'read' | 'write' | 'reference';

/** The data-coupling access type as a use. A mixed access counts as a write. */
export function objectUseFromAccess(accessType?: string | null): ObjectUse | null {
  const access = (accessType || '').trim().toLowerCase();
  if (access === 'read') return 'read';
  if (access === 'write' || access === 'read/write') return 'write';
  if (access === 'reference') return 'reference';
  return null;
}

/**
 * The use a data-coupling row is graded for.
 *
 * A name that is only a possible target of a dynamic statement (R26: a DEFAULT
 * or an assignment the source shows, not the resolved target) is not known to
 * be written. Grading it "written directly → D" would
 * turn a candidate into a finding, so a possible-only write is graded by the
 * object's name — the answer it had before that rule. Reads stay as they were.
 */
export function couplingUse(c: { accessType?: string | null; possibleTargetOf?: readonly string[] }): ObjectUse | null {
  const use = objectUseFromAccess(c.accessType);
  return use === 'write' && c.possibleTargetOf?.length ? null : use;
}

/**
 * The key a batch of graded objects is looked up by. A plain name for an object
 * whose use is not known — the shape `/api/abcd-classify` has always answered
 * with — and `NAME@use` where the use is part of the question.
 */
export function gradeKey(name: string, use: ObjectUse | null): string {
  const key = (name || '').trim().toUpperCase();
  return use ? `${key}@${use}` : key;
}

export interface GradedObject {
  grade: CloudReadinessGrade;
  provenance: GradeProvenance;
  /** verbatim SAP state behind the grade, when one applied (e.g. 'classicAPI') */
  state?: string;
  /** the use the grade was computed for; absent when only the name was known */
  use?: ObjectUse;
  /**
   * The grade the object gets from its name alone — set only where the use
   * moved the answer away from it, so a surface can say "C because it is read;
   * on its own, D" instead of showing a letter that disagrees with the catalog
   * page without a word.
   */
  objectGrade?: CloudReadinessGrade;
  /**
   * The two questions the single letter above is the answer to, kept apart.
   *
   * SAP publishes two files that answer different things: `objectReleaseInfo`
   * says whether an object may be used in ABAP Cloud at all, and
   * `objectClassifications_SAP` says what a *classic* extension using it counts
   * as. The grade merges them, and the merge rule is deliberate — but with only
   * the letter on screen, the reasoning is invisible.
   *
   * The rule most easily misread was `notToBeReleased → D`: with only the letter
   * on screen it looked as if the classic file's view had been ignored, when the
   * release file simply decided first (see `gradeFromSapStates`; from engine
   * 3.5.8 the classification file decides there, as SAP's check does). Surfacing
   * the halves is how a reader checks the answer instead of guessing at it.
   *
   * Informational only: nothing derives a grade from these.
   */
  cloudView?: 'usable' | 'deprecated' | 'not-usable' | 'unlisted' | 'unreadable';
  classicView?: 'classic-api' | 'not-recommended' | 'unlisted' | 'unreadable';
}

/**
 * What each half of the catalog actually says, in words.
 *
 * The letter is a merge of two files answering two different questions, and the
 * merge is not readable from the letter. These labels are what a surface prints
 * next to it so a reader can check the answer rather than reconstruct it.
 */
export const CLOUD_VIEW_META: Record<NonNullable<GradedObject['cloudView']>, { label: string; detail: string }> = {
  usable: {
    label: 'Released',
    detail: 'SAP lists it as released, so ABAP Cloud may use it directly — the level A path.',
  },
  deprecated: {
    label: 'Deprecated',
    detail: 'Still listed, but SAP has marked it for removal. Anything built on it has a shelf life.',
  },
  'not-usable': {
    label: 'Not to be released',
    detail: 'SAP will not release it for ABAP Cloud. There is no level A use of this object.',
  },
  unlisted: {
    label: 'Not listed',
    detail: 'The release file does not mention it, so it says nothing either way.',
  },
  unreadable: {
    label: 'State not readable',
    detail: 'The release file names a state this rule does not map. It says something — and not "nothing" — so no level follows from it.',
  },
};

export const CLASSIC_VIEW_META: Record<NonNullable<GradedObject['classicView']>, { label: string; detail: string }> = {
  'classic-api': {
    label: 'Classic API',
    detail: 'SAP classifies it as an API that classic ABAP may use — level B on its own.',
  },
  'not-recommended': {
    label: 'noAPI',
    detail: 'SAP classifies it as not intended for customer use.',
  },
  unlisted: {
    label: 'Not listed',
    detail: 'The classification file does not mention it, so it says nothing either way.',
  },
  unreadable: {
    label: 'State not readable',
    detail: 'The classification file names a state this rule does not map. It says something — and not "nothing" — so no level follows from it.',
  },
};

export interface SapObjectStates {
  /** state from objectReleaseInfo*.json — 'released' | 'deprecated' | 'notToBeReleased' */
  releaseState?: string;
  /** state from objectClassifications_SAP.json — 'classicAPI' | 'noAPI' */
  classificationState?: string;
  hasSuccessor?: boolean;
  /** false for customer objects (Z, Y prefixes), where SAP data cannot apply */
  isSapObject?: boolean;
  /**
   * true for a name in the customer namespace (Z, Y). Not the negation of `isSapObject`: a namespaced
   * object SAP does not list is neither known to be SAP's nor known to be the
   * customer's, and must not be graded as either.
   */
  isCustomerObject?: boolean;
}

/**
 * Which edition of the level rule answers. The rule is versioned with the engine (`docs/ARCHITECTURE.md` §4.2):
 * `rule358` is the rule of engine 3.5.8 (`ENGINE_READS_358_FROM`, owner decisions of 13.12.2026), absent the rule
 * before it. This module stays free of imports, so it does not read a version itself — the server's lookup
 * (`levelRuleFor`, `lib/abap/catalog-service.ts`) turns a run's engine version, or `APP_VERSION`, into this option.
 */
export interface LevelRuleOptions {
  rule358?: boolean;
}

/**
 * The ABAP language version of the code a level is stated for. `cloud` is ABAP for Cloud Development (LV5),
 * `key-user` ABAP for Key Users (LV2); `standard` classic ABAP; `unknown` not stated. The same values as
 * `LANGUAGE_VERSIONS` in `lib/assessment-profile.ts`, written out so this module stays free of imports.
 */
export type CodeLanguageVersion = 'standard' | 'cloud' | 'key-user' | 'unknown';

/**
 * The level of a piece of code — a step, a program — from the grades of the SAP objects it uses.
 *
 * The worst grade, as `worstGrade` rolls it up. From engine 3.5.8 (`ENGINE_READS_358_FROM`, owner decision
 * 13.12.2026) one more rule: SAP decides level A by the ABAP language version, not by the objects used — "Is an ABAP
 * classic object that only references released APIs considered Level A? No." (SAP's rendition of the level concept
 * FAQ, QC3; Note 3761018: a Classic ABAP object is B, C or D by its worst finding). So code that is not stated to be
 * ABAP for Cloud Development or ABAP for Key Users is at most B; its objects keep their own grades (a released object
 * is still A), only the code's level says B. `capped` says when the cap moved the letter.
 */
// SAP clean core skills@e2f5d450 plugins/clean-core-skills/skills/clean-core-extensibility/knowledge/02-faq-level-concept.md — SAP's rendition of the level concept FAQ, QC1 and QC3: level A only by language version
export function codeLevel(
  grades: CloudReadinessGrade[],
  options: LevelRuleOptions & { languageVersion?: CodeLanguageVersion | null } = {},
): { grade: CloudReadinessGrade; capped: boolean } {
  const worst = worstGrade(grades);
  const cloud = options.languageVersion === 'cloud' || options.languageVersion === 'key-user';
  if (options.rule358 && worst === 'A' && !cloud) return { grade: 'B', capped: true };
  return { grade: worst, capped: false };
}

/**
 * Grade an object from SAP's published data.
 *
 * Precedence matters at the 180 objects that appear in BOTH files, and the order
 * of the checks is the whole substance of this function:
 *
 *   1. `released` wins outright — a released API is level A even if the classic
 *      list also mentions it (158 of the 180 overlaps).
 *   2. The RELEASE state is then decided before the classification state. The
 *      remaining 22 overlaps are objects like CL_HTTP_CLIENT, CL_BCS and
 *      IF_HTTP_REQUEST: SAP lists them as `classicAPI` and simultaneously as
 *      `notToBeReleased`, and 21 of the 22 carry an explicit successor
 *      (IF_WEB_HTTP_CLIENT, CL_BCS_MAIL_MESSAGE, …). Level B means "usable where
 *      no level A path exists"; here SAP names the level A path, so B would be
 *      the wrong answer. Checking `classicAPI` first — as this did — published
 *      B for all 22.
 *
 * That is the rule before engine 3.5.8. From 3.5.8 (`options.rule358`, owner
 * decisions of 13.12.2026) SAP's clean core skills settle the 22: the
 * classification file decides beside `notToBeReleased`, as SAP's check asks it
 * first — classic API B, with the successor shown beside it — and a deprecated
 * object keeps its classification (A); see the branch below.
 *
 * Returns grade 'Unknown' with provenance 'heuristic' when no SAP data applies —
 * the caller then falls back to gradeFromCoupling / gradeFromInventory.
 */
export function gradeFromSapStates(s: SapObjectStates, options: LevelRuleOptions = {}): GradedObject {
  const release = (s.releaseState || '').toLowerCase();
  const classification = (s.classificationState || '').toLowerCase();

  // The two halves, reported alongside the verdict so a reader can see which
  // file said what. Deriving nothing — the precedence below is unchanged.
  const cloudView: GradedObject['cloudView'] =
    release === 'released' ? 'usable'
    : release === 'deprecated' ? 'deprecated'
    : release === 'nottobereleased' ? 'not-usable'
    : release ? 'unreadable'
    : 'unlisted';
  const classicView: GradedObject['classicView'] =
    classification === 'classicapi' ? 'classic-api'
    : classification === 'noapi' ? 'not-recommended'
    : classification ? 'unreadable'
    : 'unlisted';
  const views = { cloudView, classicView };

  if (release === 'released') return { grade: 'A', provenance: 'catalog', state: 'released', ...views };
  if (options.rule358) {
    // From engine 3.5.8 (`ENGINE_READS_358_FROM`, owner decisions of 13.12.2026, "follow SAP"):
    //
    //   - deprecated keeps the classification it had (SAP's level concept FAQ, QG3: a released object SAP marks
    //     deprecated "remains fully available and supported" and "retains its original classification during the
    //     deprecation phase") — level A, with or without a successor. The deprecation is said beside the letter:
    //     `expectedAtcMessage` (information, priority 3) and the engine's `deprecated-api` finding.
    //   - notToBeReleased is decided by the classification file, as SAP's check asks it first: classicAPI → B,
    //     noAPI → D, and alone → C, "internal SAP objects not classified as classic API" (SAP's rendition of Note
    //     3578329 v21). D is left for what SAP does not recommend.
    // SAP clean core skills@e2f5d450 plugins/clean-core-skills/skills/clean-core-extensibility/knowledge/02-faq-level-concept.md — SAP's rendition of the level concept FAQ, QG3
    // SAP clean core skills@e2f5d450 plugins/clean-core-skills/skills/clean-core-extensibility/knowledge/03-sap-note-3578329-framework-classification.md — SAP's rendition of Note 3578329 v21: internal objects not classified as classic API = C
    if (release === 'deprecated') return { grade: 'A', provenance: 'catalog', state: 'deprecated', ...views };
    if (release === 'nottobereleased') {
      if (classification === 'classicapi') return { grade: 'B', provenance: 'catalog', state: 'classicAPI', ...views };
      if (classification === 'noapi') return { grade: 'D', provenance: 'catalog', state: 'noAPI', ...views };
      if (classification) return { grade: 'Unknown', provenance: 'heuristic', ...views };
      return { grade: 'C', provenance: 'catalog', state: 'notToBeReleased', ...views };
    }
  }
  if (release === 'nottobereleased') return { grade: 'D', provenance: 'catalog', state: 'notToBeReleased', ...views };
  if (release === 'deprecated') {
    return { grade: s.hasSuccessor ? 'C' : 'D', provenance: 'catalog', state: 'deprecated', ...views };
  }
  // A state SAP ships that this rule does not map is not evidence for a letter.
  // `cloudification-repo.ts` keeps the state verbatim and names `notReleased`
  // and `decommissioned` as forms that occur, and the release state decides
  // before the classification state — so an unmapped release state removes the
  // basis for every branch below it, the residual C included. That branch reads
  // "listed nowhere", which is untrue of an object whose file does say
  // something; C would be a level asserted from a sentence nobody read.
  if (release) return { grade: 'Unknown', provenance: 'heuristic', ...views };
  if (classification === 'classicapi') return { grade: 'B', provenance: 'catalog', state: 'classicAPI', ...views };
  if (classification === 'noapi') return { grade: 'D', provenance: 'catalog', state: 'noAPI', ...views };
  if (classification) return { grade: 'Unknown', provenance: 'heuristic', ...views };

  // Listed nowhere. For an SAP object that is the level C definition itself.
  if (s.isSapObject) return { grade: 'C', provenance: 'catalog-residual', ...views };

  return { grade: 'Unknown', provenance: 'heuristic', ...views };
}

/**
 * Grade one *use* of an object: the object's own grade, and then the three places
 * where how the code touches it changes the answer.
 *
 *   1. A table SAP will not release, and that the classic file does not name —
 *      KNA1, VBAK, BSEG and the other tables and views in that position.
 *      Read directly, or depended on as a type, it is an internal SAP object:
 *      level C. Written directly, it stays D. The successor SAP names
 *      (I_CUSTOMER for KNA1) is where a read can be re-pointed; it is not a
 *      claim that the successor is a drop-in replacement, and nothing here reads
 *      it as one — least of all for a type reference, where a read model is no
 *      substitute for a structure. An object the classic file does name keeps
 *      its own grade: `classicAPI` beside `notToBeReleased` is the contested
 *      overlap `/method/levels` argues through, and `noAPI` says not for
 *      customer use whatever the access.
 *
 *   2. The customer's own table or view (Z, Y), read or written: level B, as
 *      classic ABAP working on its own data — not Unknown, because the engine
 *      saw the whole dependency, and not the risk heuristic, which graded every
 *      write to an own table D. A namespaced object SAP does not list is not
 *      assumed to be the customer's and is left alone. A *type reference* to an
 *      own name is deliberately not in this row: `DATA row TYPE zcc_log_row`
 *      names a structure whose definition the analysis has not seen, so "the
 *      whole dependency" — the premise of the B — does not hold, and the answer
 *      stays Unknown.
 *
 *   3. Any SAP object written directly (ADR-062): D,
 *      with the object's own grade in `objectGrade` — residual C, released A,
 *      classicAPI B alike. A `write` is a direct database statement and only
 *      that (`readTableDependencies`: INSERT / UPDATE / MODIFY / DELETE, FROM
 *      TABLE, a resolved dynamic name, ADBC); EML, a BAPI or a released class
 *      never reaches this function as one. A namespaced object SAP does not
 *      list is not known to be SAP's and keeps Unknown.
 *
 * Without a use this is `gradeFromSapStates` unchanged, so the catalog pages and
 * the published census keep the answer for the name.
 */
export function gradeFromSapStatesForUse(s: SapObjectStates, use: ObjectUse | null, options: LevelRuleOptions = {}): GradedObject {
  const object = gradeFromSapStates(s, options);
  if (!use) return object;

  const release = (s.releaseState || '').toLowerCase();
  const classification = (s.classificationState || '').toLowerCase();

  if (s.isCustomerObject && !release && !classification) {
    if (use === 'reference') return { ...object, use };
    return { ...object, grade: 'B', provenance: 'own-object', use, objectGrade: object.grade };
  }
  if (release === 'nottobereleased' && !classification && (use === 'read' || use === 'reference')) {
    // From 3.5.8 the object is C on its own already, so the use moves nothing and no object grade is kept beside it.
    return object.grade === 'C' ? { ...object, use } : { ...object, grade: 'C', use, objectGrade: object.grade };
  }
  // Row 3: an SAP object written directly is D, whatever
  // the object is on its own. The object's grade answers "may this object be
  // used"; a direct INSERT / UPDATE / MODIFY / DELETE answers "the application
  // that owns these rows was bypassed", and no release state permits that — a
  // released view or table is released for reading, and SAP's write path is the
  // business object (EML), a BAPI or a released class, none of which is a
  // `write` here. The object grade is kept beside it, so "C on its own, written
  // directly → D" stays readable and nothing the catalog said is lost.
  if (use === 'write' && s.isSapObject && object.grade !== 'D') {
    return { ...object, grade: 'D', use, objectGrade: object.grade };
  }
  return { ...object, use };
}

/* ------------------------------------------------------------------ *
 * What SAP's own check is expected to report — said apart from the grade
 * ------------------------------------------------------------------ */

/**
 * What the clean core ATC check "Usage of APIs" (SAP Note 3565942, check
 * variant ABAP_CLEAN_CORE_DEVELOPMENT) is expected to report for one graded
 * object — kept apart from the grade on purpose (roadmap 3.0.13, "Level C/D
 * against what ATC reports"; `docs/design/abcd-vs-atc.md`).
 *
 * The grade is our merge of SAP's two files. An object the release file calls
 * released draws no finding, also where the classification file lists it as
 * classic API (`docs/design/abcd-vs-atc.md` §3); otherwise the public sources
 * say the check reports an object the classification file lists as classic API
 * as information (priority 3), one it lists as noAPI as an error (priority 1),
 * and an SAP object it does not list as "internal API", a warning (priority 2)
 * — whatever else the release file says. Released and noAPI at once is a
 * contradiction no source resolves. Where no public source says what the
 * check reports (that contradiction, a type reference, the customer's own
 * objects, an estimate), the answer is "not determined", never a guess. Not
 * verified in an SAP system yet: the doc above carries the recipe for that.
 *
 * Since 13.12.2026 three answers more, and the message codes, from SAP's clean
 * core skills (SAP/ai-skills-library, `docs/design/abcd-vs-atc.md` §8):
 *   - the message codes the check writes into its result list — CLSSIC (classic
 *     API), INTRNL (internal object), SELECT and UPDATE (database read and
 *     write of an SAP table) — so a reader can find the line in ATC;
 *   - a direct read of an internal SAP table is a warning (priority 2), a direct
 *     write an error (priority 1). The dashboard names SELECT for a table; for
 *     an internal view the check reports INTRNL at the same priority, and the
 *     grade cannot tell a table from a view, so the line names both;
 *   - a deprecated object (no classification) is information (priority 3): SAP
 *     lists Note 3638292 "Set Finding Priority of Deprecated APIs to
 *     Information" among the prerequisites of the changelog note. From engine
 *     3.5.8 the grade agrees (A: a deprecated object keeps its classification,
 *     FAQ QG3); before, it said C or D.
 *
 * Informational only: no grade is derived from it, so the level rule's
 * fingerprint (`level-rule-version.ts`) does not move.
 */
export interface AtcExpectation {
  /** The ATC priority expected, 1 (error) to 3 (information); `0` for no finding; `null` when not determined. */
  priority: 0 | 1 | 2 | 3 | null;
  /** The finding in plain words, e.g. "internal API"; `null` when there is none or it is not determined. */
  finding: string | null;
  /** The line a surface prints: "ATC expected: internal API (INTRNL) · priority 2 (warning)" or "ATC: not determined". */
  text: string;
}

const ATC_NOT_DETERMINED: AtcExpectation = { priority: null, finding: null, text: 'ATC: not determined' };
const PRIORITY_WORD: Record<1 | 2 | 3, string> = { 1: 'error', 2: 'warning', 3: 'information' };

function atcExpected(priority: 1 | 2 | 3, finding: string): AtcExpectation {
  return { priority, finding, text: `ATC expected: ${finding} · priority ${priority} (${PRIORITY_WORD[priority]})` };
}

export function expectedAtcMessage(
  g: Pick<GradedObject, 'grade' | 'provenance' | 'use' | 'cloudView' | 'classicView'> | null | undefined,
): AtcExpectation {
  if (!g || g.grade === 'Unknown') return ATC_NOT_DETERMINED;
  if (g.provenance === 'heuristic' || g.provenance === 'own-object') return ATC_NOT_DETERMINED;
  // A table the code reads, writes or names as a type: SAP's check has
  // messages of its own for database reads (SELECT) and writes (UPDATE).
  // SAP's ATC dashboard of the clean core skills reads a table read as a
  // warning and a write as an error; it says so for the SAP objects that are
  // neither released nor classified — the internal ones. Of a released or
  // classic table, and of a type reference, no source says what the check
  // reports (`docs/design/abcd-vs-atc.md` §8).
  // SAP clean core skills@e2f5d450 plugins/clean-core-skills/skills/clean-core-extensibility-atc-assessment/scripts/generate_dashboard.py — SAP's ATC dashboard: message codes, SELECT priority 2, UPDATE priority 1
  if (g.use) {
    const internal = g.classicView === 'unlisted'
      && (g.cloudView === 'not-usable' || (g.cloudView === 'unlisted' && g.provenance === 'catalog-residual'));
    if (internal && g.use === 'read') return atcExpected(2, 'database read (SELECT) or internal API (INTRNL)');
    if (internal && g.use === 'write') return atcExpected(1, 'database write (UPDATE)');
    return ATC_NOT_DETERMINED;
  }
  // Released and listed as noAPI at once: the two files contradict each other,
  // and no public source says which one the check follows there — not
  // determined, rather than "no finding". Released
  // and unlisted, or released and classic API, is "no finding": the release
  // file answers released first (`docs/design/abcd-vs-atc.md` §3, rows 1–2).
  if (g.cloudView === 'usable' && g.classicView === 'not-recommended') return ATC_NOT_DETERMINED;
  if (g.cloudView === 'usable') return { priority: 0, finding: null, text: 'ATC expected: no finding (released API)' };
  if (g.classicView === 'classic-api') return atcExpected(3, 'classic API (CLSSIC)');
  if (g.classicView === 'not-recommended') return atcExpected(1, 'noAPI');
  if (g.classicView !== 'unlisted') return ATC_NOT_DETERMINED;
  if (g.cloudView === 'not-usable' || (g.cloudView === 'unlisted' && g.provenance === 'catalog-residual')) {
    return atcExpected(2, 'internal API (INTRNL)');
  }
  // SAP clean core skills@e2f5d450 plugins/clean-core-skills/skills/clean-core-extensibility/knowledge/11-sap-note-3758771-changelog-api-usage.md — SAP's rendition of Note 3758771 v8, prerequisite Note 3638292
  // Deprecated, no classification: information, by the title of Note 3638292
  // (SAP's rendition of Note 3758771 lists it). The grade agrees from engine
  // 3.5.8 (A, the classification it keeps, FAQ QG3); before, it said C or D.
  if (g.cloudView === 'deprecated') return atcExpected(3, 'deprecated API');
  return ATC_NOT_DETERMINED;
}

/** Customer objects (Z*, Y*) carry no SAP classification — SAP data cannot apply. */
export function isCustomerObject(name: string): boolean {
  const n = (name || '').toUpperCase().trim();
  if (!n) return false;
  return /^[ZY]/.test(n);
}

/**
 * Reserved-namespace object, e.g. /ACME/TABLE1.
 *
 * These can belong to SAP (/AIF/ is SAP_BASIS), to a partner, or to the customer
 * — the name alone does not say which. So a namespaced object that appears in
 * neither SAP artifact must NOT be graded C "SAP-internal": we do not know that.
 * It falls through to the heuristic and is labelled as estimated.
 */
export function isNamespacedObject(name: string): boolean {
  return /^\/[^/]+\//.test((name || '').toUpperCase().trim());
}
