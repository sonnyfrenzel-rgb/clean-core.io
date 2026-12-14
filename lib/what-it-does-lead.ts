/**
 * The lead of "What this program does" (Analyze, Business view): what the program is for, in business words, before
 * what it touches (owner, 14.12.2026: *"the reader must understand at once what the ABAP program is about"*). The
 * block opened on the summary's side effects — "Creates purchase orders and starts workflows in SAP. The result is a
 * list on screen." for an emergency purchase approval of 552 lines; "A read-only report on materials, material plant
 * data and storage location stock." for a stock valuation.
 *
 * **Nothing new is read.** Every word is a plain step name the map already shows (`plainLabels`, the names "How it
 * runs" tells the story in), an object word the summary already says (`ProgramSummaryFacts.reads`, the glossary's
 * word for a table the engine read), or a fixed connective. Every sentence carries the line range the steps it names
 * stand on. Three rules, the first that holds speaks; where none holds, the block keeps the summary's sentences:
 *
 *   1. **A decision after business checks** — the story has a "Decide X" step after at least two business "Check …"
 *      steps (a check of the run itself — authority, inputs, a file — does not count). "Decides the approval of a
 *      purchase requisition after checking it, the vendor and the price." The object is the read object whose word
 *      ends in a checked noun ("purchase requisitions" ← "Check requisition"). A second sentence says what the
 *      deciding step does inside, from its own steps: whom it asks ("Find X" beside "Request Y": "It asks the
 *      department head or the manager for approval") and what an approval leads to (a "…ed?" check followed by a
 *      "Create Z" step: "if approved, it creates a purchase order").
 *   2. **One business check that works something out** — the program's only business "Check X" step opens steps
 *      that calculate, request, rate, compare or determine: "Checks the deliveries: it calculates the expected charge,
 *      requests the carrier quote and rates the deviation."
 *   3. **What the run works out** — the run's own top steps that calculate, collect, rate, decide or export: "Calculates
 *      valuations of materials, …", "Calculates risk scores and decides actions for each sales order", "Exports billing
 *      documents … to the application server". A step's loop ("For each sales order") is said only where its noun is
 *      an object word the engine read.
 *
 * It says what the program does — never why (that stays "Why it exists", with its caution). Pure: no React, no DOM,
 * no network, no model.
 */

import type { ProcessSkeleton, SkeletonNode } from '@/lib/abap/process-skeleton';
import type { ProcessStory } from '@/lib/process-story';
import type { ProgramSummaryFacts } from '@/lib/program-summary-text';

/** One sentence and the line range it stands on — the shape of `AroundSentence` (`lib/around-the-map.ts`). */
export interface LeadSentence {
  text: string;
  anchor: string;
}

export interface WhatItDoesLead {
  /** One or two sentences, the first says what the program is for. */
  sentences: LeadSentence[];
  /** Which rule spoke. */
  rule: 'decision' | 'check' | 'work';
}

export interface LeadInput {
  story: ProcessStory | null | undefined;
  skeleton: ProcessSkeleton | null | undefined;
  /** The plain name of a node — `PlainLabels.nodes`. */
  labelOf: (nodeId: string) => string;
  facts: ProgramSummaryFacts | null | undefined;
}

/** A story step that checks something: "Check vendor", "Validate entries", "Verify price". */
const CHECK_STEP = /^(?:check|validate|verify)\s+(.+)$/i;
/** A step that decides something: "Decide approval". */
const DECIDE_STEP = /^decide\s+(.+)$/i;
/** A check of the run itself, not of the business case — who may run it, what was entered or uploaded. */
const RUN_CHECK = /\b(?:authority|authori[sz]ations?|input|inputs|selection|parameters?|file|upload)\b/i;
/** The business checks named in the deciding sentence; the rest stand in "How it runs". */
export const LEAD_CHECKS = 3;
/** The steps of a check said in rule 2, the most telling verbs first. */
const INNER_RANK = ['rate', 'compare', 'request', 'calculate', 'determine'] as const;
/** The verbs of rule 3. */
const WORK_STEP = /^(calculate|collect|rate|decide|export)\s+(.+)$/i;

const anchorOf = (from: number, to: number): string => (to > from ? `L${from}-${to}` : `L${from}`);
const clean = (label: string): string => label.replace(/[?.!]\s*$/, '').trim();
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const article = (noun: string): string => `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;
const theOf = (noun: string): string => (/^(?:the|a|an|its|it|each|every|all)\b/i.test(noun) ? noun : `the ${noun}`);
const singular = (word: string): string => word.replace(/ies$/, 'y').replace(/s$/, '');
const verbS = (verb: string): string => {
  const v = verb.toLowerCase();
  return /(?:s|sh|ch|x)$/.test(v) ? `${v}es` : `${v}s`;
};
const join = (items: readonly string[], word: 'and' | 'or' = 'and'): string =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;

/** The tables the engine read for the business that have a word — "purchase requisitions", lower case — with their line. */
function objectWords(facts: ProgramSummaryFacts | null | undefined): Array<{ word: string; line: number }> {
  return (facts?.reads ?? [])
    .filter((o) => (o.kind === 'business' || o.kind === 'custom') && !!o.word)
    .map((o) => ({ word: (o.word as string).replace(/\s*\([^)]*\)$/, '').toLowerCase(), line: o.line }));
}

const lineOf = (n: SkeletonNode): number => n.anchor?.lineStart ?? Number.MAX_SAFE_INTEGER;
const byLine = (a: SkeletonNode, b: SkeletonNode): number => lineOf(a) - lineOf(b);

/** The nodes directly in a region, in source order. */
function inRegion(skeleton: ProcessSkeleton, region: string | null | undefined): SkeletonNode[] {
  if (!region) return [];
  return skeleton.nodes.filter((n) => n.region === region && n.anchor).sort(byLine);
}

/** The line ranges a node reads on, itself and in every region it opens (a join is one read of several tables). */
function readsUnder(skeleton: ProcessSkeleton, node: SkeletonNode, seen = new Set<string>()): Array<[number, number]> {
  const out: Array<[number, number]> = node.kind === 'read' && !node.expandsTo && node.anchor ? [[node.anchor.lineStart, node.anchor.lineEnd]] : [];
  const region = node.expandsTo;
  if (region && !seen.has(region)) {
    seen.add(region);
    for (const child of inRegion(skeleton, region)) out.push(...readsUnder(skeleton, child, seen));
  }
  return out;
}

/** The run's own top steps: the main entry's nodes (START-OF-SELECTION first), in source order. */
function topSteps(skeleton: ProcessSkeleton): SkeletonNode[] {
  const entries = [...new Set(skeleton.nodes.map((n) => n.region).filter((r) => r.startsWith('entry:')))];
  const main = entries.filter((r) => /^entry:START-OF-SELECTION/i.test(r));
  return (main.length ? main : entries).flatMap((r) => inRegion(skeleton, r)).sort(byLine);
}

/**
 * True when one of two nodes can follow the other in a run: a path of the skeleton's flows leads from the earlier to
 * the later one. A flow back to an earlier line (a loop's way round) is not followed, so two arms of one decision
 * inside a loop are not on one path because the loop comes round again.
 */
function onOnePath(skeleton: ProcessSkeleton, a: SkeletonNode, b: SkeletonNode): boolean {
  const [from, to] = lineOf(a) <= lineOf(b) ? [a, b] : [b, a];
  const line = new Map(skeleton.nodes.map((n) => [n.id, lineOf(n)]));
  const next = new Map<string, string[]>();
  for (const e of skeleton.edges ?? []) {
    if ((line.get(e.to) ?? 0) < (line.get(e.from) ?? 0)) continue;
    next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  }
  const seen = new Set<string>([from.id]);
  const queue = [from.id];
  while (queue.length) {
    const id = queue.shift() as string;
    if (id === to.id) return true;
    for (const n of next.get(id) ?? []) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return false;
}

/* ------------------------------------------------------------------ rule 1 */

function decisionLead(input: LeadInput, objects: Array<{ word: string; line: number }>): LeadSentence[] | null {
  const { story, skeleton, labelOf } = input;
  if (!story) return null;
  const checks: string[] = [];
  let first: number | null = null;
  for (const step of story.steps) {
    const m = step.anchor ? /^L(\d+)(?:-(\d+))?$/.exec(step.anchor) : null;
    if (!m) continue;
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : start;
    for (const part of step.text.split(/,\s*then\s+/i).map(clean)) {
      const decide = DECIDE_STEP.exec(part);
      if (decide) {
        // A decision with fewer than two business checks before it does not speak; a later one may (QA 819327aebf11).
        if (checks.length < 2 || first === null) continue;
        const decision = decide[1].trim().toLowerCase();
        // The case the decision is about: the read object whose word ends in a checked noun.
        const words = [...new Set(objects.map((o) => o.word))];
        const subjectAt = checks.findIndex((c) => words.some((w) => singular(w) === c || singular(w).endsWith(` ${c}`)));
        const subject = subjectAt >= 0 ? singular(words.find((w) => singular(w) === checks[subjectAt] || singular(w).endsWith(` ${checks[subjectAt]}`)) as string) : null;
        const said = checks.slice(0, LEAD_CHECKS).map((c, i) => (i === subjectAt ? (i === 0 ? 'it' : theOf(subject as string)) : theOf(c)));
        const lead: LeadSentence = {
          text: `Decides ${theOf(decision)}${subject ? ` of ${article(subject)}` : ''} after checking ${join(said)}.`,
          anchor: anchorOf(first, Math.max(end, first)),
        };
        const inside = skeleton ? decisionInside(skeleton, labelOf, part) : null;
        return inside ? [lead, inside] : [lead];
      }
      const check = CHECK_STEP.exec(part);
      if (!check || RUN_CHECK.test(check[1])) continue;
      const noun = check[1].trim().toLowerCase();
      if (checks.includes(noun)) continue;
      checks.push(noun);
      if (first === null) first = start;
    }
  }
  return null;
}

/** What the deciding step does inside: whom it asks, and what an approval leads to — from its own steps. */
function decisionInside(skeleton: ProcessSkeleton, labelOf: (id: string) => string, decideLabel: string): LeadSentence | null {
  const node = skeleton.nodes
    .filter((n) => n.expandsTo && n.anchor && clean(labelOf(n.id)).toLowerCase() === decideLabel.toLowerCase())
    .sort(byLine)[0];
  if (!node) return null;
  const inside = inRegion(skeleton, node.expandsTo);
  const named = inside.map((n) => ({ node: n, label: clean(labelOf(n.id)) }));
  const used: SkeletonNode[] = [];
  const parts: string[] = [];
  const finds = named.filter((x) => /^find\s+\S/i.test(x.label));
  const request = named.find((x) => /^request\s+\S/i.test(x.label));
  if (finds.length && request) {
    const whom = [...new Set(finds.map((x) => x.label.replace(/^find\s+/i, '').toLowerCase()))];
    parts.push(`it asks ${join(whom.map(theOf), 'or')} for ${request.label.replace(/^request\s+/i, '').toLowerCase()}`);
    used.push(...finds.map((x) => x.node), request.node);
  }
  const gate = named.find((x) => x.node.kind === 'gateway' && /^[A-Za-z]+ed$/.test(x.label));
  const made = gate ? named.find((x) => lineOf(x.node) > lineOf(gate.node) && /^(?:create|post)\s+\S/i.test(x.label)) : undefined;
  if (gate && made) {
    const [verb, ...rest] = made.label.split(/\s+/);
    parts.push(`if ${gate.label.toLowerCase()}, it ${verbS(verb)} ${article(rest.join(' ').toLowerCase())}`);
    used.push(gate.node, made.node);
  }
  if (!parts.length) return null;
  const lines = used.map(lineOf);
  return { text: `${capital(parts.join('; '))}.`, anchor: anchorOf(Math.min(...lines), Math.max(...used.map((n) => n.anchor?.lineEnd ?? lineOf(n)))) };
}

/* ------------------------------------------------------------------ rule 2 */

function checkLead(input: LeadInput): LeadSentence | null {
  const { skeleton, labelOf } = input;
  if (!skeleton) return null;
  const checks = topSteps(skeleton).filter((n) => {
    const m = CHECK_STEP.exec(clean(labelOf(n.id)));
    return !!m && !RUN_CHECK.test(m[1]) && !!n.expandsTo;
  });
  if (checks.length !== 1) return null;
  const check = checks[0];
  const what = (CHECK_STEP.exec(clean(labelOf(check.id))) as RegExpExecArray)[1].toLowerCase();
  const inner = inRegion(skeleton, check.expandsTo)
    .map((n) => ({ node: n, label: clean(labelOf(n.id)) }))
    .map((x) => ({ ...x, rank: INNER_RANK.indexOf(x.label.split(/\s+/)[0].toLowerCase() as (typeof INNER_RANK)[number]) }))
    .filter((x) => x.rank >= 0 && /\s/.test(x.label));
  if (inner.length < 2) return null;
  // The most telling verbs; of two with the same verb, the later one (what the check builds up to). Only steps on one
  // path are joined with "and": a step on another arm of the same decision is left out (QA 5a3d2d61765a).
  const chosen: typeof inner = [];
  for (const x of [...inner].sort((a, b) => a.rank - b.rank || lineOf(b.node) - lineOf(a.node))) {
    if (chosen.length === LEAD_CHECKS) break;
    if (chosen.every((c) => onOnePath(skeleton, c.node, x.node))) chosen.push(x);
  }
  if (chosen.length < 2) return null;
  chosen.sort((a, b) => byLine(a.node, b.node));
  const phrases = chosen.map((x) => {
    const [verb, ...rest] = x.label.split(/\s+/);
    return `${verbS(verb)} ${theOf(rest.join(' ').toLowerCase())}`;
  });
  const lines = chosen.map((x) => lineOf(x.node));
  return { text: `Checks ${theOf(what)}: it ${join(phrases)}.`, anchor: anchorOf(Math.min(...lines), Math.max(...chosen.map((x) => x.node.anchor?.lineEnd ?? lineOf(x.node)))) };
}

/* ------------------------------------------------------------------ rule 3 */

function workLead(input: LeadInput, objects: Array<{ word: string; line: number }>): LeadSentence | null {
  const { skeleton, labelOf } = input;
  if (!skeleton) return null;
  const top = topSteps(skeleton);
  const work = top.filter((n) => WORK_STEP.test(clean(labelOf(n.id)))).slice(0, 2);
  if (!work.length) return null;
  const words = new Set(objects.map((o) => o.word));
  /** The loop a step runs over, when its noun is an object word the engine read: "sales order". */
  const loopNoun = (n: SkeletonNode): string | null => {
    for (const child of inRegion(skeleton, n.expandsTo)) {
      if (child.kind !== 'loop') continue;
      const m = /^for each\s+(.+)$/i.exec(clean(labelOf(child.id)));
      const noun = m?.[1].toLowerCase();
      if (noun && [...words].some((w) => singular(w) === noun)) return noun;
    }
    return null;
  };
  /** The object words of the tables the run read up to and with this step, the first three. */
  let readFrom: number | null = null;
  const readUpTo = (n: SkeletonNode): string[] => {
    const out: string[] = [];
    for (const step of top) {
      if (lineOf(step) > lineOf(n)) break;
      const ranges = readsUnder(skeleton, step);
      const found = objects.filter((o) => ranges.some(([a, b]) => o.line >= a && o.line <= b)).map((o) => o.word);
      if (found.length && readFrom === null) readFrom = lineOf(step);
      for (const w of found) if (!out.includes(w)) out.push(w);
    }
    return out.slice(0, 3);
  };
  const phrases: Array<{ text: string; loop: string | null }> = [];
  for (const n of work) {
    const [, verbRaw, restRaw] = WORK_STEP.exec(clean(labelOf(n.id))) as RegExpExecArray;
    const verb = verbRaw.toLowerCase();
    const rest = restRaw.toLowerCase();
    const loop = loopNoun(n);
    if (verb === 'export') {
      const to = /^to\s+(.+)$/.exec(rest);
      const what = readUpTo(n);
      if (!to || !what.length) return null;
      phrases.push({ text: `exports ${join(what)} to ${theOf(to[1])}`, loop: null });
    } else if (verb === 'collect') {
      const what = loop ? [`${loop}s`] : readUpTo(n);
      if (!what.length) return null;
      phrases.push({ text: `collects ${rest} of ${loop ? 'the ' : ''}${join(what)}`, loop: null });
    } else if (loop) {
      phrases.push({ text: `${verbS(verb)} ${rest}`, loop });
    } else {
      // What it calculates over is said only where the calculation is the run's one piece of work: beside a second
      // one ("… and decides actions") the objects read before it need not be what it calculates on.
      const what = verb === 'calculate' && work.length === 1 ? readUpTo(n) : [];
      phrases.push({ text: `${verbS(verb)} ${rest}${what.length ? ` of ${join(what)}` : ''}`, loop: null });
    }
  }
  const loops = [...new Set(phrases.map((p) => p.loop).filter((l): l is string => !!l))];
  // One loop for all: said once, at the end ("… and decides actions for each sales order").
  const text = loops.length === 1 && phrases.every((p) => p.loop === loops[0] || p.loop === null) && phrases.filter((p) => p.loop).length === phrases.length
    ? `${join(phrases.map((p) => p.text))} for each ${loops[0]}`
    : join(phrases.map((p) => (p.loop ? `${p.text} for each ${p.loop}` : p.text)));
  const from = Math.min(readFrom ?? Number.MAX_SAFE_INTEGER, ...work.map(lineOf));
  const to = Math.max(...work.map((n) => n.anchor?.lineEnd ?? lineOf(n)));
  return { text: `${capital(text)}.`, anchor: anchorOf(from, to) };
}

/** The lead, or null where no rule holds — the block then keeps the summary's sentences. */
export function whatItDoesLead(input: LeadInput): WhatItDoesLead | null {
  try {
    const objects = objectWords(input.facts);
    const decision = decisionLead(input, objects);
    if (decision) return { sentences: decision, rule: 'decision' };
    const check = checkLead(input);
    if (check) return { sentences: [check], rule: 'check' };
    const work = workLead(input, objects);
    if (work) return { sentences: [work], rule: 'work' };
  } catch {
    return null;
  }
  return null;
}
