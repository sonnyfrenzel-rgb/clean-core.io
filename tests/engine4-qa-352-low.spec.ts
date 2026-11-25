import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { readSource } from '../lib/engine4/index';
import { callGraph } from '../lib/engine4/calls';

/**
 * The three LOW engine 4 findings of the QA review of the 3.5.2 candidate, taken over by the engine 4 strand
 * (25.11.2026). Probes written here.
 */

const graph = (lines: string[]) => {
  const r = readSource(lines.join('\n'));
  return callGraph(r.statements, r.tree);
};

test('a receiver that is an attribute of a superclass resolves to its declared type', () => {
  const g = graph([
    'REPORT zsup.',
    'CLASS lcl_sender DEFINITION.',
    '  PUBLIC SECTION.',
    '    METHODS send.',
    'ENDCLASS.',
    'CLASS lcl_sender IMPLEMENTATION.',
    '  METHOD send.',
    '  ENDMETHOD.',
    'ENDCLASS.',
    'CLASS lcl_base DEFINITION.',
    '  PROTECTED SECTION.',
    '    DATA mo_sender TYPE REF TO lcl_sender.',
    'ENDCLASS.',
    'CLASS lcl_base IMPLEMENTATION.',
    'ENDCLASS.',
    'CLASS lcl_child DEFINITION INHERITING FROM lcl_base.',
    '  PUBLIC SECTION.',
    '    METHODS run.',
    'ENDCLASS.',
    'CLASS lcl_child IMPLEMENTATION.',
    '  METHOD run.',
    '    mo_sender->send( ).',
    '  ENDMETHOD.',
    'ENDCLASS.',
  ]);
  const call = g.edges.find((e) => e.kind === 'method' && e.from.includes('RUN'));
  expect(call, JSON.stringify(g.edges)).toBeDefined();
  expect(call!.to).toBe('METHOD LCL_SENDER=>SEND');
  expect(call!.how).toBe('static');
});

test('a cycle of superclasses does not hang the FINAL check of dispatch', () => {
  const started = Date.now();
  const g = graph([
    'REPORT zcyc.',
    'CLASS lcl_a DEFINITION INHERITING FROM lcl_b.',
    '  PUBLIC SECTION.',
    '    METHODS go.',
    'ENDCLASS.',
    'CLASS lcl_b DEFINITION INHERITING FROM lcl_a.',
    'ENDCLASS.',
    'CLASS lcl_a IMPLEMENTATION.',
    '  METHOD go.',
    '  ENDMETHOD.',
    'ENDCLASS.',
    'START-OF-SELECTION.',
    '  DATA lo TYPE REF TO lcl_b.',
    '  lo->go( ).',
    // Declared in no class of the cycle: the FINAL check walks up and must stop.
    '  lo->other( ).',
  ]);
  expect(Date.now() - started).toBeLessThan(5000);
  expect(g.edges.some((e) => e.kind === 'method')).toBe(true);
});

test('the L0 header names the three places the product reads engine 4', () => {
  const head = fs.readFileSync(path.join(__dirname, '..', 'lib', 'engine4', 'tokens.ts'), 'utf8').split('*/')[0];
  expect(head).not.toMatch(/wired into no run/);
  for (const f of ['statement-reader.ts', 'sap-class-references.ts', 'engine4-process.ts']) expect(head).toContain(f);
});
