/**
 * The process-quality readings of engine 3.1.0 (`ENGINE_READS_310_FROM`), each behind the version gate: a run
 * of an older engine (3.0.21, and every 3.0.x hotfix after it) draws exactly the map it drew before. Every source
 * here is written for this spec; none is a benchmark case.
 *
 * Serverless: a pure function over text.
 */
import { test, expect } from '@playwright/test';
import { buildProcessSkeleton, skeletonReadFor } from '../lib/abap/process-skeleton';
import { buildProcessFacts } from '../lib/abap/process-facts';
import { ENGINE_READS_310_FROM } from '../lib/abap/engine-reads-310-gate';
import { buildReadingExports } from '../lib/bpmn/export';

const NEW = { engineVersion: ENGINE_READS_310_FROM };
/** A hotfix on dev/main after 3.0.21 (owner decision 06.11.2026): no new reading. */
const OLD = { engineVersion: '3.0.22' };

const APPROVAL = [
  'REPORT zflag_outcome.', //                                                    1
  'DATA: gv_approved TYPE abap_bool,', //                                         2
  '      gv_text     TYPE string.', //                                            3
  'START-OF-SELECTION.', //                                                       4
  '  IF p_amount > 1000.', //                                                     5
  '    PERFORM ask_manager.', //                                                  6
  '  ELSE.', //                                                                   7
  '    gv_approved = abap_true.', //                                              8
  "    gv_text = 'Approved below the limit'.", //                                 9
  '  ENDIF.', //                                                                  10
  '  IF gv_approved = abap_true.', //                                             11
  '    PERFORM create_order.', //                                                 12
  '  ENDIF.', //                                                                  13
  'FORM ask_manager.', //                                                         14
  "  CALL FUNCTION 'Z_ASK_MANAGER'.", //                                          15
  'ENDFORM.', //                                                                  16
  'FORM create_order.', //                                                        17
  "  CALL FUNCTION 'BAPI_PO_CREATE1'.", //                                        18
  'ENDFORM.', //                                                                  19
].join('\n');

test('an arm that only sets a flag a later decision reads is a step of that decision', () => {
  const skeleton = buildProcessSkeleton(APPROVAL, NEW);
  const step = skeleton.nodes.find((n) => n.anchor?.lineStart === 8)!;
  expect(step.kind).toBe('task');
  expect(step.label).toBe('gv_approved = abap_true');
  expect(step.detail).toMatchObject({ flagStep: true, flag: 'GV_APPROVED', value: 'abap_true', readAtLines: ['11'] });
  // The program's own words of the same arm travel with it, for a view to say the outcome in.
  expect(step.detail?.programTexts).toEqual(['Approved below the limit']);
  // The ELSE leads into the step, and the step on to the decision that reads the flag.
  const gateway = skeleton.nodes.find((n) => n.kind === 'gateway' && n.anchor?.lineStart === 5)!;
  const later = skeleton.nodes.find((n) => n.kind === 'gateway' && n.anchor?.lineStart === 11)!;
  expect(skeleton.edges.some((e) => e.from === gateway.id && e.to === step.id && e.kind === 'default')).toBe(true);
  expect(skeleton.edges.some((e) => e.from === step.id && e.to === later.id)).toBe(true);
});

test('an older engine keeps the empty way past the decision', () => {
  const skeleton = buildProcessSkeleton(APPROVAL, OLD);
  expect(skeleton.nodes.some((n) => n.anchor?.lineStart === 8)).toBe(false);
  const gateway = skeleton.nodes.find((n) => n.kind === 'gateway' && n.anchor?.lineStart === 5)!;
  const later = skeleton.nodes.find((n) => n.kind === 'gateway' && n.anchor?.lineStart === 11)!;
  expect(skeleton.edges.some((e) => e.from === gateway.id && e.to === later.id && e.kind === 'default')).toBe(true);
});

test('no flag step where nothing reads the field, where the value is computed or copied, or where the arm draws a step', () => {
  const source = [
    'REPORT zflag_not.', //                                                       1
    'START-OF-SELECTION.', //                                                     2
    '  IF p_a > 1.', //                                                           3
    "    gv_note = 'nobody reads this'.", //                                      4
    '  ENDIF.', //                                                                5
    '  IF p_b > 1.', //                                                           6
    '    gv_sum = gv_sum + 1.', //                                                7
    '  ENDIF.', //                                                                8
    '  IF p_c > 1.', //                                                           9
    '    gv_copy = p_amount.', //                                                 10
    '  ENDIF.', //                                                                11
    '  IF p_d > 1.', //                                                           12
    '    gv_flag = abap_true.', //                                                13
    "    CALL FUNCTION 'Z_STEP'.", //                                             14
    '  ENDIF.', //                                                                15
    '  IF gv_sum > 2 AND gv_copy > 0 AND gv_flag = abap_true.', //              16
    "    CALL FUNCTION 'Z_DONE'.", //                                             17
    '  ENDIF.', //                                                                18
  ].join('\n');
  const skeleton = buildProcessSkeleton(source, NEW);
  for (const line of [4, 7, 10, 13]) expect(skeleton.nodes.some((n) => n.anchor?.lineStart === line), `line ${line}`).toBe(false);
  expect(skeleton.nodes.filter((n) => n.detail?.flagStep === true)).toHaveLength(0);
});

test('a local of one routine is not the field a decision of another routine reads', () => {
  const source = [
    'REPORT zflag_scope.', //                                                     1
    'START-OF-SELECTION.', //                                                     2
    '  PERFORM check_a.', //                                                      3
    '  PERFORM check_b.', //                                                      4
    'FORM check_a.', //                                                           5
    '  DATA lv_approved TYPE abap_bool.', //                                      6
    '  IF p_a > 1.', //                                                           7
    "    CALL FUNCTION 'Z_ASK'.", //                                              8
    '  ELSE.', //                                                                 9
    '    lv_approved = abap_true.', //                                            10
    '  ENDIF.', //                                                                11
    "  CALL FUNCTION 'Z_NEXT_A'.", //                                             12
    'ENDFORM.', //                                                                13
    'FORM check_b.', //                                                           14
    '  DATA lv_approved TYPE abap_bool.', //                                      15
    "  CALL FUNCTION 'Z_READ' IMPORTING ev_ok = lv_approved.", //                16
    '  IF lv_approved = abap_true.', //                                           17
    "    CALL FUNCTION 'Z_DONE'.", //                                             18
    '  ENDIF.', //                                                                19
    'ENDFORM.', //                                                                20
  ].join('\n');
  const skeleton = buildProcessSkeleton(source, NEW);
  expect(skeleton.nodes.filter((n) => n.detail?.flagStep === true)).toHaveLength(0);
  // The same field read in its own routine is still the outcome of the earlier decision.
  const same = source.replace("  CALL FUNCTION 'Z_NEXT_A'.", "  IF lv_approved = abap_true. CALL FUNCTION 'Z_NEXT_A'. ENDIF.");
  const step = buildProcessSkeleton(same, NEW).nodes.find((n) => n.detail?.flagStep === true);
  expect(step?.anchor?.lineStart).toBe(10);
  expect(step?.detail?.readAtLines).toEqual(['12']);
});

test('a field symbol of one routine is not the same-named field symbol a decision of another routine reads', () => {
  const source = [
    'REPORT zflag_fs_scope.',
    'START-OF-SELECTION.',
    '  PERFORM check_a.',
    '  PERFORM check_b.',
    'FORM check_a.',
    '  FIELD-SYMBOLS <lv_ok> TYPE abap_bool.',
    '  ASSIGN gv_a TO <lv_ok>.',
    '  IF p_a > 1.',
    "    CALL FUNCTION 'Z_ASK'.",
    '  ELSE.',
    '    <lv_ok> = abap_true.',
    '  ENDIF.',
    "  CALL FUNCTION 'Z_NEXT_A'.",
    'ENDFORM.',
    'FORM check_b.',
    '  ASSIGN gv_b TO FIELD-SYMBOL(<lv_ok>).',
    '  IF <lv_ok> = abap_true.',
    "    CALL FUNCTION 'Z_DONE'.",
    '  ENDIF.',
    'ENDFORM.',
  ].join('\n');
  expect(buildProcessSkeleton(source, NEW).nodes.filter((n) => n.detail?.flagStep === true)).toHaveLength(0);
  // Declared in the first routine only, by FIELD-SYMBOLS: still two variables.
  const declaredOnce = source.replace('  ASSIGN gv_b TO FIELD-SYMBOL(<lv_ok>).', '  ASSIGN gv_b TO <lv_ok>.');
  expect(buildProcessSkeleton(declaredOnce, NEW).nodes.filter((n) => n.detail?.flagStep === true)).toHaveLength(0);
});

test('a parameter of one routine is not the field a decision of another routine reads', () => {
  const forms = [
    'REPORT zflag_params.', //                                                    1
    'START-OF-SELECTION.', //                                                     2
    '  PERFORM check_a CHANGING gv_x.', //                                        3
    '  PERFORM check_b USING gv_y.', //                                           4
    'FORM check_a CHANGING lv_approved TYPE abap_bool.', //                       5
    '  IF p_a > 1.', //                                                           6
    "    CALL FUNCTION 'Z_ASK'.", //                                              7
    '  ELSE.', //                                                                 8
    '    lv_approved = abap_true.', //                                            9
    '  ENDIF.', //                                                                10
    "  CALL FUNCTION 'Z_NEXT_A'.", //                                             11
    'ENDFORM.', //                                                                12
    'FORM check_b USING lv_approved TYPE abap_bool.', //                          13
    '  IF lv_approved = abap_true.', //                                           14
    "    CALL FUNCTION 'Z_DONE'.", //                                             15
    '  ENDIF.', //                                                                16
    'ENDFORM.', //                                                                17
  ].join('\n');
  expect(buildProcessSkeleton(forms, NEW).nodes.filter((n) => n.detail?.flagStep === true)).toHaveLength(0);
  const methods = [
    'REPORT zflag_method_params.',
    'CLASS lcl_a DEFINITION.',
    '  PUBLIC SECTION.',
    '    METHODS decide CHANGING cv_ok TYPE abap_bool.',
    '    METHODS act IMPORTING cv_ok TYPE abap_bool.',
    'ENDCLASS.',
    'CLASS lcl_a IMPLEMENTATION.',
    '  METHOD decide.',
    '    IF p_a > 1.',
    "      CALL FUNCTION 'Z_ASK'.",
    '    ELSE.',
    '      cv_ok = abap_true.',
    '    ENDIF.',
    "    CALL FUNCTION 'Z_NEXT_A'.",
    '  ENDMETHOD.',
    '  METHOD act.',
    '    IF cv_ok = abap_true.',
    "      CALL FUNCTION 'Z_DONE'.",
    '    ENDIF.',
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
  expect(buildProcessSkeleton(methods, NEW).nodes.filter((n) => n.detail?.flagStep === true)).toHaveLength(0);
  // A global the two routines share is still one variable: the flag step stays.
  const global = forms
    .replace('FORM check_a CHANGING lv_approved TYPE abap_bool.', 'FORM check_a.')
    .replace('FORM check_b USING lv_approved TYPE abap_bool.', 'FORM check_b.');
  expect(buildProcessSkeleton(global, NEW).nodes.filter((n) => n.detail?.flagStep === true)).toHaveLength(1);
});

test('a constant of the source is a flag value; a decision table stays one classification', () => {
  const source = [
    'REPORT zflag_const.', //                                                     1
    "CONSTANTS gc_rush TYPE c VALUE 'R'.", //                                     2
    'START-OF-SELECTION.', //                                                     3
    '  IF p_days < 2.', //                                                        4
    '    gv_mode = gc_rush.', //                                                  5
    '  ELSE.', //                                                                 6
    "    CALL FUNCTION 'Z_PLAN'.", //                                             7
    '  ENDIF.', //                                                                8
    '  CHECK gv_mode = gc_rush.', //                                              9
    "  CALL FUNCTION 'Z_EXPRESS'.", //                                            10
    '  CASE p_kind.', //                                                          11
    "    WHEN 'A'. gv_class = '1'.", //                                           12
    "    WHEN 'B'. gv_class = '2'.", //                                           13
    "    WHEN OTHERS. gv_class = '3'.", //                                        14
    '  ENDCASE.', //                                                              15
    "  IF gv_class = '1'.", //                                                    16
    "    CALL FUNCTION 'Z_FIRST'.", //                                            17
    '  ENDIF.', //                                                                18
  ].join('\n');
  const skeleton = buildProcessSkeleton(source, NEW);
  expect(skeleton.nodes.find((n) => n.anchor?.lineStart === 5)?.detail).toMatchObject({ flagStep: true, flag: 'GV_MODE', value: 'gc_rush' });
  for (const line of [12, 13, 14]) expect(skeleton.nodes.some((n) => n.kind === 'task' && n.anchor?.lineStart === line)).toBe(false);
  expect(skeleton.nodes.find((n) => n.kind === 'gateway' && n.anchor?.lineStart === 11)?.detail?.decisionTable).toBe('gv_class');
});

test('a skeleton read for this release is rebuilt for the engine of an older run, and reused for its own', () => {
  const facts = buildProcessFacts(APPROVAL);
  const current = buildProcessSkeleton(APPROVAL, NEW);
  expect(skeletonReadFor(current, facts, ENGINE_READS_310_FROM)).toBe(current);
  const older = skeletonReadFor(current, facts, '3.0.22');
  expect(older).not.toBe(current);
  expect(JSON.stringify(older)).toBe(JSON.stringify(buildProcessSkeleton(APPROVAL, OLD)));
});

const RENTS = [
  'REPORT zbuild_table.', //                                                     1
  'START-OF-SELECTION.', //                                                      2
  "  SELECT * FROM zcontract INTO TABLE gt_contracts WHERE active = 'X'.", //    3
  '  PERFORM compute_rents.', //                                                 4
  "  PERFORM add_note USING 'I'.", //                                            5
  "  CALL FUNCTION 'Z_POST_RENTS' TABLES it_rents = gt_rents.", //               6
  'FORM compute_rents.', //                                                      7
  '  LOOP AT gt_contracts INTO gs_contract.', //                                 8
  '    IF gs_contract-index_rent = abap_false.', //                              9
  '      CONTINUE.', //                                                          10
  '    ENDIF.', //                                                               11
  '    gs_rent-new = gs_contract-rent * gv_factor.', //                          12
  '    APPEND gs_rent TO gt_rents.', //                                          13
  '  ENDLOOP.', //                                                               14
  'ENDFORM.', //                                                                 15
  'FORM add_note USING pv_level TYPE c.', //                                     16
  "  gs_note-text = 'run finished'.", //                                         17
  '  APPEND gs_note TO gt_notes.', //                                            18
  "  IF pv_level = 'W'.", //                                                    19
  '    ADD 1 TO gv_warnings.', //                                                20
  '  ENDIF.', //                                                                 21
  'ENDFORM.', //                                                                 22
].join('\n');

test('a routine that builds a table while it decides or iterates is a step, not a technical helper', () => {
  const skeleton = buildProcessSkeleton(RENTS, NEW);
  const call = skeleton.nodes.find((n) => n.anchor?.lineStart === 4)!;
  expect(call.kind).toBe('sub-process');
  expect(call.detail?.effects).toEqual(['compute']);
  // Its decisions are drawn on its own level.
  expect(skeleton.nodes.some((n) => n.kind === 'gateway' && n.anchor?.lineStart === 9)).toBe(true);
  expect(skeleton.notDrawn.technicalHelpers.map((h) => h.name)).not.toContain('COMPUTE_RENTS');
  // A routine that appends its one row beside a branch (a log helper counting warnings) builds nothing by
  // deciding: still folded into its caller.
  expect(skeleton.nodes.some((n) => n.anchor?.lineStart === 5)).toBe(false);
  expect(skeleton.notDrawn.technicalHelpers.map((h) => h.name)).toContain('ADD_NOTE');
});

test('an older engine keeps such a routine folded into its caller', () => {
  const skeleton = buildProcessSkeleton(RENTS, OLD);
  expect(skeleton.nodes.some((n) => n.anchor?.lineStart === 4)).toBe(false);
  expect(skeleton.nodes.some((n) => n.anchor?.lineStart === 9)).toBe(false);
  expect(skeleton.notDrawn.technicalHelpers.map((h) => h.name)).toContain('COMPUTE_RENTS');
});

const ORDERS = [
  'REPORT zloop_level.', //                                                      1
  'START-OF-SELECTION.', //                                                      2
  '  SELECT * FROM vbak INTO TABLE gt_orders UP TO 50 ROWS.', //                 3
  '  LOOP AT gt_orders INTO gs_order.', //                                       4
  "    IF gs_order-lifsk = 'Z1'.", //                                            5
  "      CALL FUNCTION 'Z_RELEASE_BLOCK' EXPORTING iv_vbeln = gs_order-vbeln.", // 6
  '    ENDIF.', //                                                               7
  '  ENDLOOP.', //                                                               8
  '  LOOP AT gt_orders INTO gs_order.', //                                       9
  '    gv_sum = gv_sum + gs_order-netwr.', //                                    10
  '  ENDLOOP.', //                                                               11
].join('\n');

test('a loop level begins at a start event of its own on the LOOP line', () => {
  const skeleton = buildProcessSkeleton(ORDERS, NEW);
  const loop = skeleton.nodes.find((n) => n.kind === 'loop' && n.anchor?.lineStart === 4)!;
  const region = skeleton.regions.find((r) => r.key === loop.expandsTo)!;
  const start = skeleton.nodes.find((n) => n.kind === 'start' && n.region === region.key)!;
  expect(start.anchor?.lineStart).toBe(4);
  expect(start.detail).toMatchObject({ subProcess: true, loopLevel: true });
  expect(region.entryNodeId).toBe(start.id);
  const first = skeleton.nodes.find((n) => n.kind === 'gateway' && n.anchor?.lineStart === 5)!;
  expect(skeleton.edges.some((e) => e.from === start.id && e.to === first.id)).toBe(true);
  // A body that draws nothing has no plane, so no start either; and no loop start counts as a process start.
  expect(skeleton.nodes.filter((n) => n.kind === 'start' && n.anchor?.lineStart === 9)).toHaveLength(0);
  expect(skeleton.nodes.filter((n) => n.kind === 'start' && n.detail?.subProcess !== true)).toHaveLength(1);
});

test('an older engine draws the loop level without a start', () => {
  const skeleton = buildProcessSkeleton(ORDERS, OLD);
  const loop = skeleton.nodes.find((n) => n.kind === 'loop' && n.anchor?.lineStart === 4)!;
  expect(skeleton.nodes.some((n) => n.kind === 'start' && n.region === loop.expandsTo)).toBe(false);
});

const CHECKS = [
  'REPORT zarm_helper.', //                                                      1
  'START-OF-SELECTION.', //                                                      2
  '  PERFORM check_customer.', //                                                3
  "  CALL FUNCTION 'Z_SHOW_ISSUES' TABLES it_issues = gt_issues.", //           4
  'FORM check_customer.', //                                                     5
  "  SELECT SINGLE * FROM t005 INTO gs_t005 WHERE land1 = p_land1.", //          6
  '  IF gs_t005-xegld = abap_true AND p_stceg IS INITIAL.', //                   7
  "    PERFORM add_issue USING 'E' 'VAT number missing in the EU'.", //         8
  '  ENDIF.', //                                                                 9
  '  IF strlen( p_pstlz ) <> gs_t005-lnplz.', //                                 10
  "    PERFORM add_issue USING 'E' 'Postal code has the wrong length'.", //     11
  '    RETURN.', //                                                              12
  '  ENDIF.', //                                                                 13
  '  IF p_kunnr IS INITIAL.', //                                                 14
  "    PERFORM add_issue USING 'W' 'No customer number yet'.", //               15
  "    CALL FUNCTION 'Z_NEXT_NUMBER' IMPORTING ev_kunnr = p_kunnr.", //          16
  '  ENDIF.', //                                                                 17
  "  CALL FUNCTION 'Z_SAVE_CUSTOMER' EXPORTING iv_kunnr = p_kunnr.", //          18
  'ENDFORM.', //                                                                 19
  'FORM add_issue USING pv_type TYPE c pv_text TYPE c.', //                      20
  '  gs_issue-type = pv_type.', //                                               21
  '  gs_issue-text = pv_text.', //                                               22
  '  APPEND gs_issue TO gt_issues.', //                                          23
  'ENDFORM.', //                                                                 24
].join('\n');

test('a call of a technical helper is the outcome of an arm that draws no step of its own', () => {
  const skeleton = buildProcessSkeleton(CHECKS, NEW);
  const step = skeleton.nodes.find((n) => n.anchor?.lineStart === 8)!;
  expect(step.kind).toBe('task');
  expect(step.label).toBe('ADD_ISSUE');
  expect(step.detail).toMatchObject({ helperCall: true, routine: 'ADD_ISSUE', programTexts: ['VAT number missing in the EU'] });
  expect(step.anchor?.secondary).toMatchObject({ lineStart: 20, lineEnd: 24, reason: 'routine-definition' });
  const gateway = skeleton.nodes.find((n) => n.kind === 'gateway' && n.anchor?.lineStart === 7)!;
  expect(skeleton.edges.some((e) => e.from === gateway.id && e.to === step.id && e.kind === 'conditional')).toBe(true);
  // Before an early end: the decision leads to the helper's step, and the step to the end.
  const before = skeleton.nodes.find((n) => n.anchor?.lineStart === 11)!;
  const end = skeleton.nodes.find((n) => n.kind === 'end' && n.anchor?.lineStart === 12)!;
  expect(before.detail?.helperCall).toBe(true);
  expect(skeleton.edges.some((e) => e.from === before.id && e.to === end.id)).toBe(true);
  // An arm with a step of its own says what it does through that step: no helper step beside it.
  expect(skeleton.nodes.some((n) => n.anchor?.lineStart === 15)).toBe(false);
  expect(skeleton.notDrawn.technicalHelpers.map((h) => h.name)).toContain('ADD_ISSUE');
});

test('an older engine leaves the helper folded, and both ways out of the decision run to the same step', () => {
  const skeleton = buildProcessSkeleton(CHECKS, OLD);
  for (const line of [8, 11]) expect(skeleton.nodes.some((n) => n.anchor?.lineStart === line)).toBe(false);
});

test('the gate: 3.0.21 and every 3.0.x hotfix read as before, 3.1.0 and later read the new way', () => {
  const steps = (engineVersion: string) => {
    const skeleton = buildProcessSkeleton(APPROVAL, { engineVersion });
    return skeleton.nodes.filter((n) => n.detail?.flagStep === true).length;
  };
  for (const version of ['3.0.21', '3.0.22', '3.0.23', '3.0.99']) expect(steps(version), version).toBe(0);
  // 3.1.0 to 3.5.x carry the flag step with today's reader; from 3.6.0 (`ENGINE_READS_360_FROM`) engine 4 draws the map
  // and carries it too (owner 25.11.2026, `lib/engine4/process.ts`).
  for (const version of ['3.1.0', '3.2.0', '3.5.0', '3.5.1', '3.5.2', '3.6.0']) expect(steps(version), version).toBe(1);
  expect(steps('')).toBe(0);
});

const REPORT_LINES = [
  'REPORT zarm_collect.', //                                                      1
  'START-OF-SELECTION.', //                                                       2
  '  SELECT * FROM zacct INTO TABLE gt_accounts.', //                              3
  '  PERFORM compare.', //                                                        4
  "  CALL FUNCTION 'Z_PRINT_REPORT' TABLES it_lines = gt_report.", //             5
  'FORM compare.', //                                                             6
  '  DATA lt_seen TYPE STANDARD TABLE OF zacct.', //                              7
  '  LOOP AT gt_accounts INTO gs_account.', //                                    8
  '    IF gs_account-diff > p_tolerance.', //                                     9
  '      gs_line-account = gs_account-account.', //                               10
  '      APPEND gs_line TO gt_report.', //                                        11
  '    ENDIF.', //                                                                12
  '    IF gs_account-blocked = abap_true.', //                                    13
  '      APPEND gs_account TO lt_seen.', //                                       14
  '    ENDIF.', //                                                                15
  '    IF gs_account-diff < 0.', //                                               16
  "      APPEND VALUE #( msgty = 'W' msgno = '010' ) TO gt_msg.", //               17
  '    ENDIF.', //                                                                18
  '  ENDLOOP.', //                                                                19
  "  CALL FUNCTION 'Z_SAVE_SEEN' TABLES it_seen = lt_seen.", //                   20
  'ENDFORM.', //                                                                  21
].join('\n');

test('a row put into a result table is the yes of an arm that draws nothing else', () => {
  const skeleton = buildProcessSkeleton(REPORT_LINES, NEW);
  const step = skeleton.nodes.find((n) => n.anchor?.lineStart === 11)!;
  expect(step.kind).toBe('task');
  expect(step.label).toBe('GT_REPORT');
  expect(step.detail).toMatchObject({ operation: 'APPEND', internalTable: true, collects: true });
  const gateway = skeleton.nodes.find((n) => n.kind === 'gateway' && n.anchor?.lineStart === 9)!;
  expect(skeleton.edges.some((e) => e.from === gateway.id && e.to === step.id && e.kind === 'conditional')).toBe(true);
  // Not a table the routine declares for itself, and not a message row for a log.
  for (const line of [14, 17]) expect(skeleton.nodes.some((n) => n.anchor?.lineStart === line), `line ${line}`).toBe(false);
});

test('a collected row does not change whether its routine is folded to one step', () => {
  const routine = (engineVersion: string) => {
    const skeleton = buildProcessSkeleton(REPORT_LINES, { engineVersion });
    const call = skeleton.nodes.find((n) => n.anchor?.lineStart === 4);
    return call ? `${call.kind}${call.collapsed ? ' (folded)' : ''}` : 'none';
  };
  const withoutRow = buildProcessSkeleton(REPORT_LINES.replace('      APPEND gs_line TO gt_report.', '      CLEAR gs_line.'), NEW)
    .nodes.find((n) => n.anchor?.lineStart === 4);
  expect(routine(ENGINE_READS_310_FROM)).toBe(`${withoutRow?.kind}${withoutRow?.collapsed ? ' (folded)' : ''}`);
  expect(buildProcessSkeleton(REPORT_LINES, OLD).nodes.some((n) => n.anchor?.lineStart === 11)).toBe(false);
});

const BADI = [
  'CLASS zcl_im_check DEFINITION PUBLIC.', //                                     1
  '  PUBLIC SECTION.', //                                                         2
  '    INTERFACES zif_ex_check.', //                                              3
  'ENDCLASS.', //                                                                 4
  'CLASS zcl_im_check IMPLEMENTATION.', //                                        5
  '  METHOD zif_ex_check~open.', //                                               6
  '  ENDMETHOD.', //                                                              7
  '  METHOD zif_ex_check~check.', //                                              8
  '    IF is_item-menge > 100.', //                                               9
  "      CALL FUNCTION 'Z_ASK_BUYER'.", //                                        10
  '    ENDIF.', //                                                                11
  '  ENDMETHOD.', //                                                              12
  '  METHOD zif_ex_check~close.', //                                              13
  '  ENDMETHOD.', //                                                              14
  'ENDCLASS.', //                                                                 15
].join('\n');

test('an entry that draws nothing between start and end is left out of the business reading, not out of the technical one', () => {
  const skeleton = buildProcessSkeleton(BADI, NEW);
  const empty = skeleton.regions.filter((r) => r.drawsNothing).map((r) => r.anchor?.lineStart);
  expect(empty).toEqual([6, 13]);
  // The skeleton keeps them and their anchors.
  expect(skeleton.nodes.filter((n) => n.kind === 'start' && [6, 13].includes(n.anchor?.lineStart ?? 0))).toHaveLength(2);
  const { bpmn, technical } = buildReadingExports(BADI, { processName: 'BAdI', sourceFileName: 'x.abap', exporterVersion: ENGINE_READS_310_FROM });
  const starts = (xml: string) => (xml.match(/<bpmn:startEvent /g) ?? []).length;
  expect(starts(technical.xml)).toBe(3);
  expect(starts(bpmn.xml)).toBe(1);
  // An older run's business reading keeps all three.
  const old = buildReadingExports(BADI, { processName: 'BAdI', sourceFileName: 'x.abap', exporterVersion: OLD.engineVersion });
  expect(starts(old.bpmn.xml)).toBe(3);
  expect(buildProcessSkeleton(BADI, OLD).regions.some((r) => r.drawsNothing)).toBe(false);
});

test('a source whose every entry is empty still shows them, and a reporting event block is never left out', () => {
  const allEmpty = BADI.replace("    IF is_item-menge > 100.\n      CALL FUNCTION 'Z_ASK_BUYER'.\n    ENDIF.\n", '');
  const { bpmn } = buildReadingExports(allEmpty, { processName: 'BAdI', sourceFileName: 'x.abap', exporterVersion: ENGINE_READS_310_FROM });
  expect((bpmn.xml.match(/<bpmn:startEvent /g) ?? []).length).toBe(3);
  const report = ['REPORT zempty_event.', 'INITIALIZATION.', 'START-OF-SELECTION.', "  CALL FUNCTION 'Z_RUN'."].join('\n');
  expect(buildProcessSkeleton(report, NEW).regions.some((r) => r.drawsNothing)).toBe(false);
});

/**
 * A chained declaration is read like separate ones: the statement reader expands `DATA: a …, b ….` and `CONSTANTS: a …, b ….` into one statement per name, so the second
 * name is read exactly as a declaration of its own.
 */
test('the second name of a chained DATA is local, the second of a chained CONSTANTS a constant', () => {
  const collect = (decl: string) => [
    'REPORT z.', 'DATA gv_x TYPE i.', 'START-OF-SELECTION.', '  PERFORM run.', 'FORM run.', decl,
    '  SELECT * FROM mara INTO TABLE @DATA(lt_mara).', '  LOOP AT lt_mara INTO DATA(ls).', '    IF ls-brgew > 10.',
    '      APPEND ls-matnr TO lt_result.', '    ENDIF.', '  ENDLOOP.', '  PERFORM save TABLES lt_result.', 'ENDFORM.',
    'FORM save TABLES it.', '  MODIFY zt FROM TABLE it.', 'ENDFORM.',
  ].join('\n');
  const collected = (decl: string) =>
    buildProcessSkeleton(collect(decl), NEW).nodes.filter((n) => n.detail?.collects).map((n) => n.label);
  expect(collected('  DATA: lt_keys TYPE string_table,\n        lt_result TYPE string_table.')).toEqual([]);
  // The control: declared elsewhere, the same append is drawn — the check above can fail.
  expect(collected('  DATA lt_keys TYPE string_table.')).toEqual(['LT_RESULT']);

  const flag = (decl: string) => [
    'REPORT z.', decl, 'DATA gv_ok TYPE c.', 'START-OF-SELECTION.', "  IF sy-uname = 'X'.", '    PERFORM a.', '  ELSE.',
    '    gv_ok = gc_b.', '  ENDIF.', '  IF gv_ok = gc_b.', '    PERFORM b.', '  ENDIF.',
    'FORM a.', '  MODIFY zt FROM TABLE gt.', 'ENDFORM.', 'FORM b.', '  DELETE FROM zt WHERE a = 1.', 'ENDFORM.',
  ].join('\n');
  const flagged = (decl: string) =>
    buildProcessSkeleton(flag(decl), NEW).nodes.filter((n) => n.detail?.flagStep).map((n) => n.label);
  expect(flagged("CONSTANTS: gc_a TYPE c VALUE 'A',\n           gc_b TYPE c VALUE 'B'.")).toEqual(['gv_ok = gc_b']);
  // The control: a variable of that name is a copy, not a flag value.
  expect(flagged('DATA gc_b TYPE c.')).toEqual([]);
});
