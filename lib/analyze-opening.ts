/**
 * Analyze's start mode — the opening screen and the guide through the three views (mockup
 * `docs/roadmap/analyze-start-mode-mockup.html`, owner decisions of 13.12.2026; ADR-146).
 *
 * **When.** The opening screen plays on the first open of a project in this browser — from a My workspace tile, or
 * right after a start (`?first=1`) — and never on a deep link (a fragment such as `#L42`, `?view=`, or a working
 * address of the page), never on a later open. Help can play it again. The guide follows the opening screen on the
 * first project opened in this browser; Help brings it back.
 *
 * **What.** Four phases, one per engine stage — read the code, rebuild the process, find the rules, sign the run —
 * then "ready". Opening an analysed project replays the stored run at a fixed pace of about five seconds; after a
 * start the last phase ends when the run is signed. Every figure is a fact of the run (`openingFigures`); a fact
 * the run does not carry is left out, never filled in.
 *
 * **Where it is remembered.** In this browser only (ADR-036): `cc.analyze.opened.<projectId>` holds that the opening
 * was shown for a project, `cc.analyze.guide.done` that the guide was given once. No account field, no usage log —
 * a second device shows it once more. The guide's place while it runs is the tab's (`sessionStorage`).
 *
 * Pure: every read and write takes the store, so the spec runs it against a map and the page against the browser's
 * storage, and every access is wrapped — a private window or blocked site data reads as "not yet" and writes
 * nothing, which at worst shows the opening once more.
 */

export const OPENED_PREFIX = 'cc.analyze.opened.';
export const GUIDE_DONE_KEY = 'cc.analyze.guide.done';
/** The tab's guide: the project it runs for (`sessionStorage`). */
export const GUIDE_ON_KEY = 'cc.analyze.guide.on';
/** The tab's line after the guide ("You have seen the three views"): the project it stands for (`sessionStorage`). */
export const GUIDE_AFTER_KEY = 'cc.analyze.guide.after';

/** Fired in this tab when the guide starts, moves on or ends, so every reader updates without a reload. */
export const ANALYZE_GUIDE_EVENT = 'cc-analyze-guide';
/** Help's two entries: start the guide again, play the opening again. */
export const ANALYZE_GUIDE_ASK_EVENT = 'cc-analyze-guide-ask';
export const ANALYZE_OPENING_ASK_EVENT = 'cc-analyze-opening-ask';

/** The part of `Storage` this module uses. */
export interface OpeningStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function get(store: OpeningStore | null, key: string): string | null {
  if (!store) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function set(store: OpeningStore | null, key: string, value: string | null): boolean {
  if (!store) return false;
  try {
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function openedKey(projectId: string): string {
  return `${OPENED_PREFIX}${projectId}`;
}

/** The opening was shown for this project in this browser. Any non-empty value counts. */
export function openedBefore(store: OpeningStore | null, projectId: string): boolean {
  if (!projectId) return true;
  const v = get(store, openedKey(projectId));
  return v !== null && v !== '';
}

/** Recorded when the opening is first shown, so a reload does not play it again. Holds that it happened, no date. */
export function markOpened(store: OpeningStore | null, projectId: string): boolean {
  if (!projectId) return false;
  return set(store, openedKey(projectId), '1');
}

export function guideDone(store: OpeningStore | null): boolean {
  const v = get(store, GUIDE_DONE_KEY);
  return v !== null && v !== '';
}

export function markGuideDone(store: OpeningStore | null): boolean {
  return set(store, GUIDE_DONE_KEY, '1');
}

/* ------------------------------------------------------------------ when */

/**
 * Parameters that make an address a deep link or a working address of Analyze: the opening never plays over them.
 * `first` is the start's own mark, and the one parameter that asks for it.
 */
const DEEP_LINK_PARAMS = ['view', 'reason', 'add', 'origin', 'from', 'layer'] as const;

export type OpeningEntry = 'play' | 'none';

/**
 * Whether the opening plays on this visit. `search` and `hash` are the address's; `opened` what the browser
 * remembers for the project.
 */
export function openingEntry(input: { search: string; hash: string; opened: boolean }): OpeningEntry {
  if (input.opened) return 'none';
  const hash = input.hash.replace(/^#/, '');
  if (hash) return 'none';
  const params = new URLSearchParams(input.search);
  if (DEEP_LINK_PARAMS.some((p) => params.has(p))) return 'none';
  return 'play';
}

/** After a start (`?first=1`) the last phase waits for the signature instead of replaying it. */
export function isFreshStart(search: string): boolean {
  return new URLSearchParams(search).get('first') === '1';
}

/* ------------------------------------------------------------------ the guide */

/** The guide follows the opening only on the first project opened in this browser. */
export function guideFollowsOpening(store: OpeningStore | null): boolean {
  return !guideDone(store);
}

/** The tab's guide: running for this project. */
export function guideOn(session: OpeningStore | null, projectId: string): boolean {
  return !!projectId && get(session, GUIDE_ON_KEY) === projectId;
}

export function guideAfter(session: OpeningStore | null, projectId: string): boolean {
  return !!projectId && get(session, GUIDE_AFTER_KEY) === projectId;
}

/** Starts the guide for a project: it is given now, so it counts as done in this browser. */
export function startGuide(store: OpeningStore | null, session: OpeningStore | null, projectId: string): void {
  if (!projectId) return;
  markGuideDone(store);
  set(session, GUIDE_AFTER_KEY, null);
  set(session, GUIDE_ON_KEY, projectId);
}

/** Ends the guide — "End the guide" or its last stop — and leaves the one line that says where it lives now. */
export function endGuide(session: OpeningStore | null, projectId: string): void {
  if (!projectId) return;
  set(session, GUIDE_ON_KEY, null);
  set(session, GUIDE_AFTER_KEY, projectId);
}

/** "Close" on that line. */
export function closeGuideAfter(session: OpeningStore | null): void {
  set(session, GUIDE_AFTER_KEY, null);
}

export const GUIDE_VIEWS = ['business', 'it', 'management'] as const;
export type GuideView = (typeof GUIDE_VIEWS)[number];

/** The stop after this one, or null on the last stop (Management), whose button goes back to Business. */
export function nextGuideView(view: GuideView): GuideView | null {
  const i = GUIDE_VIEWS.indexOf(view);
  return i >= 0 && i < GUIDE_VIEWS.length - 1 ? GUIDE_VIEWS[i + 1] : null;
}

export function previousGuideView(view: GuideView): GuideView | null {
  const i = GUIDE_VIEWS.indexOf(view);
  return i > 0 ? GUIDE_VIEWS[i - 1] : null;
}

/** What each view answers — in the view switch while the guide runs, and nowhere else (owner decision 13.12.2026). */
export const VIEW_ANSWERS: Readonly<Record<GuideView, string>> = {
  business: 'what it does',
  it: 'how it is built',
  management: 'what to decide',
};

/* ------------------------------------------------------------------ the phases */

export const OPENING_PHASES = ['read', 'process', 'rules', 'sign'] as const;
export type OpeningPhase = (typeof OPENING_PHASES)[number] | 'ready';

/** The phases' labels in the strip. */
export const PHASE_LABELS: Readonly<Record<(typeof OPENING_PHASES)[number], string>> = {
  read: 'Read the code',
  process: 'Rebuild the process',
  rules: 'Find the rules',
  sign: 'Sign the run',
};

/**
 * The replay's clock, in milliseconds: about five seconds, then "ready", then Analyze opens by itself — at most six
 * and a half seconds in all. A fixed pace over a stored run, as the owner accepted (13.12.2026, question 1).
 */
export const REPLAY = Object.freeze({
  read: [0, 1400] as const,
  process: [1400, 3000] as const,
  rules: [3000, 4000] as const,
  sign: [4000, 4700] as const,
  ready: 4700,
  end: 5300,
  auto: 6400,
});

/** Under reduced motion the ready frame stands still and opens after three seconds. */
export const REDUCED_MOTION_AUTO_MS = 3000;
/** How long the opening waits for its facts before it hands over to Analyze without playing. */
export const FACTS_WAIT_MS = 4000;

/**
 * Analyze opens complete (owner, 14.12.2026: "the analysis page should open only once the full BPMN process view
 * with the full narrative is loaded, so the reader has not waited for nothing" — and "it should not look like the
 * intro is holding, it should say why it is loading at that point"). After the replay the opening stays until the
 * page behind it is complete, and names each piece of work still running — the narrative, the signature, the map,
 * the business names, the plain wording — with its state. Skip and "Open the analysis" still open at once.
 *
 * What the Business view reports: `null` for a piece that does not apply to this visit (no model, an invited
 * reader, a stored answer), so it is not listed at all.
 */
export interface PageReadiness {
  /** The start's narrative (model): written before the run is signed. */
  narrative: 'working' | 'done' | null;
  /** The start's one signed run. */
  sign: 'working' | 'done' | null;
  /** The BPMN process map, laid out off the page's thread. */
  map: 'working' | 'done';
  /** The business names on the map (model, at most `NAMING_CEILING_MS`). */
  names: 'working' | 'done' | null;
  /** The plain wording of "What this program does" (model). */
  wording: 'working' | 'done' | null;
}

export type PageWorkKey = keyof PageReadiness;

export interface PageWorkItem {
  key: PageWorkKey;
  label: string;
  /** What it is for, in one short clause. */
  why: string;
  /** Written by a model — shown with the AI chip. */
  ai: boolean;
  state: 'working' | 'done';
}

const PAGE_WORK: ReadonlyArray<Omit<PageWorkItem, 'state'>> = [
  { key: 'narrative', label: 'Writing the narrative', why: 'what the program does, in words', ai: true },
  { key: 'sign', label: 'Signing the run', why: 'so every figure can be checked later', ai: false },
  { key: 'map', label: 'Drawing the BPMN process map', why: 'every step anchored to its code lines', ai: false },
  { key: 'names', label: 'Naming the steps in business words', why: 'so the map reads without ABAP', ai: true },
  { key: 'wording', label: 'Wording the summary in plain language', why: 'the first lines you read', ai: true },
];

/** The work the page behind still does or has done, in the order it happens; a piece that does not apply is left out. */
export function pageWorkItems(readiness: PageReadiness | null): PageWorkItem[] {
  if (!readiness) return [];
  return PAGE_WORK.flatMap((w) => {
    const state = readiness[w.key];
    return state === null ? [] : [{ ...w, state }];
  });
}

/**
 * The page behind is complete: nothing is still working. Without a report there is nothing to wait for — IT and
 * Management report none, and neither does a Business page with no map to draw — so `null` reads as complete.
 */
export function pageComplete(readiness: PageReadiness | null): boolean {
  return pageWorkItems(readiness).every((w) => w.state === 'done');
}

/**
 * How long the page must read complete before the opening hands over — the gap between one piece of work ending and
 * the next one starting (the names are asked a render after the map is drawn) must not open the page early.
 */
export const PAGE_STEADY_MS = 800;
/**
 * The longest the opening stays for the page: the narrative's ceiling (90 s), the names' (45 s) and room for the
 * signature and the map. Past it Analyze opens as it stands and says itself what is still coming.
 */
export const PAGE_WAIT_MS = 150_000;

/** The one live line while the opening waits for the page: the piece of work running now. */
export function pageWaitAnnouncement(items: readonly PageWorkItem[]): string {
  const now = items.find((w) => w.state === 'working');
  return now ? `${now.label} — ${now.why}.` : 'Opening the analysis.';
}

export function phaseAt(t: number): OpeningPhase {
  if (t < REPLAY.process[0]) return 'read';
  if (t < REPLAY.rules[0]) return 'process';
  if (t < REPLAY.sign[0]) return 'rules';
  if (t < REPLAY.ready) return 'sign';
  return 'ready';
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** Ease-out: a counter that rises fast and settles, never past its value. */
export const ease = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);

/** How far a phase is, 0–1, at time `t`. */
export function phaseProgress(phase: (typeof OPENING_PHASES)[number], t: number): number {
  const span = phase === 'sign' ? [REPLAY.sign[0], REPLAY.ready] : REPLAY[phase];
  return clamp01((t - span[0]) / (span[1] - span[0]));
}

/* ------------------------------------------------------------------ the facts */

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low' | 'Info';
export const SEVERITIES: readonly Severity[] = ['Critical', 'High', 'Medium', 'Low', 'Info'];

/** One element of the run's own process model, as the opening draws it. */
export interface OpeningElement {
  id: string;
  /** `event`, `decision` or `step` — the shape. */
  shape: 'event' | 'end' | 'decision' | 'step';
  /** The reconstructed plain name, or the technical token — never a model's name. */
  label: string;
  lineStart: number;
  lineEnd: number;
}

export interface OpeningRule {
  /** The rule's first condition as the code writes it. */
  label: string;
  line: number;
}

/**
 * The facts of the signed run the opening may say. Every field is optional in effect: `null` (or an empty list)
 * means the run does not carry it, and the element that would say it is left out.
 */
export interface OpeningFacts {
  program: string;
  /** The run's line count (`inputFingerprint.lineCount`). */
  lines: number | null;
  /** SAP tables the program reads or writes. */
  tables: number | null;
  /** The map's own count: shapes, and decision points among them. */
  elements: number | null;
  decisions: number | null;
  /** The first elements of the main path, in the map's order, each with its line. */
  path: OpeningElement[];
  rules: number | null;
  /** The first rules, each with its line (at most three). */
  ruleChips: OpeningRule[];
  /** The run's findings by severity; null until the run is signed. */
  findings: Partial<Record<Severity, number>> | null;
  /** "13 Dec 2026, 09:41" — when the run was signed; null when the run does not say. */
  signedAt: string | null;
  /** Source lines the engine placed something on, in order, for the code window. */
  code: Array<{ line: number; text: string }>;
}

/** The findings, in severity order — the order the counter adds them in. */
export function findingsInOrder(findings: Partial<Record<Severity, number>>): Severity[] {
  const out: Severity[] = [];
  for (const s of SEVERITIES) for (let i = 0; i < (findings[s] ?? 0); i++) out.push(s);
  return out;
}

export function findingsTotal(findings: Partial<Record<Severity, number>> | null): number {
  if (!findings) return 0;
  return SEVERITIES.reduce((n, s) => n + (findings[s] ?? 0), 0);
}

/**
 * The breakdown under the findings counter, of the first `shown` findings in severity order — so the count and its
 * breakdown rise together and the counter never says 0 beside "1 critical · 3 high" (the mockup's nit, fixed). The
 * two weightiest severities present are named; nothing when none is shown yet.
 */
export function findingsBreakdown(findings: Partial<Record<Severity, number>> | null, shown: number): string {
  if (!findings || shown <= 0) return '';
  const counted: Partial<Record<Severity, number>> = {};
  for (const s of findingsInOrder(findings).slice(0, shown)) counted[s] = (counted[s] ?? 0) + 1;
  return SEVERITIES.filter((s) => (counted[s] ?? 0) > 0)
    .slice(0, 2)
    .map((s) => `${counted[s]} ${s.toLowerCase()}`)
    .join(' · ');
}

/** The counters at time `t` — they only rise with what the engine has placed, and never past the run's figure. */
export interface OpeningCounters {
  lines: number | null;
  elements: number | null;
  rules: number | null;
  findings: number | null;
  findingsBreakdown: string;
  /** Elements of the path drawn so far. */
  pathShown: number;
  /** Rule chips lit so far. */
  rulesShown: number;
  /** The code line the reading stands on. */
  line: number | null;
}

/**
 * The opening at time `t` of the replay. `signed`: the run is signed — after a start the sign phase holds until it
 * is, and the findings (a fact of the run) count only then.
 */
export function countersAt(facts: OpeningFacts, t: number, signed = true): OpeningCounters {
  const phase = phaseAt(t);
  const at = (p: OpeningPhase) => OPENING_PHASES.indexOf(p as (typeof OPENING_PHASES)[number]);
  const idx = phase === 'ready' ? OPENING_PHASES.length : at(phase);
  const lineCount = facts.lines;
  const linesRead = lineCount === null ? null : idx > 0 ? lineCount : Math.round(lineCount * ease(t / REPLAY.read[1]));
  const pathShown =
    idx < 1 ? 0 : idx > 1 ? facts.path.length : Math.min(facts.path.length, Math.floor(phaseProgress('process', t) * facts.path.length) + 1);
  const elements =
    facts.elements === null ? null : idx < 1 ? 0 : idx > 1 ? facts.elements : Math.round((facts.elements * pathShown) / Math.max(1, facts.path.length));
  const rulesShown = idx < 2 ? 0 : idx > 2 ? facts.ruleChips.length : Math.min(facts.ruleChips.length, Math.floor(phaseProgress('rules', t) * 3) + 1);
  const rules = facts.rules === null ? null : idx < 2 ? 0 : idx > 2 ? facts.rules : Math.round(facts.rules * ease(phaseProgress('rules', t) * 1.1));
  const total = findingsTotal(facts.findings);
  const findings = facts.findings === null || !signed ? null : idx < 3 ? 0 : idx > 3 ? total : Math.round(total * ease(phaseProgress('sign', t) * 1.4));
  let line: number | null = null;
  if (idx === 0 && facts.code.length) {
    const k = ease(t / REPLAY.read[1]);
    line = facts.code[Math.min(facts.code.length - 1, Math.floor(k * (facts.code.length - 1)))].line;
  } else if (idx === 1 && pathShown > 0) {
    line = facts.path[pathShown - 1]?.lineStart ?? null;
  } else if (idx === 2 && rulesShown > 0) {
    line = facts.ruleChips[rulesShown - 1]?.line ?? null;
  }
  return {
    lines: linesRead,
    elements,
    rules,
    findings,
    findingsBreakdown: findings === null ? '' : findingsBreakdown(facts.findings, findings),
    pathShown,
    rulesShown,
    line,
  };
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/**
 * The headline and the line under it, per phase — every number from the facts, a clause left out where one is missing.
 * `signed`: the run is signed; after a start the sign phase says it is being signed until it is. Omitted, not signed —
 * a caller that does not pass the state never announces a signature that is not there.
 */
export function phaseHeadline(facts: OpeningFacts, phase: OpeningPhase, signed = false): { title: string; sub: string } {
  switch (phase) {
    case 'read':
      return {
        title: 'Reading your code',
        sub: [facts.program, facts.lines !== null ? plural(facts.lines, 'line', 'lines') : null, facts.tables ? plural(facts.tables, 'SAP table', 'SAP tables') : null]
          .filter(Boolean)
          .join(' · '),
      };
    case 'process':
      return {
        title: 'Rebuilding the process it runs',
        sub:
          facts.elements !== null
            ? `${plural(facts.elements, 'element', 'elements')}${facts.decisions !== null ? `, ${plural(facts.decisions, 'decision point', 'decision points')}` : ''}, each one on its line in the code`
            : 'Each element on its line in the code',
      };
    case 'rules':
      return {
        title: 'Finding the rules written into the code',
        sub: facts.rules !== null ? `${plural(facts.rules, 'rule', 'rules')} the code decides by — limits, values, conditions` : 'The values the code decides by',
      };
    case 'sign':
      return signed
        ? { title: 'Signing what was found', sub: 'The run is signed. Every figure you see next comes from it.' }
        : { title: 'Signing what was found', sub: 'The run is being signed. Every figure you see next comes from it.' };
    default:
      return { title: 'Your analysis is ready', sub: 'One signed reading, three ways to read it.' };
  }
}

/** The one live line per phase (§2.8): the phase and its result, nothing in between; "signed" only once it is. */
export function phaseAnnouncement(facts: OpeningFacts, phase: OpeningPhase, signed = false): string {
  switch (phase) {
    case 'read':
      return facts.lines !== null ? `Reading the code: ${plural(facts.lines, 'line', 'lines')}.` : 'Reading the code.';
    case 'process':
      return facts.elements !== null
        ? `Process rebuilt: ${plural(facts.elements, 'element', 'elements')}${facts.decisions !== null ? `, ${plural(facts.decisions, 'decision point', 'decision points')}` : ''}.`
        : 'Process rebuilt.';
    case 'rules':
      return facts.rules !== null ? `Rules in the code: ${facts.rules}.` : 'Rules in the code read.';
    case 'sign':
      return signed ? 'Run signed.' : 'Signing the run.';
    default:
      return 'Analysis ready. Three views: Business, IT, Management.';
  }
}

/* ------------------------------------------------------------------ the run */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "13 Dec 2026, 09:41" in the reader's time zone, or null for anything that is not a time. */
export function signedAtWords(value: unknown): string | null {
  if (typeof value !== 'string' || value.length < 10) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

/** The run's findings by severity, read off the signed `evidenceReport`; null when the run carries none. */
export function findingsBySeverity(report: unknown): Partial<Record<Severity, number>> | null {
  if (!Array.isArray(report)) return null;
  const out: Partial<Record<Severity, number>> = {};
  for (const f of report) {
    const s = (f as { severity?: unknown } | null)?.severity;
    if (typeof s === 'string' && (SEVERITIES as readonly string[]).includes(s)) out[s as Severity] = (out[s as Severity] ?? 0) + 1;
  }
  return out;
}

/**
 * The code window: the lines the engine placed an element or a rule on, in order, at most `max`, each as the source
 * writes it (trailing space cut). Lines outside the source are dropped.
 */
export function codeLinesOf(source: string, lines: readonly number[], max = 24): Array<{ line: number; text: string }> {
  const all = source.split(/\r?\n/);
  const wanted = [...new Set(lines.filter((n) => Number.isInteger(n) && n >= 1 && n <= all.length))].sort((a, b) => a - b);
  // Spread over the whole program rather than the first `max`: the reading runs to the end.
  const picked = wanted.length <= max ? wanted : Array.from({ length: max }, (_, i) => wanted[Math.round((i * (wanted.length - 1)) / (max - 1))]);
  return [...new Set(picked)].map((line) => ({ line, text: all[line - 1].replace(/\s+$/, '') }));
}

/* ------------------------------------------------------------------ the guide's stops */

/** One numbered point of a stop: what it is, what it says, and the real element of the page it marks. */
export interface GuidePoint {
  /** A CSS selector of the element the marker goes on — the page's own data hooks and ids. */
  target: string;
  title: string;
  text: string;
}

export interface GuideStop {
  view: GuideView;
  who: string;
  title: string;
  body: string;
  points: [GuidePoint, GuidePoint, GuidePoint];
  next: string;
  nextSub: string;
}

/** This program's own figures for the stops; a figure that is not known leaves its clause out. */
export interface GuideFacts {
  /** Shapes on the map. */
  elements?: number | null;
  /** The signed run's Clean Core Score. */
  score?: number | null;
  /** The signed run's findings. */
  findings?: number | null;
}

/**
 * The three stops (mockup states 4–6). Each says who the view is for, the question it answers and where this
 * program's answer stands on the page — with numbered markers on those elements, inside the page, covering nothing.
 */
export function guideStop(view: GuideView, facts: GuideFacts = {}): GuideStop {
  const n = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
  if (view === 'it') {
    return {
      view,
      who: 'For developers and architects',
      title: 'IT: how is it built, and what is in its way?',
      body: 'The engine’s Clean Core Score with every deduction, and the findings beside their code. Fixed rules, no model, the same on every run.',
      points: [
        { target: '[data-analyze-it-scorebox]', title: 'The score', text: n(facts.score) ? `${facts.score} of 100, and why` : 'the clean core score, and why' },
        { target: '[data-analyze-moves]', title: 'What moves the score', text: 'every deduction, the largest first, with its line' },
        {
          target: '#analyze-focus',
          title: 'Look here first',
          text: n(facts.findings) ? `the weightiest of ${facts.findings.toLocaleString('en-US')} findings, each next to its code` : 'the weightiest findings, each next to its code',
        },
      ],
      next: 'Next: the Management view',
      nextSub: 'Business questions are in Business; IT has its own here.',
    };
  }
  if (view === 'management') {
    return {
      view,
      who: 'For managers and decision makers',
      title: 'Management: what is it for, and what needs deciding?',
      body: 'One page: the purpose, the risk if nothing changes, an indication — not a decision — and the four options. You decide on Decide, with the cost from Economics.',
      points: [
        { target: '#management-answer', title: 'What it is for', text: 'and what needs a decision, in two sentences' },
        { target: '[data-analyze-indication]', title: 'The indication', text: 'what the analysis points to, with its reasons' },
        { target: '#mgmt-options', title: 'The four options', text: 'keep, rebuild, move to SAP standard, retire' },
      ],
      next: 'Finish: start with the process',
      nextSub: 'Back to Business, where the walk-through starts.',
    };
  }
  return {
    view: 'business',
    who: 'For process owners and business readers',
    title: 'Business: what does this program do?',
    body: 'Clean-Core.io rebuilt the process this code runs as a BPMN map. Every step and sentence carries its line in the code — click one to see it.',
    points: [
      { target: '[data-analyze-summary]', title: 'The answer', text: 'what it does, in two sentences, checked against the code' },
      {
        target: '[data-analyze-map]',
        title: 'The process map',
        text: n(facts.elements) ? `${facts.elements.toLocaleString('en-US')} elements from the code; click a step to open its lines` : 'every element from the code; click a step to open its lines',
      },
      { target: '[data-analyze-walk]', title: 'Walk me through it', text: 'stop by stop along the map — the best start' },
    ],
    next: 'Next: the IT view',
    nextSub: 'Same program, same signed run — another question.',
  };
}
