import { LEGAL_TEXTS_NAMES_AUTOMATIC } from './names-wording';
import type { LegalLang } from './open-values';

/**
 * The versions of the privacy policy — its own numbering and date, apart from the Terms of Service.
 *
 * The privacy policy is information, not part of the contract: it changes with the product, and a change must not
 * need a round of amendments under section 10 of the Terms. Until version 1.1 it carried the date of the legal texts
 * of Fassung 1.1 (9 November 2026, the Terms' version id), so a change to it was invisible. From version 1.2 it names
 * its own version and date, says what changed at the top, and every earlier version stays at a fixed address:
 * `/datenschutz/versions/<id>` (English) and `/datenschutz/versions/<id>/de` (German, which prevails). The sign-up
 * dialog names the version of the policy, and the consent record stores its id (`privacyVersion`).
 *
 * Which version is in force is the build's: the newest version whose texts say business names start by themselves
 * (`LEGAL_TEXTS_NAMES_AUTOMATIC`, `lib/legal/names-wording.ts`), version 1.1 before — 1.2 was that version from
 * 3.1.0, 1.3 (the usage figures of section 9, lawyer-approved document 21) from 3.2.0, 1.4 (My workspace, statement 20c)
 * from 3.3.0, 1.5 (two storage entries 3.5.0 no longer writes leave section 7, statement 22c, 1) from 3.5.2, 1.6 (the
 * storage entry of the view in My workspace leaves section 7, owner decision 27.11.2026) from 3.5.4, 1.7 (section 7
 * names the four entries of the Analyze start mode, statement 26c) from 3.5.9. Every version comes from
 * the one source (`privacyDeFor` / `privacyEnFor`, rendered by version id), and `tests/legal-names-wording.spec.ts`
 * holds each archived file to the source as rendered for its version.
 *
 * A published version is immutable, as for the Terms (`lib/terms-versions.ts`): its file is never edited, the digest
 * below is the SHA-256 of the LF-normalised file, and a change is a new version. `scripts/legal/archive-privacy.ts`
 * writes the files and prints the digests, before publication only.
 *
 * Import-light (the names rule and a type), so the sign-up dialog and the consent record read it.
 */

export type PrivacyVersionId = '1.1' | '1.2' | '1.3' | '1.4' | '1.5' | '1.6' | '1.7';

/**
 * The day version 1.4 takes effect — 23.11.2026, the release day of 3.3.0 (the version was built on 22.11.2026 with
 * that day as a provisional date; the archives were written again with the release day before 3.3.0 went to main).
 * Every date of 1.4 — the version record, the version line, the change note, the sign-up box — is derived from this
 * one constant. Once published, it never changes.
 */
export const PRIVACY_14_DATE_ISO = '2026-11-23';

/**
 * The day version 1.5 takes effect — the release day of 3.5.2 (lawyer, statement 22c, 1: "Fassung 1.5 mit 3.5.0";
 * 3.5.0 was already live on 24.11.2026, so 1.5 goes with the next release). PROVISIONAL: the day the version was
 * built (25.11.2026). Before 3.5.2 goes to main it becomes the release day: change this constant, delete
 * docs/privacy/1.5.md and 1.5.de.md, run `npx tsx scripts/legal/archive-privacy.ts 1.5` and put the printed digests
 * below, as for 1.4 (commit 2616c157f). Every date of 1.5 is derived from this one constant.
 */
export const PRIVACY_15_DATE_ISO = '2026-11-25';

/**
 * The day version 1.6 takes effect — the release day of 3.5.4 (owner decision 27.11.2026: the lens of My workspace is
 * removed, and the policy is corrected in the same release). PROVISIONAL: the day the version was built (28.11.2026).
 * If 3.5.4 goes to main on another day, it becomes that day before the release: change this constant, delete
 * docs/privacy/1.6.md and 1.6.de.md, run `npx tsx scripts/legal/archive-privacy.ts 1.6` and put the printed digests
 * below, as for 1.4 and 1.5. Every date of 1.6 is derived from this one constant.
 */
export const PRIVACY_16_DATE_ISO = '2026-11-28';

/**
 * The day version 1.7 takes effect — the release day of 3.5.9 (lawyer, statement 26c (1): the four storage entries of
 * the Analyze start mode, shipped with 3.5.8, named in section 7 by 31.12.2026 at the latest). PROVISIONAL: the day
 * the owner is to accept 3.5.9 (14.12.2026). If 3.5.9 goes to main on another day, it becomes that day before the
 * release: change this constant, delete docs/privacy/1.7.md and 1.7.de.md, run
 * `npx tsx scripts/legal/archive-privacy.ts 1.7` and put the printed digests below, as for 1.4 to 1.6. Every date of
 * 1.7 is derived from this one constant.
 */
export const PRIVACY_17_DATE_ISO = '2026-12-14';

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** An ISO day in each language's own form: "22 November 2026" / "22.11.2026". */
export function privacyDateOf(iso: string): Record<LegalLang, string> {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`not an ISO day: ${iso}`);
  const [, y, mo, d] = m;
  return { en: `${Number(d)} ${MONTHS_EN[Number(mo) - 1]} ${y}`, de: `${d}.${mo}.${y}` };
}

export interface PrivacyPolicyVersion {
  id: PrivacyVersionId;
  /** The day the version took effect, ISO. */
  dateIso: string;
  /** The day in each language's own form: "9 November 2026" / "09.11.2026". */
  date: Record<LegalLang, string>;
  /**
   * What `consent_events.privacyVersion` stores for an acceptance under this version. Version 1.1 kept the value it
   * was recorded with, the Terms' version id of its day; from 1.2 the policy's own id.
   */
  recordId: string;
  /** The texts render this version when business names start by themselves (true) or are paused (false). */
  namesAutomatic: boolean;
  /**
   * The texts name the weekly usage figures (section 9, with the references to it in sections 2, 5 and 6) and the
   * further browser storage entries in section 7 — from version 1.3 (legal review, document 21).
   */
  usageFigures: boolean;
  /**
   * The texts name My workspace — the two browser storage entries of its view and layout and the sentence on the view
   * in section 7, and the project summary in section 3 — from version 1.4 (legal review, document 20, statement 20c
   * E1–E4).
   */
  workspace: boolean;
  /**
   * Section 7 no longer names the two entries the interface stopped writing with 3.5.0 — the dismissed hints
   * (`cc.workspace.coachMarks.dismissed`) and the skipped questions in Design (`cc:design-skip-questions:…`) — from
   * version 1.5 (legal review, document 22, question 1; statement 22c, 1: the two deletions, no further sentence).
   */
  retiredEntriesDropped: boolean;
  /**
   * Section 7 no longer names the entry of the view in My workspace (`cc.workspace.lens`) nor the sentence on that
   * view — from version 1.6 (owner decision 27.11.2026: My workspace shows one view for everyone; the interface no
   * longer keeps the entry and removes a stored one once, `lib/storage-cleanup.ts`). The layout entry
   * (`cc.workspace.mode`) stays.
   */
  lensDropped: boolean;
  /**
   * Section 7 names the four entries of the Analyze start mode (3.5.8, ADR-146) — in local storage whether the opening
   * screen was shown per project (`cc.analyze.opened.…`) and whether the guide through the three views was given
   * (`cc.analyze.guide.done`), in session storage the project whose guide runs or just ended (`cc.analyze.guide.on`,
   * `cc.analyze.guide.after`) — from version 1.7, in the lawyer's wording (statement 26c (1)).
   */
  startModeNamed: boolean;
  /** Repository-relative paths of the immutable archived texts. */
  files: Record<LegalLang, string>;
  /** SHA-256 of each LF-normalised file, lowercase hex. */
  sha256: Record<LegalLang, string>;
}

export const PRIVACY_ARCHIVE_DIR = 'docs/privacy';

/** Every version, oldest first. */
export const PRIVACY_POLICY_VERSIONS: readonly PrivacyPolicyVersion[] = [
  {
    id: '1.1',
    dateIso: '2026-11-09',
    date: { en: '9 November 2026', de: '09.11.2026' },
    recordId: '2026-11-09',
    namesAutomatic: false,
    usageFigures: false,
    workspace: false,
    retiredEntriesDropped: false,
    lensDropped: false,
    startModeNamed: false,
    files: { en: 'docs/privacy/1.1.md', de: 'docs/privacy/1.1.de.md' },
    // Rendered from the source with the names paused; byte for byte what main published from 9 November 2026
    // (compared against the rendering of the release of 13 November 2026 when this archive was made).
    sha256: {
      en: 'f34bb3323a517f142df1e2e96ebd0516f742ca8b2408e7cfa468f529003d1536',
      de: '0d2d7350d865d7a5394eda778497ee7c4b941ef603383bf61fff560631a0f8cf',
    },
  },
  {
    // The release day of 3.1.0 (owner decision 13.11.2026; brought forward from 20.11. after the lawyer's go, 14.11.2026; released 15.11.2026).
    id: '1.2',
    dateIso: '2026-11-15',
    date: { en: '15 November 2026', de: '15.11.2026' },
    recordId: '1.2',
    namesAutomatic: true,
    usageFigures: false,
    workspace: false,
    retiredEntriesDropped: false,
    lensDropped: false,
    startModeNamed: false,
    files: { en: 'docs/privacy/1.2.md', de: 'docs/privacy/1.2.de.md' },
    sha256: {
      en: 'e77e23885f626b27cb3423577a2f51737429dfb5f27313bd831cc0394d2f98b7',
      de: '991fd8c62d2b7ff248d8a390617bd824faff71e310da9bbd1c6d572f6f8b80aa',
    },
  },
  {
    // The version that goes live with 3.2.0: the passages of document 21, approved unchanged by the lawyer (owner,
    // 15.11.2026) — the weekly usage figures (section 9) and further entries of local and session storage (section 7).
    id: '1.3',
    dateIso: '2026-11-16',
    date: { en: '16 November 2026', de: '16.11.2026' },
    recordId: '1.3',
    namesAutomatic: true,
    usageFigures: true,
    workspace: false,
    retiredEntriesDropped: false,
    lensDropped: false,
    startModeNamed: false,
    files: { en: 'docs/privacy/1.3.md', de: 'docs/privacy/1.3.de.md' },
    sha256: {
      en: '94540d9a86de24f2ad06345eb794afedee155ec7eaa215e46e7453cc4806775f',
      de: '79ec79b8c1e63bc0200200a12aae514532b6d7517039e6e4d04c272596e5a2c2',
    },
  },
  {
    // The version that goes live with 3.3.0 (lawyer, statement 20c E4 (a): "1.4 mit 3.3.0: Workspace-Schlüssel, E2,
    // E3"): the two storage entries of My workspace in the wording of document 20, 2.1/2.2 (approved, 20c E1), the
    // sentence on the view (20c E2) and the sentence on the project summary in section 3 (20c E3). No notice mail
    // (20c E5). In force from the release day of 3.3.0 (`PRIVACY_14_DATE_ISO`).
    id: '1.4',
    dateIso: PRIVACY_14_DATE_ISO,
    date: privacyDateOf(PRIVACY_14_DATE_ISO),
    recordId: '1.4',
    namesAutomatic: true,
    usageFigures: true,
    workspace: true,
    retiredEntriesDropped: false,
    lensDropped: false,
    startModeNamed: false,
    files: { en: 'docs/privacy/1.4.md', de: 'docs/privacy/1.4.de.md' },
    sha256: {
      en: 'd044c4fd43d076f0ed5f3c25a9bedc890e01ef8dfbe8796e0a771c3bac2ecae6',
      de: '3704e60dea033be0001498d4f32e740cbf166a23546bf69014d0d0f66876800a',
    },
  },
  {
    // The version that goes live with 3.5.2 (lawyer, statement 22c, 1: option B with the silent clean-up): exactly
    // the two deletions in section 7 and the change note of document 22, question 1, as drafted. No sentence on the
    // clean-up (option C's sentence is rejected, 22c 1 (4)), no notice mail (22c 1 (5)). The interface removes the
    // old local entry once (`lib/storage-cleanup.ts`); the register keeps that as a clean-up, not as a named entry.
    id: '1.5',
    dateIso: PRIVACY_15_DATE_ISO,
    date: privacyDateOf(PRIVACY_15_DATE_ISO),
    recordId: '1.5',
    namesAutomatic: true,
    usageFigures: true,
    workspace: true,
    retiredEntriesDropped: true,
    lensDropped: false,
    startModeNamed: false,
    files: { en: 'docs/privacy/1.5.md', de: 'docs/privacy/1.5.de.md' },
    sha256: {
      en: '8021afc48111d0c6b78e8c48af462b2eadd0a1ff19a14ca3752e6020dad9ae57',
      de: '617048220aa5901f90af3283548be0fc0e0a8b4ea5e17fd957db446894b6080e',
    },
  },
  {
    // The version that goes live with 3.5.4 (owner decision 27.11.2026): the lens of My workspace is gone, so section
    // 7 no longer names its entry (cc.workspace.lens) nor the sentence on the view; the layout entry stays, its clause
    // rephrased to stand alone. Built on the pattern of 1.5: the deletions and a change note, no sentence on the
    // clean-up. The interface removes the old local entry once (`lib/storage-cleanup.ts`); the register keeps that as
    // a clean-up, not as a named entry.
    id: '1.6',
    dateIso: PRIVACY_16_DATE_ISO,
    date: privacyDateOf(PRIVACY_16_DATE_ISO),
    recordId: '1.6',
    namesAutomatic: true,
    usageFigures: true,
    workspace: true,
    retiredEntriesDropped: true,
    lensDropped: true,
    startModeNamed: false,
    files: { en: 'docs/privacy/1.6.md', de: 'docs/privacy/1.6.de.md' },
    sha256: {
      en: '9b5ffb94114b4e2aaaa6849f4ca9ee647987a81ee7d4deba7d0d2411d84331b0',
      de: '9036fc31fa87a695e43099ea28d53e04822b6c52b474897e55219639f9b91983',
    },
  },
  {
    // The version that goes live with 3.5.9 (lawyer, statement 26c (1), by 31.12.2026): section 7 names the four
    // entries of the Analyze start mode that 3.5.8 began to keep — the two local ones in the local list, the two
    // session ones in the session list, each with its purpose, in her wording — and her change notice. Nothing else
    // changes; no mail and no interim notice (statement 26c, F3).
    id: '1.7',
    dateIso: PRIVACY_17_DATE_ISO,
    date: privacyDateOf(PRIVACY_17_DATE_ISO),
    recordId: '1.7',
    namesAutomatic: true,
    usageFigures: true,
    workspace: true,
    retiredEntriesDropped: true,
    lensDropped: true,
    startModeNamed: true,
    files: { en: 'docs/privacy/1.7.md', de: 'docs/privacy/1.7.de.md' },
    sha256: {
      en: '302c14f7188015b1868dd111b94e0dc8e2dcc0d58cd42662f3f03679715db578',
      de: 'b92cf1baa97d8edc85a3b2ea560d262d2a9af0741380c4dc138e634287524dc6',
    },
  },
];

export function privacyVersion(id: PrivacyVersionId): PrivacyPolicyVersion {
  const v = PRIVACY_POLICY_VERSIONS.find((x) => x.id === id);
  if (!v) throw new Error(`no privacy policy version ${id}`);
  return v;
}

/** The version a build renders: 1.7 once business names start by themselves, 1.1 before (1.2 to 1.6 stay archived). */
export function privacyVersionFor(namesAutomatic: boolean): PrivacyPolicyVersion {
  return privacyVersion(namesAutomatic ? '1.7' : '1.1');
}

/** The version in force in this build. */
export const PRIVACY_POLICY_CURRENT: PrivacyPolicyVersion = privacyVersionFor(LEGAL_TEXTS_NAMES_AUTOMATIC);

/** The versions published in this build: the one in force and every one before it. A later one is not yet public. */
export function publishedPrivacyVersions(current: PrivacyPolicyVersion = PRIVACY_POLICY_CURRENT): PrivacyPolicyVersion[] {
  return PRIVACY_POLICY_VERSIONS.filter((v) => v.dateIso <= current.dateIso);
}

/** The fixed address of a version: `/datenschutz/versions/1.1` (English) or `/datenschutz/versions/1.1/de`. */
export function privacyVersionPath(id: PrivacyVersionId, lang: LegalLang): string {
  return lang === 'de' ? `/datenschutz/versions/${id}/de` : `/datenschutz/versions/${id}`;
}

/** The same address as the texts write it: `clean-core.io/datenschutz/versions/1.1`. */
export function privacyVersionAddress(id: PrivacyVersionId, lang: LegalLang): string {
  return `clean-core.io${privacyVersionPath(id, lang)}`;
}

/** The version before `id`, or null for the first. */
export function previousPrivacyVersion(id: PrivacyVersionId): PrivacyPolicyVersion | null {
  const i = PRIVACY_POLICY_VERSIONS.findIndex((v) => v.id === id);
  return i > 0 ? PRIVACY_POLICY_VERSIONS[i - 1] : null;
}

/** What a version changed, said at its top after the version line — from 1.2, in the lawyer's wording. */
const CHANGE_NOTES: Partial<Record<PrivacyVersionId, Record<LegalLang, string>>> = {
  // Legal review, document 19.
  '1.2': {
    de: 'Fachliche Namen der Prozessschritte schlägt wieder automatisch ein Modell vor (Abschnitt 3).',
    en: 'business names of the process steps are again proposed automatically by a model (section 3).',
  },
  // Legal review, document 21, passage 2.1 (approved unchanged).
  '1.3': {
    de: 'Abschnitt 9 beschreibt den wöchentlichen Bericht mit Zahlen zur Nutzung; die Abschnitte 2, 5, 6 und 7 verweisen darauf, und Abschnitt 7 nennt weitere Einträge der lokalen und der Sitzungsspeicherung.',
    en: 'section 9 describes the weekly report with usage figures; sections 2, 5, 6 and 7 refer to it, and section 7 names further entries in local and session storage.',
  },
  // Legal review, document 20, passage 2.4 (proposed for the next version), adapted to what 1.4 changes: no session
  // storage entry, and the section 3 sentence of statement 20c E3. Approved by the owner on 22.11.2026.
  '1.4': {
    de: 'Abschnitt 7 nennt die Sicht und die Darstellung von „My workspace“; Abschnitt 3 nennt die Kurzfassung, die unser Server für diese Übersicht zu jedem Projekt ablegt.',
    en: 'section 7 names the view and the layout of My workspace; section 3 names the short summary our server keeps of every project for this overview.',
  },
  // Legal review, document 22, question 1, the change note as drafted (statement 22c, 1: "der Änderungshinweis wie
  // vorgelegt"). The head adds the date and the address of the previous version around it.
  '1.5': {
    de: 'Abschnitt 7 nennt zwei Einträge nicht mehr, die die Oberfläche seit Release 3.5.0 nicht mehr anlegt: die weggeklickten Hinweise (cc.workspace.coachMarks.dismissed) und die übersprungenen Fragen im Design (cc:design-skip-questions:…).',
    en: 'section 7 no longer names two entries the interface stopped writing with release 3.5.0: the dismissed hints (cc.workspace.coachMarks.dismissed) and the skipped questions in Design (cc:design-skip-questions:…).',
  },
  // Owner decision 27.11.2026 (release 3.5.4), on the pattern of 1.5: the entry for the view in My workspace is
  // removed, because it is no longer kept.
  '1.6': {
    de: 'Abschnitt 7 nennt den Eintrag für die Sicht in „My workspace“ (cc.workspace.lens) nicht mehr, weil die Oberfläche ihn seit Release 3.5.4 nicht mehr anlegt.',
    en: 'section 7 no longer names the entry for the view in My workspace (cc.workspace.lens), which the interface stopped keeping with release 3.5.4.',
  },
  // Statement 26c (1), the change notice in the lawyer's wording. Her closing sentence names the address of the
  // previous version without its date, so the head writes it so (PREVIOUS_UNDATED).
  '1.7': {
    de: 'Abschnitt 7 nennt vier weitere Einträge, mit denen sich Ihr Browser merkt, ob Ihnen der Einstieg und die Führung durch die drei Ansichten schon gezeigt wurden.',
    en: 'section 7 names four further entries with which your browser remembers whether the introduction and the guide through the three views have already been shown to you.',
  },
};

/**
 * The versions whose change notice, in the lawyer's wording, names the previous version by its address alone —
 * "Die vorige Fassung finden Sie unter …" / "The previous version is at …" (statement 26c (1)) — where 1.2 to 1.6 add
 * its date ("vom …" / "of …").
 */
const PREVIOUS_UNDATED: ReadonlySet<PrivacyVersionId> = new Set<PrivacyVersionId>(['1.7']);

/**
 * The head of the policy for a version: its version line and, from 1.2, the change note in the lawyer's wording
 * (legal review, documents 19 and 21) with the real address of the previous version. Version 1.1 keeps the line it
 * was published with.
 */
export function privacyHeadFor(id: PrivacyVersionId, lang: LegalLang): string {
  const note = CHANGE_NOTES[id];
  const prev = previousPrivacyVersion(id);
  if (!note || !prev) return lang === 'de' ? '**Stand:** {{releaseDate}}.' : 'Version of {{releaseDate}}.';
  const v = privacyVersion(id);
  const undated = PREVIOUS_UNDATED.has(id);
  if (lang === 'de') {
    return [
      `**Fassung ${v.id}, Stand ${v.date.de}.**`,
      `Geändert am ${v.date.de}: ${note.de} Die vorige Fassung ${undated ? '' : `vom ${prev.date.de} `}finden Sie unter ${privacyVersionAddress(prev.id, 'de')}.`,
    ].join('\n\n');
  }
  return [
    `Version ${v.id}, as of ${v.date.en}.`,
    `Changed on ${v.date.en}: ${note.en} The previous version ${undated ? '' : `of ${prev.date.en} `}is at ${privacyVersionAddress(prev.id, 'en')}.`,
  ].join('\n\n');
}
