import { RISK_RULES } from './config.mjs';

/**
 * What a QA engineer sees before reading a single hunk — and what costs no
 * tokens to see. The model gets these signals as facts, so it spends its
 * reasoning on judging them instead of rediscovering them.
 */

export function riskTags(path) {
  return RISK_RULES.filter((r) => r.test(path)).map((r) => r.tag);
}

export function isElevated(tags) {
  const elevated = new Set(RISK_RULES.filter((r) => r.elevated).map((r) => r.tag));
  return tags.some((t) => elevated.has(t));
}

/**
 * Patterns that weaken a test suite. Each is a signal, not a verdict: deleting
 * an assertion is sometimes right. The reviewer is asked to confirm or clear
 * every one, which is what keeps a green suite from being green by subtraction.
 */
const WEAKENING = [
  { signal: 'test skipped or focused', re: /^\+.*\b(test|it|describe)\.(skip|only|fixme)\(/ },
  { signal: 'lint gate loosened', re: /^\+.*--max-warnings\s+\d+/ },
  { signal: 'lint or type check suppressed', re: /^\+.*(eslint-disable|@ts-ignore|@ts-nocheck|@ts-expect-error)/ },
  { signal: 'test timeout raised', re: /^\+.*(test\.setTimeout|timeout:\s*\d{5,})/ },
  { signal: 'retries added', re: /^\+.*retries:\s*[1-9]/ },
];

const REMOVED_EXPECT = /^-\s*(await\s+)?expect\(/;
const ADDED_EXPECT = /^\+\s*(await\s+)?expect\(/;

/**
 * What an `expect(…)` line asserts on: the first argument, whitespace-normalised.
 * Read to its closing parenthesis (quotes respected); an argument that runs past
 * the line is taken to the line's end, so two such lines compare only when equal.
 */
export function expectSubject(line) {
  const start = line.indexOf('expect(');
  if (start < 0) return null;
  let depth = 0;
  let quote = null;
  let out = '';
  for (let i = start + 'expect('.length; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        out += ch + (line[i + 1] ?? '');
        i++;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) break;
      depth--;
    } else if (ch === ',' && depth === 0) break;
    out += ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** A unified diff cut at its `@@` lines (text without any is one hunk); the `---`/`+++` file names are dropped. */
function hunks(diffText) {
  let cur = [];
  const out = [cur];
  for (const line of diffText.split('\n')) {
    if (line.startsWith('@@')) {
      cur = [];
      out.push(cur);
    } else if (!line.startsWith('--- ') && !line.startsWith('+++ ')) cur.push(line);
  }
  return out;
}

/**
 * A removed `expect(` is "assertion changed" (lower weight) when the same hunk
 * adds an `expect(` on the same subject — the assertion was rewritten, not
 * dropped. Without such a replacement it stays "assertion removed", whatever a
 * commit message says: an owner decision travels to the reviewer as context
 * (triage `testChanges`), it never clears the signal.
 */
function assertionSignals(path, diffText) {
  const found = [];
  for (const hunk of hunks(diffText)) {
    const added = hunk.filter((l) => ADDED_EXPECT.test(l)).map(expectSubject);
    for (const line of hunk.filter((l) => REMOVED_EXPECT.test(l))) {
      const at = added.indexOf(expectSubject(line));
      if (at >= 0) {
        added.splice(at, 1);
        found.push({ file: path, signal: 'assertion changed', weight: 'low', line: line.slice(0, 160) });
      } else found.push({ file: path, signal: 'assertion removed', weight: 'high', line: line.slice(0, 160) });
    }
  }
  return found;
}

export function testSignals(path, diffText) {
  const found = assertionSignals(path, diffText);
  for (const line of diffText.split('\n')) {
    for (const w of WEAKENING) {
      if (w.re.test(line)) found.push({ file: path, signal: w.signal, weight: 'high', line: line.slice(0, 160) });
    }
  }
  return found;
}

/**
 * `Test-Change: owner decision <date> <id>` trailers in the commit messages of
 * the delta (the `# commits` section review.mjs appends to the claims). The
 * reviewer gets them as the owner's stated reason for a test change, to check
 * against the diff; they weaken no signal.
 */
export function testChangeTrailers(claimText) {
  const at = claimText.lastIndexOf('# commits\n');
  if (at < 0) return [];
  const re = /^Test-Change:[ \t]*(owner decision[ \t]+(?:\d{1,2}\.\d{1,2}\.\d{4}|\d{4}-\d{2}-\d{2})[ \t]+\S[^\n]{0,200}?)[ \t]*$/gim;
  const out = new Set();
  let m;
  while ((m = re.exec(claimText.slice(at)))) out.add(m[1].replace(/\s+/g, ' '));
  return [...out];
}

/**
 * Criteria a change says it meets. The release routine quotes acceptance text
 * in bold in the CHANGELOG ("**„…"**") — those quotes are what the step
 * promised, and the reviewer checks each against the delta.
 */
export function acceptanceCriteria(claimText) {
  const out = new Set();
  const re = /\*\*[„"]([^*]{12,400}?)[“"]\*\*/g;
  let m;
  while ((m = re.exec(claimText))) out.add(m[1].replace(/\s+/g, ' ').trim());
  return [...out];
}

/**
 * Facts about a changed dependency manifest, read from the files alone — no npm run (13.12.2026).
 *
 * The lockfile is never sent to the model (config.mjs IGNORED_PATHS: it is generated and huge), so a reviewer that
 * saw `package.json` change an override could not know the lock had changed with it, and raised a HIGH "override
 * not reflected in the lockfile" for a commit that held both. These lines tell the batch holding the manifest which
 * entries changed, whether the lock changed in the same delta, and what the lock at the head resolves each changed
 * name to — so "the lock does not match" is checked against the lock, not guessed.
 *
 * @param changedPaths every path the delta touched, ignored ones included (the lockfile is one)
 * @param read         (rev, path) => text or null — the file at a commit
 * @returns [{ file, lines: string[] }] — one entry per changed package.json that has facts to report
 */
export const MANIFEST_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'overrides'];

/** `{ a: '1', b: { '.': '2', c: '3' } }` → [['a','1'], ['b','2'], ['b > c','3']] — override trees flattened to paths. */
function flatten(value, prefix = '') {
  if (value === null || typeof value !== 'object') return [[prefix, String(value)]];
  return Object.entries(value).flatMap(([k, v]) => (k === '.' ? flatten(v, prefix) : flatten(v, prefix ? `${prefix} > ${k}` : k)));
}

const parseJson = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

export function manifestFacts({ changedPaths, read, base, head, maxNames = 20, maxVersions = 8 }) {
  const changed = new Set(changedPaths);
  const out = [];
  for (const file of [...changed].filter((p) => /(^|\/)package\.json$/.test(p)).sort()) {
    const dir = file.slice(0, file.length - 'package.json'.length);
    const lockPath = `${dir}package-lock.json`;
    const before = parseJson(base ? read(base, file) : null) || {};
    const after = parseJson(read(head, file)) || {};
    const changes = [];
    for (const field of MANIFEST_FIELDS) {
      const a = new Map(flatten(before[field] || {}).filter(([k]) => k));
      const b = new Map(flatten(after[field] || {}).filter(([k]) => k));
      for (const name of new Set([...a.keys(), ...b.keys()])) {
        if (a.get(name) !== b.get(name)) changes.push({ field, name, from: a.get(name) ?? null, to: b.get(name) ?? null });
      }
    }
    if (!changes.length) continue;
    const lockChanged = changed.has(lockPath);
    const lock = parseJson(read(head, lockPath));
    const lines = [
      `${changes.length} entr${changes.length === 1 ? 'y' : 'ies'} changed: ${changes
        .slice(0, maxNames)
        .map((c) => `${c.field}.${c.name} ${c.from ?? '(absent)'} → ${c.to ?? '(removed)'}`)
        .join('; ')}${changes.length > maxNames ? `; and ${changes.length - maxNames} more` : ''}`,
      `${lockPath} changed in this delta: ${lockChanged ? 'YES' : 'NO'}${lock ? '' : ` (no readable ${lockPath} at the head)`}`,
    ];
    if (lock?.packages) {
      for (const c of changes.slice(0, maxNames)) {
        if (!c.to) continue;
        const name = c.name.split(' > ').pop();
        const hits = Object.entries(lock.packages)
          .filter(([p]) => p === `node_modules/${name}` || p.endsWith(`/node_modules/${name}`))
          .map(([p, v]) => `${v?.version ?? '?'} (${p})`);
        // The lock's root entry repeats the manifest's own ranges (not its overrides): a mismatch there is real.
        const root = c.field === 'overrides' ? undefined : lock.packages['']?.[c.field]?.[name];
        lines.push(
          `lock at the head resolves ${name}: ${hits.length ? hits.slice(0, maxVersions).join(', ') + (hits.length > maxVersions ? `, and ${hits.length - maxVersions} more` : '') : 'not installed'}${root !== undefined ? `; its root entry declares ${c.field}.${name} = ${JSON.stringify(root)}` : ''}`,
        );
      }
    }
    out.push({ file, lines });
  }
  return out;
}

/**
 * The whole triage of one delta.
 *
 * @param files   [{ path, status }] for reviewable files
 * @param diffs   Map path → diff text
 * @param claims  added lines of CHANGELOG/README/SECURITY plus commit bodies
 */
export function triage(files, diffs, claims) {
  const perFile = files.map((f) => ({ ...f, tags: riskTags(f.path) }));
  const tags = [...new Set(perFile.flatMap((f) => f.tags))];
  const signals = perFile.flatMap((f) => testSignals(f.path, diffs.get(f.path) || ''));
  const touchesCode = perFile.some((f) => !f.tags.includes('tests'));
  const addsTests = perFile.some((f) => f.tags.includes('tests') && f.status !== 'D');

  return {
    files: perFile,
    tags,
    elevated: isElevated(tags),
    signals,
    testChanges: testChangeTrailers(claims),
    criteria: acceptanceCriteria(claims),
    // A behaviour change with no test in the same delta is the most common way
    // a regression ships. Named here so the reviewer has to look for it.
    codeWithoutTests: touchesCode && !addsTests,
  };
}
