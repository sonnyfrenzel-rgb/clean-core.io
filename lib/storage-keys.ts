/**
 * Every key the app writes to the browser's `localStorage` or `sessionStorage`, with what it is for and how long it
 * stays — the register behind privacy policy section 7 ("Cookies & Tracking").
 *
 * Why a register: the list in section 7 fell behind the code twice (a session key from 3.0.21 was missing until the
 * privacy review of 3.2.0, which asked for a test that keeps code and list together). `tests/storage-keys-register.spec.ts`
 * reads every `setItem` and `removeItem` call in `app/`, `components/`, `hooks/` and `lib/`, resolves the key it
 * names — a literal, a template, a constant, a key function, an import, a parameter through its callers — and fails
 * on a key that is not registered here, on one it cannot resolve, and on an entry here that nothing writes. It also
 * holds `namedInPolicy` against the current privacy policy in both languages: true means section 7 names the key,
 * false means it does not (yet) — so the gap is a line in this file, not a surprise in a review.
 *
 * Release rule (lawyer, statement 26c (2), 13.12.2026): a key section 7 does not name blocks a release unless the
 * amended policy ships with it. The one way past is an exception the owner grants, recorded on the entry
 * (`exception`: approved, submitted to the lawyer, deadline); the spec fails on an unnamed key without one and on the
 * day after its deadline.
 *
 * Pure and import-free, so the spec and any page can read it.
 */

export type StorageArea = 'local' | 'session';

export interface StorageKeyEntry {
  /** The key, or for a family of keys the fixed part before the variable one (`match: 'prefix'`). */
  key: string;
  /** `prefix`: the key is `key` followed by a project id, a version or similar. */
  match: 'exact' | 'prefix';
  area: StorageArea;
  /** What the entry holds, in a few words. */
  holds: string;
  /** Why the interface needs it — what it steers. */
  purpose: string;
  /** How long it stays. `local` stays until the reader clears site data unless the line says otherwise. */
  lifetime: string;
  /** Who can cause it to be written. */
  writtenFor: 'signed-in' | 'demo' | 'anyone';
  /** Whether privacy policy section 7 names the key today (both languages). */
  namedInPolicy: boolean;
  /**
   * Only on a key with `namedInPolicy: false` (statement 26c (2)): the owner's exception that lets a release ship the
   * key before section 7 names it. ISO days: `approved` — the owner granted it; `submitted` — it went to the lawyer,
   * before the release; `deadline` — the last day the key may stay unnamed. `tests/storage-keys-register.spec.ts`
   * fails on an unnamed key without an exception and once the deadline has passed.
   */
  exception?: StorageKeyException;
}

/** The owner's exception for a key not yet named in section 7 (statement 26c (2)). */
export interface StorageKeyException {
  /** ISO day the owner approved the exception. */
  approved: string;
  /** ISO day it was submitted to the lawyer — before the release that ships the key. */
  submitted: string;
  /** ISO day by which section 7 must name the key; the register spec fails from the day after. */
  deadline: string;
}

/** How the policy spells an entry: the key, or a family with "…" for the variable part. */
export function policyName(entry: Pick<StorageKeyEntry, 'key' | 'match'>): string {
  return entry.match === 'prefix' ? `${entry.key}…` : entry.key;
}

export const STORAGE_KEYS: readonly StorageKeyEntry[] = Object.freeze([
  /* ------------------------------------------------------------------ local storage */
  {
    key: 'cleancore.demo.v1',
    match: 'exact',
    area: 'local',
    holds: 'the state of the demo workspace (which stages were opened, choices made in it)',
    purpose: 'the demo picks up where the reader left it',
    lifetime: 'until "Reset demo" or cleared site data',
    writtenFor: 'demo',
    namedInPolicy: true,
  },
  {
    key: 'cc.demo.tour.v1',
    match: 'exact',
    area: 'local',
    holds: 'how far the demo tour got',
    purpose: 'the tour resumes at its station',
    lifetime: 'until "Show tips again" or cleared site data',
    writtenFor: 'demo',
    namedInPolicy: true,
  },
  {
    key: 'cc.workspace.firstLook.seen',
    match: 'exact',
    area: 'local',
    holds: 'the ids of the last 50 projects whose first look was shown',
    purpose: 'the first look opens by itself only on the first visit to a project',
    lifetime: 'until cleared site data; bounded to 50 projects',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.newProject.introSeen',
    match: 'exact',
    area: 'local',
    holds: '"yes"',
    purpose: 'the introduction in the new-project dialog is shown once',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.workspace.analysis.read',
    match: 'exact',
    area: 'local',
    holds: 'the ids of the last 50 projects whose analysis was opened with a result',
    purpose: 'the hint pointing to the analysis goes once it was read',
    lifetime: 'until cleared site data; bounded to 50 projects',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.processMap.outline',
    match: 'exact',
    area: 'local',
    holds: '"open" or "closed"',
    purpose: 'the outline beside the process map keeps the reader\'s choice',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.processMap.outline.page',
    match: 'exact',
    area: 'local',
    holds: '"open" or "closed"',
    purpose: 'the same choice for the process map on Analyze, Business view, kept apart',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  // My workspace (3.3.0, ADR-123 (W9), `lib/workspace-prefs.ts`). Section 7 names it since privacy policy 1.4 (lawyer,
  // statement 20c E1, in the wording of document 20, 2.1/2.2). Its sibling `cc.workspace.lens` is a clean-up since
  // the owner removed the lens on 27.11.2026 (STORAGE_CLEANUPS below).
  {
    key: 'cc.workspace.mode',
    match: 'exact',
    area: 'local',
    holds: '"tiles" or "list"',
    purpose: 'My workspace shows the programs as tiles or as the list',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  // The "Figures" switch of My workspace (3.2.0, AB-14b) stores nothing: owner decision 15.11.2026, so
  // `cc.workspace.figures` is gone and privacy policy 1.3 need not name it.
  // Analyze, Business (3.2.0, AB-4, ADR-118; `lib/analyze-progress.ts`): section 7 names these since privacy policy 1.3.
  // Analyze start mode (3.5.8, ADR-146; `lib/analyze-opening.ts`): section 7 names these since privacy policy 1.7
  // (statement 26c (1), in the lawyer's wording).
  {
    key: 'cc.analyze.opened.',
    match: 'prefix',
    area: 'local',
    holds: '"1": that the opening screen was shown for this project in this browser, never when',
    purpose: 'the opening screen plays once per project and browser, not on every open',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.analyze.guide.done',
    match: 'exact',
    area: 'local',
    holds: '"1": that the guide through the three views was given once in this browser',
    purpose: 'the guide is offered on the first project opened in a browser only',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.analyze.guide.on',
    match: 'exact',
    area: 'session',
    holds: 'the id of the project whose guide is running in this tab',
    purpose: 'the guide keeps its place across the view switch within the tab',
    lifetime: 'until the tab is closed',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.analyze.guide.after',
    match: 'exact',
    area: 'session',
    holds: 'the id of the project whose guide just ended in this tab',
    purpose: 'the one line "You have seen the three views" shows once after the guide',
    lifetime: 'until the tab is closed',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.analyze.walked.',
    match: 'prefix',
    area: 'local',
    holds: '"1": that the walk-through of the analysis was finished or its hint dismissed, never when',
    purpose: 'the soft-gate hint goes, the two endings and "What you can do next" show',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.analyze.nextHidden.',
    match: 'prefix',
    area: 'local',
    holds: 'that "Hide" was pressed on "What you can do next" for this project',
    purpose: 'the card stays hidden for this project until it is brought back',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.analyze.toolOpened.',
    match: 'prefix',
    area: 'local',
    holds: 'that a tool after Analyze was opened once for this project',
    purpose: 'the tool bar shows its "Next" tag only once a later tool was used',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc-fr-derived-',
    match: 'prefix',
    area: 'local',
    holds: '"1" per project',
    purpose: 'the requirements of a project were derived, so the page shows them instead of the start button',
    lifetime: 'until cleared site data',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc-design-writing-',
    match: 'prefix',
    area: 'local',
    holds: 'a tab id and a time, per project',
    purpose: 'a design being written in another tab is not started twice',
    lifetime: 'removed when the writing ends; a stale one expires after the longest writing time',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc-business-layer-writing-',
    match: 'prefix',
    area: 'local',
    holds: 'a tab id and a time, per project',
    purpose: 'a documentation being written in another tab is not started twice',
    lifetime: 'removed when the writing ends; a stale one expires after the longest writing time',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.auth.signedIn',
    match: 'exact',
    area: 'local',
    holds: '"1" — nothing about the account',
    purpose: 'a public page loads the sign-in SDK only where an account was signed in, so it contacts nobody else before sign-in',
    lifetime: 'removed on sign-out and on an expired session',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  /* ---------------------------------------------------------------- session storage */
  {
    key: 'cc:rules-draft:',
    match: 'prefix',
    area: 'session',
    holds: 'an unsaved draft of the business rules being edited, per project',
    purpose: 'a reload in the same tab does not lose the draft',
    lifetime: 'until saved or discarded, or the tab is closed',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc_chunk_reload_at',
    match: 'exact',
    area: 'session',
    holds: 'the time of the last automatic reload',
    purpose:
      'a page that failed to load after a new release reloads once, not in a loop; only with the signed-in hint set — without sign-in the browser’s own record of a reload is the guard and nothing is written (lib/stale-build.ts)',
    lifetime: 'until the tab is closed',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
  {
    key: 'cc.terms.declined.',
    match: 'prefix',
    area: 'session',
    holds: 'the Terms version whose change notice was set aside',
    purpose: 'the notice is asked again at the next sign-in, not on every page',
    lifetime: 'removed on acceptance; otherwise until the tab is closed',
    writtenFor: 'signed-in',
    namedInPolicy: true,
  },
]);

/**
 * Keys the app no longer writes or reads, removed once from the browser — clean-ups, not entries. Section 7 does not
 * name them: a key nothing stores any more needs no sentence (lawyer, statement 22c, 1 (3) and (4): the removal is good
 * practice, but the policy makes no promise about it). `tests/storage-keys-register.spec.ts` allows exactly these keys
 * in a `removeItem` call outside the register above, never in a `setItem`, and fails on a clean-up nothing removes.
 */
export interface StorageCleanupEntry {
  key: string;
  match: 'exact' | 'prefix';
  area: StorageArea;
  /** What the entry held while it was written. */
  held: string;
  /** Since when nothing writes it, and why it is removed. */
  why: string;
}

/** The dismissed coach marks of the old workspace page, gone with 3.5.0 (statement 22c, 1). */
export const RETIRED_COACH_MARKS_KEY = 'cc.workspace.coachMarks.dismissed';

/** The lens "Read as Business · IT · Management" of My workspace, gone with 3.5.4 (owner decision 27.11.2026). */
export const RETIRED_WORKSPACE_LENS_KEY = 'cc.workspace.lens';

export const STORAGE_CLEANUPS: readonly StorageCleanupEntry[] = Object.freeze([
  {
    key: RETIRED_COACH_MARKS_KEY,
    match: 'exact',
    area: 'local',
    held: 'the ids of the coach marks dismissed on the workspace page',
    why:
      'the workspace page and its coach marks are gone since 3.5.0 (register entry removed in f296dce9); browsers that had it keep a leftover until it is removed once at the next signed-in visit (lib/storage-cleanup.ts; privacy policy 1.5 no longer names it, statement 22c, 1)',
  },
  {
    key: RETIRED_WORKSPACE_LENS_KEY,
    match: 'exact',
    area: 'local',
    held: '"business", "it" or "management" — the view the tiles of My workspace were read in',
    why:
      'My workspace shows one view for everyone since 3.5.4 (owner decision 27.11.2026): the lens and its key are gone; a value a browser kept is removed once at the next signed-in visit (lib/storage-cleanup.ts). Privacy policy 1.6 no longer names it (owner decision 27.11.2026, on the pattern of statement 22c, 1)',
  },
]);
