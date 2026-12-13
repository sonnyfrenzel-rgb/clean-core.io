import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildRapScaffold, planUnits, readEngineFacts } from '../lib/transformation';
import { ooTypesPhrase } from '../lib/transformation/rap-contract';
import { SCAFFOLD_VERSION } from '../lib/transformation/types';
import { corpusFiles, examplePath, readExample } from './helpers/starter-example-files';

/**
 * Scaffold version 25 (13.12.2026): a TYPES statement the engine writes into a class or an interface names the length
 * of `c`, `n` and `x`. Outside classes ABAP takes an omitted length as 1; in a class or interface a TYPES statement must
 * name it. abaplint 2.120.145 reports the omission as a syntax error ("Specify LENGTH in OO context for types c, n, x
 * and p", abaplint/abaplint#2405) and found it in the 1,000-line starter example (`TYPES gv_batch_mode TYPE c.` in
 * `ty_run_result`). This spec checks the generated text itself, so it holds whichever abaplint is installed.
 * Server-free.
 */

const FIXTURES = path.join(__dirname, 'fixtures', 'transformation');
const SOURCES = [
  ...corpusFiles().map((f) => examplePath(f)),
  ...fs.readdirSync(FIXTURES).filter((f) => f.endsWith('.abap')).map((f) => path.join(FIXTURES, f)),
];

function rapAbap(source: string) {
  const facts = readEngineFacts(source);
  return buildRapScaffold(planUnits(source, {}, facts), facts).files.filter((f) => /\.(clas|intf)(\.[\w]+)?\.abap$/.test(f.path));
}

/** A TYPES statement (or component) of type c, n or x with no length — the omission a class does not allow. */
const NO_LENGTH = /^\s*TYPES\s+[\w/]+\s+TYPE\s+[cnx]\s*\.\s*$/im;

test('the phrase of a TYPES statement gets the standard length of c, n and x, and nothing else changes', () => {
  expect(SCAFFOLD_VERSION).toBeGreaterThanOrEqual(25);
  expect(ooTypesPhrase('TYPE c')).toBe('TYPE c LENGTH 1');
  expect(ooTypesPhrase('TYPE N')).toBe('TYPE n LENGTH 1');
  expect(ooTypesPhrase('TYPE x')).toBe('TYPE x LENGTH 1');
  for (const kept of ['TYPE c LENGTH 10', 'TYPE p LENGTH 8 DECIMALS 0', 'TYPE i', 'TYPE string', 'TYPE abap_bool', 'TYPE STANDARD TABLE OF c WITH DEFAULT KEY', 'TYPE RANGE OF string']) {
    expect(ooTypesPhrase(kept), kept).toBe(kept);
  }
});

test('the 1,000-line starter example: the run result carries its one-character globals with their length', () => {
  const logic = rapAbap(readExample('ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap')).find((f) => f.path.endsWith('_logic.clas.abap'));
  expect(logic).toBeDefined();
  expect(logic!.content).toMatch(/^\s*TYPES gv_batch_mode TYPE c LENGTH 1\.$/m);
  expect(logic!.content).toMatch(/^\s*TYPES gv_simulation TYPE c LENGTH 1\.$/m);
});

test('no class or interface of any RAP scaffold has a TYPES statement of c, n or x without a length', () => {
  expect(SOURCES.length).toBeGreaterThanOrEqual(11);
  for (const file of SOURCES) {
    for (const f of rapAbap(fs.readFileSync(file, 'utf8'))) {
      const hit = NO_LENGTH.exec(f.content);
      expect(hit?.[0].trim() ?? '', `${path.basename(file)} → ${f.path}`).toBe('');
    }
  }
});
