import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { parseSource } from '../lib/engine4/parsed-source';
import { buildProcessSkeleton } from '../lib/abap/process-skeleton';
import { buildBpmnExportFromSource } from '../lib/bpmn/export';
import { readObjects } from '../lib/engine4/objects';
import { processSkeleton } from '../lib/engine4/process';

/**
 * The owner decisions of 25.11.2026 on engine 4, made after the wave-3 holdout and before the wave-4 holdout
 * (`docs/design/engine4-go-live.md`, `docs/prozess-benchmark/holdout-log.md`). Probes written here, none taken from
 * the benchmark. Engine 4 reaches a run only from the switch's engine version on, so older runs are unaffected; the
 * shipping parse-once reader keeps its statements (checked below).
 */

const ctx = (list: ReadonlyArray<{ start: { row: number }; kind: string; context: string }>) =>
  list.map((s) => `${s.start.row}:${s.kind}:${s.context}`);

test.describe('F29: a macro body with its END-OF-DEFINITION ends there', () => {
  const PRESENT = [
    'REPORT zmac.',
    'DEFINE add_line.',
    '  APPEND &1 TO gt_lines.',
    'WRITE &1.',
    'END-OF-DEFINITION.',
    'START-OF-SELECTION.',
    '  add_line lv_x.',
  ].join('\n');
  const LOST = [
    'REPORT zmac.',
    'DEFINE add_line.',
    '  APPEND &1 TO gt_lines.',
    'WRITE / sy-uline.',
    'START-OF-SELECTION.',
    '  WRITE lv_x.',
  ].join('\n');

  test('a body line at the DEFINE column stays in the macro when the terminator follows', () => {
    expect(ctx(readSource(PRESENT).statements)).toContain('4:Write:macro');
    expect(ctx(readSource(PRESENT).statements)).toContain('7:MacroCall:abap');
  });

  test('without the terminator the column rule of ADR-134 Q5 still ends the body', () => {
    expect(ctx(readSource(LOST).statements)).toContain('4:Write:abap');
  });

  test('a routine boundary still ends a body, terminator or not', () => {
    const src = ['REPORT zmac.', 'DEFINE m1.', '  WRITE &1.', 'FORM f.', 'ENDFORM.', 'END-OF-DEFINITION.'].join('\n');
    expect(ctx(readSource(src).statements)).toContain('4:Form:abap');
  });

  test('the shipping parse-once reader keeps its reading: older runs were signed with it', () => {
    expect(ctx(parseSource(PRESENT).statements)).toContain('4:Write:abap');
  });
});

test.describe('the flag step of engine 3.1.0, carried into engine 4', () => {
  const ORDER = [
    'REPORT zorder_release.',
    'DATA gv_release TYPE abap_bool.',
    'START-OF-SELECTION.',
    '  IF p_value > 5000.',
    "    CALL FUNCTION 'Z_REQUEST_SIGNATURE'.",
    '  ELSE.',
    '    gv_release = abap_true.',
    "    gv_note = 'Released without signature'.",
    '  ENDIF.',
    '  IF gv_release = abap_true.',
    "    CALL FUNCTION 'Z_RELEASE_ORDER'.",
    '  ENDIF.',
  ].join('\n');

  test('an arm that only sets a flag a later decision reads is a task of that decision, as today', () => {
    for (const engineVersion of ['3.5.1', '3.6.0']) {
      const step = buildProcessSkeleton(ORDER, { engineVersion }).nodes.find((n) => n.detail?.flagStep === true);
      expect(step, engineVersion).toBeDefined();
      expect(step!.anchor!.lineStart).toBe(7);
      expect(step!.detail).toMatchObject({ flag: 'GV_RELEASE', value: 'abap_true', readAtLines: ['10'], programTexts: ['Released without signature'] });
    }
  });

  test('the Business view names it in the program\'s words on engine 4 too', () => {
    const names = (engineVersion: string) => [...buildBpmnExportFromSource(ORDER, { processName: 'P', sourceFileName: 'z', exporterVersion: engineVersion, names: 'plain', source: ORDER })
      .xml.matchAll(/<bpmn:task [^>]*name="([^"]*)"/g)].map((m) => m[1]);
    expect(names('3.6.0')).toContain('Released without signature');
    expect(names('3.6.0')).toEqual(names('3.5.1'));
  });

  test('a class constant is a flag value; a copied variable is not', () => {
    const src = (value: string) => [
      'REPORT zc.',
      'START-OF-SELECTION.',
      '  IF p_a > 1.',
      "    CALL FUNCTION 'Z_A'.",
      '  ELSE.',
      `    gv_mode = ${value}.`,
      '  ENDIF.',
      '  IF gv_mode = zcl_modes=>c_rush.',
      "    CALL FUNCTION 'Z_B'.",
      '  ENDIF.',
    ].join('\n');
    const flag = (value: string) => buildProcessSkeleton(src(value), { engineVersion: '3.6.0' }).nodes.find((n) => n.detail?.flagStep === true);
    expect(flag('zcl_modes=>c_rush')?.detail?.value).toBe('zcl_modes=>c_rush');
    expect(flag('lv_other')).toBeUndefined();
  });

  test('a decision whose arms only set flags no later decision reads: not in L6, on the map only where today draws it (B8)', () => {
    const src = [
      'REPORT zf.',
      'START-OF-SELECTION.',
      '  IF p_a > 1.',
      '    gv_mode = abap_true.',
      '  ELSE.',
      '    gv_mode = abap_false.',
      '  ENDIF.',
      "  CALL FUNCTION 'Z_GO'.",
    ].join('\n');
    // Owner 25.11.2026 (item 10): L6's own reading does not draw it.
    const objects = readObjects([{ name: 'SOURCE', source: src }]).objects;
    expect(processSkeleton(objects[0].statements, objects[0].tree).nodes.some((n) => n.kind === 'gateway')).toBe(false);
    // Without B8 the product map follows item 10 as well.
    expect(buildProcessSkeleton(src, { engineVersion: '3.6.0', engine4Contracts: { flagDecisions: false } }).nodes.some((n) => n.kind === 'gateway')).toBe(false);
    // With B8 (ENGINE4_CONTRACTS, for the owner's decision of 14.12.2026) the decision stays where today's map draws it
    // — today draws this one — and goes where today does not.
    const today = buildProcessSkeleton(src, { engineVersion: '3.5.8' }).nodes.filter((n) => n.kind === 'gateway').map((n) => n.anchor?.lineStart);
    expect(today).toEqual([3]);
    expect(buildProcessSkeleton(src, { engineVersion: '3.6.0' }).nodes.filter((n) => n.kind === 'gateway').map((n) => n.anchor?.lineStart)).toEqual(today);
  });
});
