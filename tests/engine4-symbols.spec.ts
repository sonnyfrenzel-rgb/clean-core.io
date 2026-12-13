import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { callGraph } from '../lib/engine4/calls';
import { lookup, scopeKey, symbols } from '../lib/engine4/symbols';
import { valueAt, valueContext } from '../lib/engine4/values';
import { runSymbolShadow } from '../scripts/engine4/shadow-symbols';
import { shadowCorpus } from '../scripts/engine4/shadow';

/**
 * Engine 4.0, L4 symbols (`lib/engine4/symbols.ts`): scopes, declarations and types in one table that the value
 * reading and the call graph both read; method parameters closed over their call sites (`values.ts`,
 * `dispatch.ts`). Inert. Server-free.
 */
const read = (src: string) => readSource(src);
const at = (r: ReturnType<typeof read>, row: number) => r.statements.find((s) => s.start.row === row)!.index;

const SCOPES = `REPORT z.
DATA gv TYPE i.
DATA lo TYPE REF TO lcl_a.
TYPES gv TYPE string.
CLASS lcl_base DEFINITION.
  PUBLIC SECTION.
    METHODS run IMPORTING !iv_x TYPE i.
  PROTECTED SECTION.
    DATA mv_prot TYPE i.
  PRIVATE SECTION.
    DATA mv_priv TYPE i.
ENDCLASS.
CLASS lcl_a DEFINITION INHERITING FROM lcl_base.
  PUBLIC SECTION.
    METHODS run REDEFINITION.
ENDCLASS.
CLASS lcl_base IMPLEMENTATION.
  METHOD run. mv_priv = iv_x. ENDMETHOD.
ENDCLASS.
CLASS lcl_a IMPLEMENTATION.
  METHOD run.
    mv_prot = iv_x.
    mv_priv = 1.
    DATA(lo) = NEW lcl_base( ).
    lo->run( 1 ).
  ENDMETHOD.
ENDCLASS.
FORM f TABLES pt USING pu TYPE REF TO lcl_a CHANGING pc.
  DATA gv TYPE c.
  gv = 'X'.
ENDFORM.
MODULE m OUTPUT.
  DATA mv_mod TYPE i.
ENDMODULE.`;

test.describe('engine4 symbols: scopes and lookup', () => {
  const r = read(SCOPES);
  const t = symbols(r.statements, r.tree);

  test('a local hides a global; a dialog module has no local data', () => {
    expect(scopeKey(t, 'GV', at(r, 30))).toMatch(/^routine:form F#/);
    expect(scopeKey(t, 'GV', at(r, 2))).toBe('global');
    expect(lookup(t, 'MV_MOD', at(r, 33))?.scope).toBe('global');
  });

  test('types and data objects have namespaces of their own', () => {
    expect(lookup(t, 'GV', at(r, 2))?.kind).toBe('data');
    expect(t.types.get('global')?.get('GV')?.kind).toBe('type');
  });

  test('a subclass sees protected attributes of its superclass, never private ones', () => {
    expect(lookup(t, 'MV_PROT', at(r, 22))?.scope).toBe('class:LCL_BASE');
    expect(lookup(t, 'MV_PRIV', at(r, 23))).toBeNull();
    expect(lookup(t, 'MV_PRIV', at(r, 18))?.scope).toBe('class:LCL_BASE');
  });

  test('a redefinition has the parameters of the method it redefines; the escape ! is no part of the name', () => {
    expect(lookup(t, 'IV_X', at(r, 22))).toMatchObject({ kind: 'methodParameter', section: 'IMPORTING', type: { name: 'I' } });
  });

  test('FORM parameters by section and position, with their types', () => {
    const f = [...t.byScope.entries()].find(([k]) => k.startsWith('routine:form F#'))![1];
    expect([...f.values()].filter((e) => e.kind === 'formParameter').map((e) => `${e.section}:${e.position}:${e.name}:${e.type.kind}:${e.type.name}`)).toEqual([
      'TABLES:0:PT:generic:null', 'USING:0:PU:ref:LCL_A', 'CHANGING:0:PC:generic:null',
    ]);
  });

  test('an inline declaration takes the class of NEW as its type, and it hides the global', () => {
    expect(lookup(t, 'LO', at(r, 25))).toMatchObject({ kind: 'inline', inferred: 'new', type: { kind: 'ref', name: 'LCL_BASE' } });
    expect(lookup(t, 'LO', at(r, 2))?.type.name).toBe('LCL_A');
  });

  test('the call graph types the receiver by scope', () => {
    const g = callGraph(r.statements, r.tree);
    const e = g.edges.filter((x) => x.row === 25);
    // `lo` is the inline LCL_BASE here, not the global LCL_A: dispatch reaches both implementations.
    expect(e.map((x) => `${x.how} ${x.to}`).sort()).toEqual(['dispatch METHOD LCL_A=>RUN', 'dispatch METHOD LCL_BASE=>RUN']);
  });
});

const PARAMS = (extra = '') => `REPORT z.
CLASS lcl DEFINITION.
  PUBLIC SECTION.
    METHODS go IMPORTING iv_fm TYPE string iv_mode TYPE c DEFAULT 'A' iv_opt TYPE c OPTIONAL.
    METHODS one IMPORTING iv_only TYPE string.
ENDCLASS.
CLASS lcl IMPLEMENTATION.
  METHOD go.
    CALL FUNCTION iv_fm.
    CALL FUNCTION iv_mode.
    CALL FUNCTION iv_opt.
  ENDMETHOD.
  METHOD one.
    CALL FUNCTION iv_only.
  ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  DATA lo TYPE REF TO lcl.
  CREATE OBJECT lo.
  lo->go( iv_fm = 'Z_ONE' ).
  CALL METHOD lo->go EXPORTING iv_fm = 'Z_ONE'.
  lo->one( 'Z_POS' ).
${extra}`;

test.describe('engine4 values: method parameters over their call sites', () => {
  const answer = (src: string, row: number, name: string) => {
    const r = read(src);
    return valueAt(valueContext(r.statements, r.tree, new Set([at(r, row)])), name, at(r, row));
  };

  test('one value at every site is a parameter; DEFAULT for an omitted one; positional to the only importing parameter', () => {
    expect(answer(PARAMS(), 9, 'IV_FM')).toMatchObject({ name: 'Z_ONE', resolution: 'parameter' });
    expect(answer(PARAMS(), 10, 'IV_MODE')).toMatchObject({ name: 'A', resolution: 'parameter' });
    expect(answer(PARAMS(), 11, 'IV_OPT')).toMatchObject({ name: null, resolution: 'dynamic' });
    expect(answer(PARAMS(), 14, 'IV_ONLY')).toMatchObject({ name: 'Z_POS', resolution: 'parameter' });
  });

  test('a second value at another site opens the answer, with both candidates', () => {
    const a = answer(PARAMS(`  lo->go( iv_fm = 'Z_TWO' ).`), 9, 'IV_FM');
    expect(a).toMatchObject({ name: null, resolution: 'dynamic' });
    expect(a.candidates).toEqual(['Z_ONE', 'Z_TWO']);
  });

  test('a call the dispatch cannot type, with the same method name, opens it', () => {
    expect(answer(PARAMS(`  DATA lx TYPE REF TO object.\n  lx->go( iv_fm = 'Z_ONE' ).`), 9, 'IV_FM').resolution).toBe('dynamic');
    expect(answer(PARAMS(`  CALL METHOD lo->('GO').`), 9, 'IV_FM').resolution).toBe('dynamic');
  });

  test('an actual that is a variable is resolved at its call site', () => {
    expect(answer(PARAMS(`  DATA lv TYPE string VALUE 'Z_ONE'.\n  lo->go( iv_fm = lv ).`), 9, 'IV_FM')).toMatchObject({ name: 'Z_ONE', resolution: 'parameter' });
  });

  test('a public method of a global class can be called from outside the upload: open', () => {
    const src = PARAMS().replace('CLASS lcl DEFINITION.', 'CLASS lcl DEFINITION PUBLIC.');
    expect(answer(src, 9, 'IV_FM').resolution).toBe('dynamic');
  });
});

test('engine4 symbols: shadow floors on the learn corpus', () => {
  const r = runSymbolShadow(shadowCorpus());
  expect(r.files).toBe(394);
  // 255 -> 261 (13.12.2026): `NEW cls( … )->m( )` is now a method call the call graph resolves (its class is the one
  // after `NEW`); the shadow counts its receiver, which neither symbol reading types, as both-untyped (101 -> 107).
  expect(r.receivers).toBe(261);
  expect(r.categories.agree).toBe(138);
  expect(Object.keys(r.categories).filter((k) => k.includes('unexplained'))).toEqual([]);
});
