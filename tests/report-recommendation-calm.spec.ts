import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildAbapEvidence, type EvidenceKind } from '../lib/abap/evidence-model';
import { routeExtensibility } from '../lib/abap/extensibility-router';
import { KIND_LABEL } from '../lib/findings-view';
import { reportRecommendation } from '../lib/analysis-handover';
import { APP_VERSION } from '../lib/version';

/**
 * 3.5.9: every engine recommendation the analysis report quotes — the finding cards, Appendix A, the Word file and
 * the workbook's Findings sheet all go through `reportRecommendation` — reads calm and names the edition the run
 * bound. Display layer only: the signed evidence keeps the engine's words (`buildAbapEvidence` is asserted unchanged
 * below). Two sweeps over every finding kind:
 *
 *   - the source: every literal of every `recommendation:` the finding producers in lib/abap write, templates with
 *     their placeholders, so a kind no fixture reaches is still read;
 *   - the engine: every starter example, retired example, corpus case and engine fixture, under the engines whose
 *     wording differs (3.0.11, 3.4.0, 3.5.5 and this release), for both targets — and the route's reasons with them.
 *
 * Server-free. Never reads tests/prozess-benchmark.
 */

const ROOT = path.join(__dirname, '..');
type Target = 'public' | 'private';
const TARGETS: readonly Target[] = ['private', 'public'];

/** Shouting the engine once wrote: urgency is the severity chip's job, not the sentence's. */
const SHOUT = /\b(?:IMMEDIATELY|NOT|MUST|NEVER|DO NOT)\b/;
/** A generic or old edition name — the report names the bound edition, or an edition outright by today's name. */
const GENERIC_EDITION = /S\/4HANA Cloud(?! Public Edition)|S\/4HANA (?:Public|Private) Cloud|S\/4HANA Cloud,? Private Edition/;

function problems(text: string, target: Target): string[] {
  const out = reportRecommendation(text, target);
  const found: string[] = [];
  if (SHOUT.test(out)) found.push(`shouts: ${out}`);
  if (GENERIC_EDITION.test(out)) found.push(`names a generic or old edition for ${target}: ${out}`);
  if (/SAP SAP\b|SAP Cloud ERP Private Edition|\(Public Edition\) Public/.test(out)) found.push(`a name doubled: ${out}`);
  return found;
}

/* ------------------------------------------------------------------ the source */

/** The literals of every `recommendation:` value in a file; a template's placeholders stand as `X`. */
function recommendationLiterals(src: string): string[] {
  const out: string[] = [];
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const at = lines[i].indexOf('recommendation:');
    if (at < 0 || /recommendation:\s*string\s*[;,]/.test(lines[i]) || /^\s*(\*|\/\/)/.test(lines[i])) continue;
    // The value runs to the next property of the same object, or the object's end.
    const indent = lines[i].search(/\S/);
    let end = i + 1;
    while (end < lines.length && !(lines[end].search(/\S/) <= indent && /^\s*([\w$]+\??:|[}\])])/.test(lines[end]))) end += 1;
    const value = [lines[i].slice(at + 'recommendation:'.length), ...lines.slice(i + 1, end)].join('\n');
    const literal = /'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`|"((?:[^"\\\n]|\\.)*)"/g;
    for (const m of value.matchAll(literal)) {
      const body = m[1] ?? m[2] ?? m[3] ?? '';
      if (m[2] !== undefined) {
        // Strings inside a placeholder are recommendation text too (`${x ? 'a' : 'b'}`).
        for (const inner of body.matchAll(/\$\{([^}]*)\}/g)) for (const q of inner[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)) out.push(q[1]);
        out.push(body.replace(/\$\{[^}]*\}/g, 'X'));
      } else out.push(body);
    }
  }
  return out.map((t) => t.replace(/\\'/g, "'")).filter((t) => /[a-z]{3}/.test(t));
}

const PRODUCERS = fs
  .readdirSync(path.join(ROOT, 'lib/abap'))
  .filter((f) => f.endsWith('.ts'))
  .map((f) => `lib/abap/${f}`)
  .filter((f) => /recommendation:/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));

test('the source sweep reads the producers, the known shouting sentence among them', () => {
  expect(PRODUCERS).toContain('lib/abap/evidence-model.ts');
  const literals = PRODUCERS.flatMap((f) => recommendationLiterals(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  expect(literals.length).toBeGreaterThan(60);
  expect(literals.some((t) => t.startsWith('REPLACE IMMEDIATELY'))).toBe(true);
  expect(literals.some((t) => t.includes('IAM app descriptor in S/4HANA Cloud'))).toBe(true);
});

test('every recommendation literal in the engine reads calm and edition-correct in the report, for both targets', () => {
  const found: string[] = [];
  for (const f of PRODUCERS) {
    for (const t of recommendationLiterals(fs.readFileSync(path.join(ROOT, f), 'utf8'))) {
      for (const target of TARGETS) found.push(...problems(t, target).map((p) => `${f}: ${p}`));
    }
  }
  expect(found).toEqual([]);
});

/* ------------------------------------------------------------------ the engine */

function fixtures(): Array<{ file: string; code: string }> {
  const files: string[] = [];
  for (const d of ['public/starter-examples', 'tests/fixtures/retired-starter-examples', 'tests/fixtures/starter-examples-3.0.17']) {
    for (const f of fs.readdirSync(path.join(ROOT, d))) if (/\.(abap|txt)$/.test(f)) files.push(`${d}/${f}`);
  }
  for (const c of fs.readdirSync(path.join(ROOT, 'tests/korpus/cases'))) {
    for (const f of fs.readdirSync(path.join(ROOT, 'tests/korpus/cases', c))) if (/\.(abap|txt)$/.test(f)) files.push(`tests/korpus/cases/${c}/${f}`);
  }
  for (const f of fs.readdirSync(path.join(ROOT, 'tests/fixtures'))) if (f.endsWith('.abap')) files.push(`tests/fixtures/${f}`);
  return files.map((file) => ({ file, code: fs.readFileSync(path.join(ROOT, file), 'utf8') }));
}

const ENGINES = ['3.0.11', '3.4.0', '3.5.5', APP_VERSION];

test('every finding the engines write on the fixtures, by kind: calm and edition-correct in the report; the evidence keeps its words', () => {
  test.setTimeout(240_000);
  const kinds = new Set<EvidenceKind>();
  const found: string[] = [];
  let shoutingSigned = 0;
  for (const engine of ENGINES) {
    for (const target of TARGETS) {
      for (const { file, code } of fixtures()) {
        const evidence = buildAbapEvidence(code, path.basename(file), target, undefined, engine);
        for (const f of evidence.findings) {
          kinds.add(f.kind);
          if (/REPLACE IMMEDIATELY/.test(f.recommendation)) shoutingSigned += 1;
          found.push(...problems(f.recommendation, target).map((p) => `${engine} ${file} ${f.kind}: ${p}`));
        }
        const route = routeExtensibility(evidence, target, engine);
        for (const t of [route.rationale, ...route.assumptions]) found.push(...problems(t, target).map((p) => `${engine} ${file} route: ${p}`));
      }
    }
  }
  expect(found).toEqual([]);
  // The signed evidence is not touched: the engine still writes its own sentence, the report calms it.
  expect(shoutingSigned).toBeGreaterThan(0);
  // Most kinds are reached here; the source sweep above reads the rest.
  expect(kinds.size).toBeGreaterThanOrEqual(25);
  for (const k of kinds) expect(Object.keys(KIND_LABEL)).toContain(k);
});

test('the calming, case by case', () => {
  expect(reportRecommendation('REPLACE IMMEDIATELY with official SAP released APIs (OData APIs, BAPIs) or RAP actions. Do NOT perform direct writes in S/4HANA.', 'private')).toBe(
    'Replace with released SAP APIs (OData APIs, BAPIs) or RAP actions. Do not perform direct writes in S/4HANA.',
  );
  expect(reportRecommendation('Map it to an IAM app descriptor in S/4HANA Cloud.', 'private')).toBe('Map it to an IAM app descriptor in SAP Cloud ERP Private.');
  expect(reportRecommendation('Map it to an IAM app descriptor in S/4HANA Cloud.', 'public')).toBe('Map it to an IAM app descriptor in SAP S/4HANA Cloud Public Edition.');
  // Without a bound target the generic name stays: the report does not guess the edition.
  expect(reportRecommendation('Map it to an IAM app descriptor in S/4HANA Cloud.', null)).toBe('Map it to an IAM app descriptor in S/4HANA Cloud.');
  // An edition named outright is never renamed to the bound one — a condition about the other edition stays one.
  const when = 'Replace it when the target is SAP S/4HANA Cloud Public Edition: then with a Fiori Elements app.';
  expect(reportRecommendation(when, 'private')).toBe(when);
  expect(reportRecommendation('It fails in SAP S/4HANA Cloud (Public Edition).', 'private')).toBe('It fails in SAP S/4HANA Cloud Public Edition.');
  // An older engine's edition names, by today's names, whichever target the run bound.
  expect(reportRecommendation('S/4HANA Private Cloud deployment model selected — Tier-2 unreleased API wrapping is available.', 'private')).toBe(
    'SAP Cloud ERP Private deployment model selected — Tier-2 unreleased API wrapping is available.',
  );
  expect(reportRecommendation('Direct writes are strictly prohibited in S/4HANA Public Cloud.', 'private')).toBe('Direct writes are strictly prohibited in SAP S/4HANA Cloud Public Edition.');
  expect(reportRecommendation('Keep it while the program runs in SAP S/4HANA Cloud, Private Edition.', 'public')).toBe('Keep it while the program runs in SAP Cloud ERP Private.');
  // ABAP statements in capitals are code, not shouting, and stay as written.
  expect(reportRecommendation('Remove explicit COMMIT WORK; use GET BADI, WITHOUT AUTHORITY-CHECK where intended.', 'private')).toBe(
    'Remove explicit COMMIT WORK; use GET BADI, WITHOUT AUTHORITY-CHECK where intended.',
  );
});
