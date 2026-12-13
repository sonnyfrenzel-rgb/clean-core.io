/**
 * Machine strings a reader must never meet — the patterns behind
 * `tests/machine-strings-guard.spec.ts`.
 *
 * The 3.0 gap audit (01.10.2026) found the Management answer reading "It waits
 * for … condition contract:coverage-incomplete:6 × local function-module call",
 * a decision card showing "blocked:qualified:AC-1/side-by-side-cap+592e7a6c667f",
 * an assumption revision "unconfirmed:no-currency@no-horizon/no-cadence#3opt+…",
 * "(roadmap 3.5)" at the end of a sentence for a process owner, and the
 * Analyze stage listing "standard-table-write" as if it were a word. Each was a
 * key, an id or a build reference that was correct for the code and meaningless
 * for the reader. They keep their place in tooltips and technical details; on
 * the face of a screen the wording says what the key means.
 *
 * Every pattern is a *kind* of string, not a list of the sentences that were
 * fixed, so the next contract code or the next roadmap reference is caught too.
 */
import fs from 'fs';
import type { Page } from '@playwright/test';
import { pageSettled } from './design-rendered';

export interface MachinePattern {
  id: string;
  what: string;
  re: RegExp;
}

/**
 * Hyphenated English words with three or more parts. The raw-enum pattern
 * below would otherwise catch them; each is ordinary prose in this product.
 */
export const ENGLISH_HYPHENATED = new Set([
  'side-by-side', 'end-to-end', 'up-to-date', 'out-of-date', 'day-to-day', 'one-to-one', 'one-to-many',
  'many-to-many', 'step-by-step', 'line-by-line', 'case-by-case', 'out-of-the-box', 'state-of-the-art',
  'point-in-time', 'not-yet-known', 'to-be', 'as-is', 'hard-to-read', 'easy-to-read', 'built-in',
  'peer-to-peer', 'face-to-face', 'well-known', 'free-of-charge', 'ready-to-use', 'ready-to-run',
  'all-or-nothing', 'first-come-first-served', 'word-for-word', 'side-by-side-only', 'read-only',
  'follow-up', 'sign-in', 'two-factor', 'run-by-run', 'object-by-object', 'one-by-one', 'year-by-year',
  'by-the-way', 'off-the-shelf', 'in-app-only', 'do-it-yourself', 'mother-in-law', 'pay-as-you-go',
  'ready-to-deploy', 'never-been-run', 'at-a-glance', 'up-to-the-minute', 'back-and-forth',
  'run-of-the-mill', 'in-the-loop', 'end-of-life', 'out-of-scope', 'line-of-business', 'end-of-support',
  'one-time-only', 'one-off', 'cross-check', 'counter-check', 'not-determined',
  // SAP Activate's name for the workshop method, in the owner's limits sentence of the
  // fit-to-standard stages (owner decision 22.10.2026) — prose, not a key.
  'fit-to-standard',
  // Proper names of published artefacts, named as the source of a figure: SAP's
  // release-state repository is called this, and the product says whose list it reads.
  'abap-atc-cr-cv-s4hc',
]);

export const MACHINE_PATTERNS: MachinePattern[] = [
  { id: 'roadmap-ref', what: 'a roadmap step number', re: /\broadmap (?:step )?\d+(?:\.\d+)+/i },
  { id: 'adr-ref', what: 'an ADR number', re: /\bADR-\d{2,3}\b/ },
  { id: 'qa-ref', what: 'a QA review reference', re: /\(QA\b|\bQA (?:full |delta )?review of [0-9a-f]{6,}/ },
  { id: 'contract-key', what: 'a contract or condition key', re: /\b(?:contract|condition|limit|gap|cost|need):[a-z][a-z0-9-]*[a-z0-9]/ },
  {
    id: 'revision-tag',
    what: 'a revision tag (state prefix with a colon)',
    re: /\b(?:blocked|unconfirmed|qualified|confirmed|unbound|derived|rejected):[a-zA-Z0-9]/,
  },
  { id: 'revision-hash', what: 'a revision hash', re: /[+#@][0-9a-f]{8,}\b|#\d+opt[=+]|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{12,64}\b/ },
  { id: 'raw-enum', what: 'a raw enum value (kebab-case key)', re: /\b[a-z]+(?:-[a-z0-9]+){2,}\b/g },
  { id: 'raw-enum-snake', what: 'a raw enum value (snake_case key)', re: /\b(?:not|no|is|has|in|out|model|engine|cost|state|risk)_[a-z]+(?:_[a-z]+)*\b/ },
];

/**
 * The findings in one piece of text. `raw-enum` is checked word by word against
 * `ENGLISH_HYPHENATED`; every other pattern counts on its first match.
 */
export function machineStringsIn(text: string): { id: string; match: string }[] {
  const out: { id: string; match: string }[] = [];
  for (const p of MACHINE_PATTERNS) {
    if (p.id === 'raw-enum') {
      for (const m of text.matchAll(p.re)) {
        const word = m[0];
        if (ENGLISH_HYPHENATED.has(word)) continue;
        out.push({ id: p.id, match: word });
      }
      continue;
    }
    const m = text.match(p.re);
    if (m) out.push({ id: p.id, match: m[0] });
  }
  return out;
}

// ── the rendered walk, shared by tests/machine-strings-guard.spec.ts (the project's routes) and
//    tests/machine-strings-demo.spec.ts (the demo's), two files so the shard plan can run them on two shards ──

/** A route of the walk and the element that says it has rendered. */
export interface WalkRoute {
  url: string;
  ready: string;
}

/** Visible text outside code blocks, one entry per text node. Runs in the page. */
export function visibleProse(): string[] {
  const skip = 'pre, code, kbd, samp, textarea, script, style, noscript, template, nextjs-portal';
  const out: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.nodeValue || '').trim();
    if (!text) continue;
    const el = n.parentElement;
    if (!el || el.closest(skip)) continue;
    if (!el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) continue;
    const box = el.getBoundingClientRect();
    if (box.width <= 1 && box.height <= 1) continue;
    out.push(text);
  }
  // Text split across sibling spans ("condition " + "contract:x") is read whole as well.
  const blocks = Array.from(document.querySelectorAll<HTMLElement>('p, li, h1, h2, h3, h4, dd, td, th, button, a, label'))
    .filter((el) => !el.closest(skip) && el.checkVisibility() && !el.querySelector('pre, code'))
    .map((el) => el.innerText.trim())
    .filter(Boolean);
  return [...out, ...blocks];
}

async function openRoute(page: Page, url: string, ready: string): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 240_000 });
  // The workspace is gated on the profile; a profile read that loses a race with
  // a compiling dev server renders the 404 once. One reload, then it must stand.
  if (!(await page.locator(ready).first().waitFor({ timeout: 60_000 }).then(() => true, () => false))) {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.locator(ready).first().waitFor({ timeout: 90_000 });
  }
  await page.waitForFunction(pageSettled, 750, { polling: 150, timeout: 60_000 }).catch(() => undefined);
}

// The text around the map in its end state (3.2.0, AB-6), where the first insights' end state stood.
const FIRST_LOOK_DONE = '[data-around-the-map="ready"]';

/**
 * Opens every route, as a person reads it, and returns each machine string on its face. `mask`: the seeded
 * account's own address and ids, which are test data, not product text; `projectId` is also written as
 * `{project}` in the findings. Route by route into `MACHINE_STRINGS_OUT` when set, so a long walk that stops half
 * way still says what it saw.
 */
export async function walkForMachineStrings(
  page: Page,
  routes: readonly WalkRoute[],
  mask: readonly string[],
  projectId: string | null,
): Promise<{ hits: string[]; read: number }> {
  const hits: string[] = [];
  let read = 0;
  const named = (url: string) => (projectId ? url.replace(projectId, '{project}') : url);
  for (const r of routes) {
    await openRoute(page, r.url, r.ready);
    if (r.url.includes('?view=')) await page.locator(FIRST_LOOK_DONE).first().waitFor({ timeout: 60_000 }).catch(() => undefined);
    // Management reads its decision from a route; the audit found the keys in exactly that answer.
    if (r.url.includes('project/') && (r.url.endsWith('view=management') || r.url.endsWith('/redesign'))) {
      await page.locator('[data-decision-card], [data-decision-status]').first().waitFor({ timeout: 60_000 }).catch(() => undefined);
      await page.waitForFunction(pageSettled, 1500, { polling: 200, timeout: 60_000 }).catch(() => undefined);
    }
    // A stage's provenance line sits behind "Details" (owner 02.10.2026); open
    // every one, so the collapsed line is read as well and nothing escapes the walk.
    const closedMeta = page.locator('[data-stage-meta-toggle][aria-expanded="false"]');
    for (let i = await closedMeta.count(); i > 0; i--) await closedMeta.first().click();
    const texts = await page.evaluate(visibleProse);
    read += texts.length;
    const seen = new Set<string>();
    for (const raw of texts) {
      const t = mask.filter(Boolean).reduce((x, v) => x.split(v).join('·'), raw);
      for (const h of machineStringsIn(t)) {
        const key = `${h.id}:${h.match}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push(`${named(r.url)}  [${h.id}] ${h.match}  ← ${t.replace(/\s+/g, ' ').slice(0, 140)}`);
      }
    }
    if (process.env.MACHINE_STRINGS_OUT) {
      fs.writeFileSync(process.env.MACHINE_STRINGS_OUT, `${hits.join('\n')}\n# read up to ${named(r.url)}\n`);
    }
  }
  return { hits, read };
}
