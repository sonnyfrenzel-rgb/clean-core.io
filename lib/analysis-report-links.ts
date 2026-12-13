/**
 * Where clean core breaks along the process — the analysis report v2 (mockup `docs/roadmap/analysis-handover-v2-mockup.html`,
 * owner 13.12.2026): each step of the reconstructed process with the business rules and the findings in its lines.
 *
 * A new derivation over what the engine already produced, with no engine change: the steps carry line ranges
 * (`process.steps[].anchors`), the rules carry line ranges (`rules[].anchors`), every finding a line
 * (`EvidenceFinding.lineStart`, and `lines` for a finding that is one per object). **A rule or a finding belongs to a
 * step when its line falls inside one of the step's ranges.** Where ranges nest or overlap, the line belongs to the
 * narrowest range that holds it (the first step on a tie), so nothing is counted twice. What falls inside no step is
 * counted as outside — said, never spread over the steps.
 *
 * Pure: no React, no fetch. What it links is reading, not evidence: the links are not in the signed run and are
 * never signed (the About page of the report says so).
 */

export interface LinkAnchor {
  lineStart: number;
  lineEnd: number;
}

export interface LinkStepInput {
  ref: string;
  name: string;
  anchors: readonly LinkAnchor[];
}

export interface LinkRuleInput {
  id: string;
  anchors: readonly LinkAnchor[];
}

export interface LinkFindingInput {
  kind: string;
  severity: string;
  objectName?: string;
  lineStart: number;
  lines?: number[];
}

export interface LinkUnassessedInput {
  label: string;
  line: number;
}

export interface StepFinding {
  kind: string;
  severity: string;
  object: string | null;
  line: number;
}

export interface StepLink {
  ref: string;
  name: string;
  anchors: readonly LinkAnchor[];
  /** The ids of the rules with a line in this step, in rule order. */
  rules: string[];
  /** Every finding place in the step's lines, most severe first, then by line. */
  findings: StepFinding[];
  /** The statements not assessed in the step's lines. */
  unassessed: Array<{ label: string; line: number }>;
}

export interface StepLinks {
  steps: StepLink[];
  /** The step a line belongs to, or null when it stands in no step. */
  stepOf: (line: number) => string | null;
  /** Rules with no line in any step (constants used across steps, for instance). */
  rulesOutside: string[];
  /** Finding places in no step. */
  findingsOutside: number;
  /** Statements not assessed in no step. */
  unassessedOutside: number;
}

const SEVERITY_RANK: Readonly<Record<string, number>> = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
export const severityRank = (s: string): number => SEVERITY_RANK[s] ?? 9;

/** Every place of a finding: its own list where the engine gives one, else its first line. */
export function findingPlaces(f: Pick<LinkFindingInput, 'lineStart' | 'lines'>): number[] {
  return f.lines && f.lines.length ? [...new Set(f.lines)] : [f.lineStart];
}

export function linkSteps(input: {
  steps: readonly LinkStepInput[];
  rules: readonly LinkRuleInput[] | null;
  findings: readonly LinkFindingInput[];
  unassessed: readonly LinkUnassessedInput[];
}): StepLinks {
  // Every range of every step, narrowest first; on the same width the earlier step wins.
  const ranges = input.steps
    .flatMap((s, i) => s.anchors.map((a) => ({ ref: s.ref, order: i, from: Math.min(a.lineStart, a.lineEnd), to: Math.max(a.lineStart, a.lineEnd) })))
    .sort((a, b) => a.to - a.from - (b.to - b.from) || a.order - b.order);
  const stepOf = (line: number): string | null => {
    if (!Number.isFinite(line)) return null;
    const hit = ranges.find((r) => line >= r.from && line <= r.to);
    return hit ? hit.ref : null;
  };

  const links: StepLink[] = input.steps.map((s) => ({ ref: s.ref, name: s.name, anchors: s.anchors, rules: [], findings: [], unassessed: [] }));
  const byRef = new Map(links.map((l) => [l.ref, l] as const));

  const rulesOutside: string[] = [];
  for (const r of input.rules ?? []) {
    const refs = new Set<string>();
    for (const a of r.anchors) {
      const from = Math.min(a.lineStart, a.lineEnd);
      const to = Math.max(a.lineStart, a.lineEnd);
      // The rule's range falls inside a step when its first and last line do.
      const first = stepOf(from);
      if (first && stepOf(to) === first) refs.add(first);
    }
    if (!refs.size) rulesOutside.push(r.id);
    for (const ref of refs) byRef.get(ref)?.rules.push(r.id);
  }

  let findingsOutside = 0;
  for (const f of input.findings) {
    for (const line of findingPlaces(f)) {
      const ref = stepOf(line);
      const link = ref ? byRef.get(ref) : undefined;
      if (!link) {
        findingsOutside += 1;
        continue;
      }
      link.findings.push({ kind: f.kind, severity: f.severity, object: f.objectName?.trim().toUpperCase() || null, line });
    }
  }
  for (const l of links) l.findings.sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || a.line - b.line);

  let unassessedOutside = 0;
  for (const u of input.unassessed) {
    const ref = stepOf(u.line);
    const link = ref ? byRef.get(ref) : undefined;
    if (!link) unassessedOutside += 1;
    else link.unassessed.push({ label: u.label, line: u.line });
  }

  return { steps: links, stepOf, rulesOutside, findingsOutside, unassessedOutside };
}

/** "5", "5, 7" or "1–6" — the steps a set of lines falls in, in step order; "—" when none. */
export function stepWords(lines: readonly number[], links: Pick<StepLinks, 'stepOf' | 'steps'>): string {
  const order = new Map(links.steps.map((s, i) => [s.ref, i] as const));
  const refs = [...new Set(lines.map((l) => links.stepOf(l)).filter((r): r is string => r !== null))].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  if (!refs.length) return '—';
  // A run of three or more consecutive steps reads as a range.
  const idx = refs.map((r) => order.get(r) ?? 0);
  const consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (refs.length >= 3 && consecutive) return `${refs[0]}–${refs[refs.length - 1]}`;
  return refs.join(', ');
}
