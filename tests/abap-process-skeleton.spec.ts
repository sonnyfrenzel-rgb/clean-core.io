import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  buildProcessSkeleton,
  MAX_LANES,
  type ProcessSkeleton,
  type SkeletonNode,
} from '../lib/abap/process-skeleton';
import { deriveBusinessRules } from '../lib/abap/business-rule-set';
import { preAnsweredQuestion } from '../lib/ask-this-case';
import { buildBpmnExportFromSource } from '../lib/bpmn/export';
import { processStage } from '../lib/first-look';
import { buildProcessMapModel, EARLY_END_WORD } from '../lib/process-map';
import { applyNaming, namingContextOf } from '../lib/process-naming';
import { pinnedExamplePath } from './helpers/starter-example-files';

/**
 * The process skeleton — roadmap 2.3.
 *
 * Every number here is measured against a program this product actually ships,
 * not against a snippet written to suit the reader. They are pinned: a starter
 * example that changes changes them, and that is a decision somebody takes on
 * purpose rather than a number that drifts.
 *
 * The file is organised by the seven rules the skeleton has to carry. Each rule
 * has at least one assertion that fails the moment the rule is taken out of
 * `lib/abap/process-skeleton.ts` — which was measured by taking each of them out
 * in turn and watching this spec go red.
 */
const read = (name: string) => readFileSync(pinnedExamplePath(name), 'utf8');
const skeletonOf = (name: string, engineVersion?: string) =>
  buildProcessSkeleton(read(name), engineVersion === undefined ? {} : { engineVersion });

/**
 * The last engine before the 3.1.0 readings (`ENGINE_READS_310_FROM`). A run signed by it keeps exactly the map it
 * had, so the numbers measured before 3.1.0 stay pinned against it; this release's numbers are pinned beside them.
 */
const BEFORE_310 = '3.0.23';

/**
 * The last engine before engine 4 draws the map (`ENGINE_READS_360_FROM`). A rule engine 4 does not keep yet, or keeps
 * differently by decision, is pinned against it, with engine 4's behaviour beside it.
 */
const BEFORE_360 = '3.5.8';
const ENGINE4 = '3.6.0';

/** Methods on their own, without any class around them (a controller excerpt). Written for this spec. */
const BARE_METHODS = [
  'METHOD onaction_save.', //                                                1
  '  wd_comp_controller->save_order( ).', //                                 2
  'ENDMETHOD.', //                                                           3
  'METHOD save_order.', //                                                   4
  "  UPDATE zorder SET status = 'S' WHERE id = @mv_id.", //                  5
  "  MESSAGE 'Saved' TYPE 'I'.", //                                          6
  'ENDMETHOD.', //                                                           7
].join('\n');

const LEGACY = 'ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap';
const PO = 'Z_MM_PO_APPROVAL.abap';

function countKinds(skeleton: ProcessSkeleton): Record<string, number> {
  const out: Record<string, number> = {};
  for (const node of skeleton.nodes) out[node.kind] = (out[node.kind] ?? 0) + 1;
  return out;
}

function nodeAt(skeleton: ProcessSkeleton, line: number, kind: string): SkeletonNode | undefined {
  return skeleton.nodes.find((n) => n.anchor?.lineStart === line && n.kind === kind);
}

/* ================================================================== *
 * The eight programs this product ships
 * ================================================================== */

/**
 * nodes · edges · regions · entry points · unreached routines and their lines ·
 * technical helpers folded into their callers · groups of identical routines.
 */
const SHIPPED: Array<[string, number, number, number, number, number, number, number, number]> = [
  // file, nodes, edges, regions, entries, unreached, unreachedLines, helpers, cloneGroups
  //
  // Roadmap 2.15 moved four of these counts, deliberately. A technical gateway
  // that follows a call, a read or a write is no longer drawn as a decision: it
  // becomes the boundary event on that step, and where `walkFunction` had
  // already hung one, the gateway and its two flows into it go altogether. So a
  // program loses one node and two edges per double drawing (5 of them over the
  // eight examples) and keeps its count otherwise — LEGACY 106→105 / 129→127,
  // BP_SYNC 17→16 / 17→15, PO 113→110 / 122→116. Nothing was dropped from the
  // map: every arm of every folded gateway is still a flow, see the 2.15 block
  // at the end of this file.
  //
  // Roadmap 2.17 (b) moved them again, and in one direction only. A `LOOP AT`
  // whose body stays inside the block is no longer a gateway with a cycle behind
  // it but a multi-instance activity whose **body is a region**, so each such
  // loop adds one region and one end node for that region and removes its
  // loop-back edge. A loop whose body draws no element at all — a calculation —
  // gets no region and no end node: it is §5.8's other half, one activity with
  // the marker on it. Counted: LEGACY 105→114 nodes / 127→116 edges / 23→32
  // regions (11 loops, 9 of them with a body that draws something), and one node
  // and one region per loop everywhere else. Not one step was dropped and not
  // one was added: every node of every loop body is still in the skeleton, one
  // plane further in.
  //
  // ADR-054 (27.09.2026) moved them a third time, again in one direction. Every
  // routine drawn as a plane of its own gets a start event inside that plane,
  // anchored at its `FORM` line, with one flow to what it did first: one node
  // and one edge per such routine. And every early exit — `RETURN`, `EXIT`
  // outside a loop, `STOP` — with something drawn after it ends on its own end
  // event: one node each, and no edge, since the flow that led to the normal
  // end now leads there. A leaving `CHECK` is not one of them (§5.8 draws it as
  // a conditional flow) and still leads to the normal end. LEGACY 9 planes and
  // 1 early exit (`EXIT` in SELECT_ITEMS, L252): 114→124 / 116→125. PO 9 planes
  // and 5 early `RETURN`s: 110→124 / 116→125. BP_SYNC and STOCK two planes each,
  // EXPENSE, INVOICE and SALES one. ORDER_INTEGRITY has no plane and no early
  // exit and keeps its numbers.
  //
  // Roadmap 3.0.7 moved the edges once more and nothing else: a reporting
  // event block that ends normally hands over to the next one
  // (`chainReportEvents`, `reason: 'runtime-order'`). LEGACY INITIALIZATION →
  // AT SELECTION-SCREEN → START-OF-SELECTION → END-OF-SELECTION: 125→128;
  // BP_SYNC START-OF-SELECTION → END-OF-SELECTION: 17→18. No node moved.
  [LEGACY, 124, 128, 32, 4, 19, 323, 6, 1],
  // 27.09.2026 (D4): `MESSAGE '…' TYPE 'I'` in END-OF-SELECTION is a dialog
  // box the user confirms — §5.8's popup, a user task. One node more, and the
  // arm of the `IF` that used to run straight into the end now runs through
  // it: 17→18 nodes, 14→15 edges.
  ['Z_BUSINESS_PARTNER_SYNC.txt', 20, 18, 5, 2, 0, 0, 1, 0],
  ['Z_EMPLOYEE_EXPENSE_VAL.txt', 14, 13, 3, 1, 0, 0, 1, 0],
  // ADR-066 residuals (03.10.2026): `CLOSE DATASET` after the TRANSFER loop of
  // EXPORT_TO_APPLICATION_SERVER is a file step of its own, on that routine's
  // plane: 18→19 nodes, 14→15 edges. Back to 18/14 with the note of
  // 03.10.2026: `CLOSE DATASET` belongs to the file step before it.
  ['Z_INVOICE_EXTRACTOR.txt', 18, 14, 4, 1, 0, 0, 0, 0],
  ['Z_MATERIAL_STOCK_CALC.txt', 20, 17, 6, 1, 0, 0, 0, 0],
  [PO, 124, 125, 23, 1, 13, 147, 0, 0],
  // Roadmap 2.14: this one had **no** entry point and drew nothing at all.
  // Its only routine with an effect is a `FORM` no `PERFORM` reaches, which
  // is the source saying its caller is outside this file — so it is the
  // beginning, the 15 lines it holds are no longer "not reached", and the
  // five nodes are the ones that were always in it. 0→5 nodes / 0→5 edges /
  // 0→1 region / 0→1 entry / 1→0 unreached routines / 15→0 unreached lines.
  ['Z_ORDER_INTEGRITY_CHECK.txt', 5, 5, 1, 1, 0, 0, 0, 0],
  ['Z_SALES_ORDER_CREATOR.txt', 14, 12, 3, 1, 0, 0, 1, 0],
];

/**
 * The rows of `SHIPPED` are the reading of every engine before 3.1.0 and stay pinned against `BEFORE_310`. The
 * 3.1.0 readings (`ENGINE_READS_310_FROM`) move nodes and edges only — regions, entries, unreached routines,
 * helpers and clone groups are unchanged in all eight — and only by adding, one node and one edge each:
 * - a `LOOP AT` level begins at a start event on its `LOOP` line (022c9a3a): LEGACY 9, BP_SYNC 1, EXPENSE 1,
 *   INVOICE 1, STOCK 2, SALES 1;
 * - the call of a technical helper is the outcome of an arm that draws no step of its own (3bbe6f27): LEGACY's
 *   `ADD_LOG` at L201, L241, L415, L478, L502, L504 and L553;
 * - an arm that only sets a flag a later decision reads is a step of that decision (87415241): LEGACY's three
 *   `<fs_order>-action` arms (L425, L428, L430), PO's `gv_emergency` (L73), `gv_skip_limit` (L88) and `gv_approved`
 *   (L430, L549);
 * - with its flag step `REQUEST_APPROVAL` of PO is a phase of its own (two call sites, one plane start, L517).
 * ORDER_INTEGRITY moves by nothing.
 */
const SHIPPED_310: Record<string, [number, number]> = {
  [LEGACY]: [143, 147],
  'Z_BUSINESS_PARTNER_SYNC.txt': [21, 19],
  'Z_EMPLOYEE_EXPENSE_VAL.txt': [15, 14],
  'Z_INVOICE_EXTRACTOR.txt': [19, 15],
  'Z_MATERIAL_STOCK_CALC.txt': [22, 19],
  [PO]: [129, 130],
  'Z_SALES_ORDER_CREATOR.txt': [15, 13],
};

test.describe('the eight programs this product ships', () => {
  for (const [file, nodesBefore, edgesBefore, regions, entries, unreached, unreachedLines, helpers, clones] of SHIPPED) {
    const [nodes310, edges310] = SHIPPED_310[file] ?? [nodesBefore, edgesBefore];
    for (const [engine, nodes, edges] of [[BEFORE_310, nodesBefore, edgesBefore], [undefined, nodes310, edges310]] as const) {
    test(`${file} — ${engine ? `engine ${engine}: ` : ''}${nodes} nodes, ${edges} edges, ${regions} regions, ${entries} entry points`, () => {
      const skeleton = skeletonOf(file, engine);
      expect(skeleton.nodes).toHaveLength(nodes);
      expect(skeleton.edges).toHaveLength(edges);
      expect(skeleton.regions).toHaveLength(regions);
      expect(skeleton.entries).toHaveLength(entries);
      expect(skeleton.notDrawn.unreached).toHaveLength(unreached);
      expect(skeleton.notDrawn.unreachedLines).toBe(unreachedLines);
      expect(skeleton.notDrawn.technicalHelpers).toHaveLength(helpers);
      expect(skeleton.notDrawn.clones).toHaveLength(clones);

      // Every edge joins two nodes that exist. A skeleton with an edge into
      // nowhere renders as a diagram with a line that starts at nothing.
      const known = new Set(skeleton.nodes.map((n) => n.id));
      for (const edge of skeleton.edges) {
        expect(known.has(edge.from), `edge from unknown node ${edge.from}`).toBe(true);
        expect(known.has(edge.to), `edge to unknown node ${edge.to}`).toBe(true);
      }

      // A node nothing points at is the first node of its region and nothing
      // else — an entry's start event, or the first step of a sub-process.
      const regionEntries = new Set(skeleton.regions.map((r) => r.entryNodeId));
      for (const node of skeleton.nodes) {
        if (skeleton.edges.some((e) => e.to === node.id)) continue;
        expect(regionEntries.has(node.id), `${node.kind} ${node.label} has no incoming flow`).toBe(true);
      }
    });
    }
  }

  test(`${LEGACY} — the palette, element for element`, () => {
    // `DESIGN.md` §5.8 measures its palette against this program. These are the
    // elements it produces without a model being asked anything.
    const before = {
      // ADR-054: 4 → 13. The four event blocks, and one start inside each of
      // the nine routines drawn as a plane of their own — the `sub-process`
      // count below. The entries are still four (rule 4, further down).
      start: 13,
      // 2.17 (b): 23 → 34. Each of the eleven `LOOP AT` bodies is a region of
      // its own now, and a region ends at an end node — anchored at its
      // `ENDLOOP`, which is a line of the source like any other. Nine of the
      // eleven; the two whose body is a calculation draw no element inside and
      // get no plane, so they get no end event either.
      // ADR-054: 32 → 33, the `EXIT` in SELECT_ITEMS (L252), which leaves the
      // routine before its read and its loop.
      end: 33,
      'end-error': 4,
      // 2.15: 28 → 23. Five gateways here decided on a return code behind a
      // call, a read or a write; four of them became the boundary event on that
      // step (2 → 6), the fifth joined one that was already drawn.
      gateway: 23,
      // 2.17 (b) does not change how many loops there are, only how they are
      // drawn: all eleven are `LOOP AT` over a table whose body stays inside
      // the block, so all eleven carry `detail.multiInstance` and none of them
      // reaches the export as an exclusive gateway. See the 2.17 block below.
      loop: 11,
      // 2.17 (b): 7 → 9, and `read` 8 → 7, `write` 4 → 3 with it. `SELECT_ITEMS`
      // used to collapse to the one read it does and `PERSIST_RUN_LOG` to the
      // one write; both are built around a `LOOP AT`, and a routine that
      // iterates a business table is a phase and not a step — §5.8 collapses a
      // routine that *is* one step, and this one repeats.
      'sub-process': 9,
      'business-rule-task': 3,
      'service-task': 5,
      'send-task': 2,
      'user-task': 2,
      'error-boundary': 6,
      transaction: 2,
      read: 7,
      write: 3,
      output: 1,
    };
    expect(countKinds(skeletonOf(LEGACY, BEFORE_310))).toEqual(before);
    // Engine 3.1.0 adds and changes nothing else: `start` 13 → 22, the nine `LOOP AT` levels each beginning at a
    // start event on their `LOOP` line (022c9a3a), and `task` 0 → 10 — seven `ADD_LOG` calls that are the outcome
    // of an arm drawing no step of its own (3bbe6f27) and the three `<fs_order>-action` arms a later CASE reads
    // (87415241). `CREATE_LEGACY_REVIEW_TASK` stays the one write it is: its two `ADD_LOG` arms do not make it a
    // phase (`collapseSmallRegions`), so `sub-process` and `write` keep their counts.
    expect(countKinds(skeletonOf(LEGACY))).toEqual({ ...before, start: 22, task: 10 });
  });

  test(`${PO} — the palette, element for element`, () => {
    const before = {
      // ADR-054: 1 → 10 and 23 → 28 — a start inside each of the nine planes,
      // and five early `RETURN`s that each end on their own statement now
      // instead of at the routine's `ENDFORM`. The five leaving `CHECK`s still
      // lead to the normal end.
      start: 10,
      end: 28,
      'end-error': 3,
      // 2.15, and this is the program the step was written for: 13 of its 31
      // gateways were `IF sy-subrc …` directly behind a `SELECT`, a
      // `CALL FUNCTION` or a `CALL TRANSACTION`. Ten became the boundary event
      // on their step (3 → 13), three joined one that `walkFunction` had
      // already hung there.
      gateway: 18,
      'sub-process': 9,
      'service-task': 5,
      'send-task': 3,
      'error-boundary': 13,
      transaction: 2,
      read: 15,
      write: 15,
      output: 3,
    };
    expect(countKinds(skeletonOf(PO, BEFORE_310))).toEqual(before);
    // Engine 3.1.0 (87415241): four arms that only set a flag a later decision reads are steps — `gv_emergency`
    // (L73), `gv_skip_limit` (L88), `gv_approved` (L430 and, inside `REQUEST_APPROVAL`, L549): `task` 0 → 4. With
    // its flag step `REQUEST_APPROVAL` holds more than one element and is a phase, no longer the one send task it
    // collapsed to: its two call sites (L424, L428) `send-task` 3 → 1 and `sub-process` 9 → 11, its plane one start
    // event more (`start` 10 → 11).
    expect(countKinds(skeletonOf(PO))).toEqual({ ...before, start: 11, 'sub-process': 11, 'send-task': 1, task: 4 });
  });

  test('what §5.8 says instead of drawing it', () => {
    const skeleton = skeletonOf(LEGACY);

    // "14 forms identical except the rule number" (DESIGN.md §5.8).
    expect(skeleton.notDrawn.clones).toHaveLength(1);
    expect(skeleton.notDrawn.clones[0].names).toHaveLength(14);
    expect(skeleton.notDrawn.clones[0].names[0]).toBe('LEGACY_BUSINESS_RULE_001');
    expect(skeleton.notDrawn.clones[0].names[13]).toBe('LEGACY_BUSINESS_RULE_014');
    expect(skeleton.notDrawn.clones[0].lineStart).toBe(687);
    expect(skeleton.notDrawn.clones[0].lineEnd).toBe(993);

    // "Not reached from any entry point: 17 forms and 2 screen modules."
    const unreached = skeleton.notDrawn.unreached;
    expect(unreached.filter((r) => r.kind === 'form')).toHaveLength(17);
    expect(unreached.filter((r) => r.kind === 'module')).toHaveLength(2);
    expect(unreached[0]).toEqual({
      name: 'LEGACY_NATIVE_SQL_EXAMPLE', kind: 'form', lineStart: 653, lineEnd: 661,
    });

    // "4 technical helpers folded in" — the four §5.8 names, and two more the
    // same rule catches: a routine that only fills a field catalogue, and one
    // that only commits and logs.
    const helpers = skeleton.notDrawn.technicalHelpers.map((h) => h.name);
    expect(helpers).toEqual([
      'BDC_DYNPRO', 'BDC_FIELD', 'BUILD_FIELDCATALOG', 'APPEND_FIELDCAT', 'ADD_LOG', 'FINALIZE_RUN',
    ]);
    // `add_log` is performed twelve times and draws nothing. Twelve boxes called
    // "add_log" is what a process map looks like when nobody folds them in.
    expect(skeleton.notDrawn.technicalHelpers.find((h) => h.name === 'ADD_LOG')?.callSites).toBe(12);
    expect(skeletonOf(LEGACY, BEFORE_310).nodes.some((n) => n.label === 'ADD_LOG')).toBe(false);
    // Engine 3.1.0 (3bbe6f27): still folded, and still no box for the five calls that stand in a run of steps. Seven
    // calls are the only outcome of an arm that draws no step of its own ("record an issue" after a failed check),
    // and that arm would otherwise show two ways out running to the same next step: each is one task, marked as a
    // helper call, carrying the routine's lines as its second anchor.
    const logged = skeleton.nodes.filter((n) => n.label === 'ADD_LOG');
    expect(logged.map((n) => n.anchor?.lineStart)).toEqual([201, 241, 415, 478, 502, 504, 553]);
    for (const node of logged) {
      expect(node.kind).toBe('task');
      expect(node.detail?.helperCall).toBe(true);
      expect(node.anchor?.secondary).toEqual({ lineStart: 628, lineEnd: 643, reason: 'routine-definition' });
    }
  });

  test('a routine small enough to be one step is one step, and §5.8 says which', () => {
    const skeleton = skeletonOf(LEGACY);
    const callSite = (name: string) =>
      skeleton.nodes.find((n) => n.label === name && n.expandsTo === `form:${name}`);

    // DESIGN.md §5.8, right-hand column: the example's own elements.
    expect(callSite('SEND_SUMMARY_MAIL')?.kind, 'mail the summary (L573)').toBe('send-task');
    expect(callSite('DISPLAY_ALV')?.kind, 'view the result list, ALV (L616)').toBe('user-task');
    expect(callSite('UPDATE_LEGACY_LOG_TASK')?.kind, 'audit log in the update task (L509)').toBe('service-task');
    expect(callSite('CHANGE_SALES_ORDER_BDC')?.kind, 'change the sales order by batch input (L467)').toBe('transaction');
    expect(callSite('DERIVE_CUSTOMER_RISK')?.kind, 'derive the customer risk (L303–317)').toBe('business-rule-task');
    expect(callSite('CALCULATE_RISK_SCORES')?.kind, 'score the order risk (L335–396)').toBe('business-rule-task');

    // A routine that classifies stays a decision table however long it is;
    // sixty lines do not turn it into a phase of the process.
    expect(callSite('CALCULATE_RISK_SCORES')?.collapsed).toBe(false);
    expect(callSite('SEND_SUMMARY_MAIL')?.collapsed).toBe(true);

    // And a phase stays a phase: the eight-element routine is not squeezed into
    // one box because one of its steps happens to be the loudest.
    expect(callSite('PROCESS_ACTIONS')?.kind).toBe('sub-process');
    expect(callSite('PROCESS_ACTIONS')?.collapsed).toBe(false);
  });

  test('a group change is a decision on the iteration, not a loop of its own', () => {
    // `control-flow.ts` leaves `AT NEW` to the skeleton on purpose: it is not a
    // branch. Read as an opener without looking at it, it becomes a second loop
    // inside the loop — two multi-instance markers where the code has one.
    const source = [
      'REPORT z_group.',
      'START-OF-SELECTION.',
      '  PERFORM run.',
      'FORM run.',
      '  LOOP AT gt_items INTO gs_item.',
      '    AT NEW kunnr.',
      "      UPDATE zsum SET flag = 'X'.",
      '    ENDAT.',
      "    UPDATE zdetail SET flag = 'X'.",
      '  ENDLOOP.',
      'ENDFORM.',
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.nodes.filter((n) => n.kind === 'loop')).toHaveLength(1);
    const group = skeleton.nodes.find((n) => n.detail?.source === 'AT');
    expect(group?.kind).toBe('gateway');
    expect(group?.detail?.condition, 'the words the source uses').toBe('NEW kunnr');
    expect(group?.anchor?.lineStart).toBe(6);

    // Both ways out of it reach the statement after ENDAT.
    const after = skeleton.nodes.find((n) => n.label === 'ZDETAIL');
    expect(skeleton.edges.filter((e) => e.to === after?.id).map((e) => e.kind).sort())
      .toEqual(['default', 'sequence']);
  });
});

/* ================================================================== *
 * Rule 1 — every node carries a range, or says it has none
 * ================================================================== */

test.describe('rule 1 — a node without an anchor does not look like one with', () => {
  test('every node of every shipped program carries a line range', () => {
    for (const [file] of SHIPPED) {
      const skeleton = skeletonOf(file);
      expect(skeleton.unanchoredNodes, `${file} has a node with no anchor`).toBe(0);
      expect(skeleton.anchoredNodes).toBe(skeleton.nodes.length);
      for (const node of skeleton.nodes) {
        expect(node.anchor, `${file}: ${node.kind} ${node.label} has no anchor`).toBeTruthy();
        expect(node.anchor?.lineStart).toBeGreaterThan(0);
        expect(node.anchor?.lineEnd).toBeGreaterThanOrEqual(node.anchor?.lineStart ?? 0);
      }
    }
  });

  test('a routine nothing closes ends in a node that says it has no anchor', () => {
    const source = [
      'REPORT z_open.',
      'START-OF-SELECTION.',
      '  PERFORM broken.',
      'FORM broken.',
      "  UPDATE zsomething SET flag = 'X'.",
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.unanchoredNodes, 'the end of an unterminated FORM is a guess').toBe(1);
    expect(skeleton.anchoredNodes).toBe(skeleton.nodes.length - 1);

    const blind = skeleton.nodes.filter((n) => n.anchor === null);
    expect(blind).toHaveLength(1);
    expect(blind[0].kind).toBe('end');
    expect(blind[0].label).toBe('BROKEN');
    expect(blind[0].unanchoredReason).toContain('ENDFORM');
    // Its id cannot be mistaken for an anchored one either.
    expect(blind[0].id.startsWith('nd-x-')).toBe(true);

    // And the write inside it is still anchored: one unreadable end does not
    // cost the reader the statement that made the routine a step.
    expect(nodeAt(skeleton, 5, 'write')?.label).toBe('ZSOMETHING');
  });
});

/* ================================================================== *
 * Rule 2 — the anchor is a statement, plus a token offset
 * ================================================================== */

test.describe('rule 2 — the anchor is a statement, not a line', () => {
  test('a chain is one node per part, each on its own line', () => {
    const source = [
      'REPORT z_chain.',
      'START-OF-SELECTION.',
      '  PERFORM: read_it,',
      '           write_it.',
      'FORM read_it.',
      '  SELECT SINGLE * FROM vbak INTO @DATA(ls_a) WHERE vbeln = @sy-uname.',
      'ENDFORM.',
      'FORM write_it.',
      "  UPDATE vbak SET lifsk = 'X'.",
      'ENDFORM.',
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    const callSites = skeleton.nodes.filter((n) => n.expandsTo);
    expect(callSites.map((n) => n.label)).toEqual(['READ_IT', 'WRITE_IT']);
    expect(callSites.map((n) => n.anchor?.lineStart), 'one anchor per part, not one for the chain').toEqual([3, 4]);
    expect(new Set(callSites.map((n) => n.anchor?.statementIndex)).size).toBe(2);
  });

  test('two nodes inside one statement point at different tokens', () => {
    // ZLEGACY…:401-411 — `CALL FUNCTION 'Z_CREDIT_EXPOSURE_READ' … EXCEPTIONS …`
    // is a service task and the error boundary that hangs on it (DESIGN.md §5.8).
    const skeleton = skeletonOf(LEGACY);
    const here = skeleton.nodes.filter((n) => n.anchor?.lineStart === 401);
    expect(here.map((n) => n.kind)).toEqual(['service-task', 'error-boundary']);
    expect(here[0].anchor?.statementIndex).toBe(here[1].anchor?.statementIndex);
    expect(here[0].anchor?.tokenOffset, 'the module name').toBe(2);
    expect(here[1].anchor?.tokenOffset, 'the EXCEPTIONS clause').toBe(16);
    expect(here[0].anchor?.lineEnd, 'the call runs to the end of its EXCEPTIONS list').toBe(411);
  });

  test('a macro takes effect at the call site, and the definition is secondary', () => {
    const source = [
      'REPORT z_macro.',
      'DEFINE log_it.',
      "  UPDATE zlog SET note = &1.",
      'END-OF-DEFINITION.',
      'START-OF-SELECTION.',
      '  PERFORM work.',
      'FORM work.',
      "  log_it 'started'.",
      'ENDFORM.',
    ].join('\n');

    const skeleton = buildProcessSkeleton(source, { engineVersion: BEFORE_360 });
    const write = skeleton.nodes.find((n) => n.kind === 'write');
    expect(write?.label).toBe('ZLOG');
    expect(write?.anchor?.lineStart, 'the effect is where the macro is used').toBe(8);
    expect(write?.anchor?.secondary, 'the body is a secondary range, never the anchor').toEqual({
      lineStart: 3, lineEnd: 3, reason: 'macro-definition',
    });
    expect(skeleton.notes.map((n) => n.reason)).toContain('macro-call');
  });

  test('a PERFORM is anchored at the call, with the routine as the second range', () => {
    const skeleton = skeletonOf(LEGACY);
    const node = skeleton.nodes.find((n) => n.expandsTo === 'form:PROCESS_ACTIONS');
    expect(node?.anchor?.lineStart, 'the call in START-OF-SELECTION').toBe(171);
    expect(node?.anchor?.secondary).toEqual({
      lineStart: 435, lineEnd: 451, reason: 'routine-definition',
    });
  });
});

/* ================================================================== *
 * Rule 3 — opaque calls stay opaque, and the caller goes on
 * ================================================================== */

test.describe('rule 3 — what comes back, and what does not', () => {
  const source = [
    'REPORT z_calls.',
    'START-OF-SELECTION.',
    '  PERFORM remote IN PROGRAM zother.',
    '  PERFORM local.',
    '  SUBMIT zreport AND RETURN.',
    '  SUBMIT zfinal.',
    '  PERFORM never_reached_after.',
    'FORM local.',
    "  CALL TRANSACTION 'VA02'.",
    "  CALL FUNCTION 'Z_READ' DESTINATION 'PRD'.",
    "  UPDATE vbak SET lifsk = 'X'.",
    'ENDFORM.',
    'FORM never_reached_after.',
    "  UPDATE vbap SET matnr = 'X'.",
    'ENDFORM.',
  ].join('\n');

  test('a PERFORM into a program this source does not have is an opaque call', () => {
    const skeleton = buildProcessSkeleton(source);
    const opaque = skeleton.nodes.filter((n) => n.kind === 'call-opaque');
    expect(opaque).toHaveLength(1);
    expect(opaque[0].label).toBe('REMOTE');
    expect(opaque[0].detail?.program).toBe('ZOTHER');
    expect(opaque[0].expandsTo, 'there is no region to open — the source is not here').toBeUndefined();

    // And the caller carries on: the routine returns.
    expect(skeleton.edges.some((e) => e.from === opaque[0].id), 'the flow stops at the opaque call').toBe(true);
  });

  test('CALL TRANSACTION, a synchronous RFC and SUBMIT … AND RETURN all come back', () => {
    const skeleton = buildProcessSkeleton(source);
    const after = (kind: string) => {
      const node = skeleton.nodes.find((n) => n.kind === kind);
      return skeleton.edges.filter((e) => e.from === node?.id && e.reason !== 'no-return');
    };
    expect(after('transaction').length, 'CALL TRANSACTION returns').toBeGreaterThan(0);
    expect(after('service-task').length, 'a synchronous RFC returns').toBeGreaterThan(0);

    const submits = skeleton.nodes.filter((n) => n.kind === 'call-activity');
    expect(submits.map((n) => n.label)).toEqual(['ZREPORT', 'ZFINAL']);
    expect(submits[0].detail?.returns, 'AND RETURN comes back').toBe(true);
    expect(skeleton.edges.find((e) => e.from === submits[0].id)?.reason).toBeUndefined();
  });

  test('SUBMIT without AND RETURN does not come back, and the flow says so', () => {
    const skeleton = buildProcessSkeleton(source);
    const submits = skeleton.nodes.filter((n) => n.kind === 'call-activity');
    expect(submits[1].label).toBe('ZFINAL');
    expect(submits[1].detail?.returns).toBe(false);

    const out = skeleton.edges.filter((e) => e.from === submits[1].id);
    expect(out).toHaveLength(1);
    expect(out[0].reason).toBe('no-return');
    const entry = skeleton.regions.find((r) => r.kind === 'entry');
    expect(out[0].to, 'it goes to the end of the entry and nowhere else').toBe(entry?.endNodeId);
  });

  test('what stands after a call that never returns is said, not drawn into the flow', () => {
    const skeleton = buildProcessSkeleton(source, { engineVersion: BEFORE_360 });
    const stranded = skeleton.notes.filter((n) => n.reason === 'unreachable-after-abort');
    expect(stranded).toHaveLength(1);
    expect(stranded[0].lineStart, 'PERFORM never_reached_after, after SUBMIT zfinal').toBe(7);
    expect(stranded[0].detail).toContain('does not come back');

    // The routine behind it is still read and still anchored: the write inside
    // it keeps its line, it simply hangs off nothing.
    const write = skeleton.nodes.find((n) => n.label === 'VBAP');
    expect(write?.anchor?.lineStart).toBe(14);
  });

  test('engine 4: what stands after a call that never returns is said and not drawn — not even as a level of its own', () => {
    // Engine 4 (3.6.0) reads the routine behind the SUBMIT as unreachable (K6, ADR-124: a routine no statement of the
    // upload reaches is not part of the process) and does not draw its plane; the note says why. Before it (pinned
    // above against 3.5.8) the routine's write kept its line and hung off nothing.
    const skeleton = buildProcessSkeleton(source, { engineVersion: ENGINE4 });
    const stranded = skeleton.notes.filter((n) => n.reason === 'unreachable-after-abort');
    expect(stranded).toHaveLength(1);
    expect(stranded[0].lineStart).toBe(7);
    expect(stranded[0].detail).toContain('does not come back');
    expect(skeleton.nodes.find((n) => n.label === 'VBAP')).toBeUndefined();
    // The SUBMIT itself is today's call that does not come back.
    const submit = skeleton.nodes.find((n) => n.kind === 'call-activity' && n.label === 'ZFINAL');
    expect(skeleton.edges.filter((e) => e.from === submit?.id).map((e) => e.reason)).toEqual(['no-return']);
  });

  test('LEAVE TO TRANSACTION does not come back either', () => {
    const skeleton = buildProcessSkeleton([
      'REPORT z_leave.',
      'START-OF-SELECTION.',
      "  LEAVE TO TRANSACTION 'SE38'.",
    ].join('\n'));
    const node = skeleton.nodes.find((n) => n.kind === 'call-activity');
    expect(node?.label).toBe('SE38');
    expect(skeleton.edges.filter((e) => e.from === node?.id).map((e) => e.reason)).toEqual(['no-return']);
  });
});

/* ================================================================== *
 * Rule 4 — the event blocks are the starts, in runtime order
 * ================================================================== */

test.describe('rule 4 — the starts, and the order they run in', () => {
  test('the shipped report starts four times, and they are the event blocks', () => {
    const skeleton = skeletonOf(LEGACY);
    // ADR-054: the start event inside a sub-process is where that plane begins,
    // not a way into the program — it says so in `detail.subProcess`.
    const starts = skeleton.nodes.filter((n) => n.kind === 'start' && n.detail?.subProcess !== true);
    expect(starts.map((n) => [n.label, n.anchor?.lineStart])).toEqual([
      ['INITIALIZATION', 151],
      ['AT SELECTION-SCREEN', 158],
      ['START-OF-SELECTION', 161],
      ['END-OF-SELECTION', 176],
    ]);
    expect(skeleton.entries).toEqual([
      'entry:INITIALIZATION@151',
      'entry:AT SELECTION-SCREEN@158',
      'entry:START-OF-SELECTION@161',
      'entry:END-OF-SELECTION@176',
    ]);
  });

  test('the order is the one they run in, not the one they are written in', () => {
    // A developer may write END-OF-SELECTION above START-OF-SELECTION, and some
    // do. ABAP still runs INITIALIZATION first and END-OF-SELECTION last, and a
    // process map that follows the file tells the reader the wrong story.
    const source = [
      'REPORT z_order.',
      'END-OF-SELECTION.',
      "  WRITE / 'done'.",
      'START-OF-SELECTION.',
      '  SELECT SINGLE * FROM vbak INTO @DATA(ls_a).',
      'AT SELECTION-SCREEN.',
      "  CHECK sy-uname <> 'X'.",
      'INITIALIZATION.',
      '  CLEAR sy-subrc.',
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.entries.map((k) => k.split(':')[1].split('@')[0])).toEqual([
      'INITIALIZATION', 'AT SELECTION-SCREEN', 'START-OF-SELECTION', 'END-OF-SELECTION',
    ]);
    // The source order is the reverse of it, which is the point.
    expect(skeleton.nodes.filter((n) => n.kind === 'start').map((n) => n.anchor?.lineStart))
      .toEqual([2, 4, 6, 8]);
  });

  test('a report without START-OF-SELECTION still has a skeleton', () => {
    const source = [
      'REPORT z_implicit.',
      'PARAMETERS p_run AS CHECKBOX.',
      'SELECT SINGLE * FROM vbak INTO @DATA(ls_order).',
      "UPDATE vbak SET lifsk = 'X' WHERE vbeln = @ls_order-vbeln.",
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    const start = skeleton.nodes.find((n) => n.kind === 'start');
    expect(start?.label).toBe('START-OF-SELECTION');
    expect(start?.detail?.implicit, 'ABAP runs these statements as the implicit event').toBe(true);
    expect(start?.anchor?.lineStart, 'anchored at the first statement that runs').toBe(3);
    expect(skeleton.nodes.map((n) => n.kind)).toEqual(['start', 'end', 'read', 'write']);
  });

  test('a GET event is a start, and GET TIME is not', () => {
    const source = [
      'REPORT z_ldb.',
      'NODES: vbak.',
      'GET TIME.',
      'GET vbak.',
      "  WRITE / vbak-vbeln.",
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    const starts = skeleton.nodes
      .filter((n) => n.kind === 'start')
      .sort((a, b) => (a.anchor?.lineStart ?? 0) - (b.anchor?.lineStart ?? 0));
    expect(starts.map((n) => [n.label, n.anchor?.lineStart])).toEqual([
      // `GET TIME.` at program level runs in the implicit START-OF-SELECTION;
      // `GET vbak.` is the event block of a logical database.
      ['START-OF-SELECTION', 3],
      ['GET vbak', 4],
    ]);
    expect(skeleton.entries.map((k) => k.split('@')[0])).toEqual([
      'entry:START-OF-SELECTION', 'entry:GET vbak',
    ]);
  });

  test('a source whose only beginning is a FORM nothing performs begins there', () => {
    // Z_ORDER_INTEGRITY_CHECK.txt: local classes, types and one FORM nothing
    // performs. Until 2.14 this was the engine's `no-entry-point` case and it
    // drew **nothing** — the answer that reads as "there is no process here".
    // The `FORM` is the one thing in the file with an effect, and that no
    // `PERFORM` reaches it is the source saying its caller is somewhere else.
    const skeleton = skeletonOf('Z_ORDER_INTEGRITY_CHECK.txt');
    expect(skeleton.entries).toEqual(['entry:perform_sales_audit@85']);
    const start = skeleton.nodes.find((n) => n.kind === 'start');
    expect(start?.detail?.origin).toBe('form');
    expect(start?.anchor?.lineStart).toBe(85);
    expect(skeleton.nodes.some((n) => n.kind === 'read')).toBe(true);
    expect(skeleton.notes.some((n) => n.reason === 'no-entry-point')).toBe(false);
    // Drawn, and therefore no longer unreached.
    expect(skeleton.notDrawn.unreached.map((r) => r.name)).toEqual([]);
    // What the source does not say is not filled in: nothing here says *what*
    // performs it, and the note says so rather than naming a caller.
    const note = skeleton.notes.find((n) => n.reason === 'entry-trigger-not-determined');
    expect(note?.lineStart).toBe(85);
    expect(note?.detail).toContain('not determined');
    expect(start?.detail?.triggerNotDetermined).toBe(true);

    // The six local classes stay out of it. `PUBLIC SECTION` in a `CLASS lcl_x
    // DEFINITION` is public *within this program*; reading it as an entry made
    // `constructor`, `calculate_tax` and `get_details` six beginnings.
    expect(skeleton.nodes.filter((n) => n.kind === 'start')).toHaveLength(1);
  });
});

/* ================================================================== *
 * Rule 5 — CHECK has three targets
 * ================================================================== */

test.describe('rule 5 — CHECK leaves three different things', () => {
  test('in an event block it leaves the block; in a FORM it leaves the routine', () => {
    const skeleton = skeletonOf(PO);
    const reasons = skeleton.edges.filter((e) => e.reason?.startsWith('check-'));

    const event = reasons.filter((e) => e.reason === 'check-leaves-event');
    expect(event, 'the three CHECKs in START-OF-SELECTION').toHaveLength(3);
    const entry = skeleton.regions.find((r) => r.kind === 'entry');
    // ADR-054 gives `RETURN`, `EXIT` and `STOP` an end of their own, not
    // `CHECK`: §5.8 draws it as a conditional flow, so all three still lead to
    // the normal end of the block, steps after them or not.
    expect(new Set(event.map((e) => e.to))).toEqual(new Set([entry?.endNodeId]));
    expect(skeleton.nodes.filter((n) => n.detail?.early === true && n.label === 'CHECK')).toEqual([]);
    expect(event[0].condition).toBe('NOT ( gv_rejected = abap_false )');

    const form = reasons.filter((e) => e.reason === 'check-leaves-form');
    expect(form, 'CHECK_PRICE:405 and NOTIFY_REQUESTER:501').toHaveLength(2);
    expect(form.map((e) => e.condition)).toEqual([
      'NOT ( gv_ref_price > 0 )',
      'NOT ( sy-subrc = 0 )',
    ]);
    for (const edge of form) {
      const target = skeleton.nodes.find((n) => n.id === edge.to);
      expect(target?.kind, 'it leaves the routine, not the program').toBe('end');
      expect(skeleton.regions.find((r) => r.key === target?.region)?.kind).toBe('sub-process');
    }
  });

  test('inside a LOOP it ends the iteration and goes nowhere else', () => {
    const source = [
      'REPORT z_check_loop.',
      'START-OF-SELECTION.',
      '  PERFORM run.',
      'FORM run.',
      '  LOOP AT gt_orders INTO gs_order.',
      '    CHECK gs_order-netwr > 0.',
      "    UPDATE vbak SET lifsk = 'X'.",
      '  ENDLOOP.',
      'ENDFORM.',
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    const loop = skeleton.nodes.find((n) => n.kind === 'loop');
    const gateway = skeleton.nodes.find((n) => n.detail?.source === 'CHECK');
    expect(loop?.label).toBe('gt_orders');

    const out = skeleton.edges.filter((e) => e.from === gateway?.id);
    expect(out).toHaveLength(2);
    const back = out.find((e) => e.reason === 'check-leaves-loop');
    expect(back?.to, 'the next iteration, which is the LOOP itself').toBe(loop?.id);
    expect(back?.kind).toBe('loop-back');
    expect(back?.condition).toBe('NOT ( gs_order-netwr > 0 )');

    // And not one of the other two targets: the routine keeps running.
    expect(skeleton.edges.some((e) => e.reason === 'check-leaves-form')).toBe(false);
    expect(skeleton.edges.some((e) => e.reason === 'check-leaves-event')).toBe(false);
  });

  test('a CHECK on a run switch is a condition on the flow, not a gateway', () => {
    // DESIGN.md §5.8, "Bedingter Fluss": `CHECK p_mail = abap_true.` is the
    // switch "Mail" of this run, not a decision the business process takes.
    const skeleton = skeletonOf(LEGACY);
    const guarded = skeleton.regions.filter((r) => r.guard);
    expect(guarded.map((r) => [r.label, r.guard?.condition])).toEqual([
      ['REMOTE_CREDIT_CHECK', 'p_rfc = abap_true'],
      ['DOWNLOAD_RESULT_FILE', 'p_down = abap_true'],
      ['SEND_SUMMARY_MAIL', 'p_mail = abap_true'],
      ['DISPLAY_ALV', 'p_alv = abap_true'],
    ]);

    // None of the four is a gateway, and each condition sits on the edge in.
    for (const region of guarded) {
      const call = skeleton.nodes.find((n) => n.expandsTo === region.key);
      expect(call?.detail?.guard).toBe(region.guard?.condition);
      const incoming = skeleton.edges.filter((e) => e.to === call?.id);
      expect(incoming.every((e) => e.kind === 'conditional')).toBe(true);
      expect(incoming.every((e) => e.condition === region.guard?.condition)).toBe(true);
      expect(
        skeleton.nodes.some(
          (n) => n.kind === 'gateway' && n.anchor?.lineStart === region.guard?.anchor.lineStart,
        ),
        `${region.label} drew a gateway for a run switch`,
      ).toBe(false);
    }
  });
});

/* ================================================================== *
 * Rule 6 — nothing is invented
 * ================================================================== */

test.describe('rule 6 — every label is a word out of the source', () => {
  test('no node of any shipped program is named something the code does not say', () => {
    for (const [file] of SHIPPED) {
      const flat = read(file).replace(/\s+/g, ' ').toUpperCase();
      for (const node of skeletonOf(file).nodes) {
        // ABAP's own implicit START-OF-SELECTION is the one name the source does
        // not have to contain, and the node says of itself that it is implicit.
        if (node.detail?.implicit) continue;
        expect(
          flat.includes(node.label.slice(0, 40).toUpperCase()),
          `${file}: ${node.kind} "${node.label}" is not in the source`,
        ).toBe(true);
      }
    }
  });

  test('a status field does not become an approval step', () => {
    // The temptation this rule exists for: `gv_approved`, `release_indicator`,
    // a field called `status`. A person appears in a process map only where the
    // code brings one in — a screen, a popup, a list in dialog.
    const source = [
      'REPORT z_status.',
      'START-OF-SELECTION.',
      '  PERFORM decide.',
      'FORM decide.',
      '  IF gv_release_status = 2.',
      '    gv_approved = abap_true.',
      "    gv_approver = 'MANAGER'.",
      '  ENDIF.',
      "  UPDATE eban SET frgkz = 'X'.",
      'ENDFORM.',
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.nodes.some((n) => n.kind === 'user-task'), 'nobody is in this code').toBe(false);
    expect(skeleton.nodes.map((n) => n.kind).sort()).toEqual(
      ['end', 'end', 'gateway', 'start', 'write', 'write'].sort(),
    );
    // The gateway keeps the condition as it stands. It does not become
    // "Manager approves" because a variable is called `gv_approver`.
    expect(skeleton.nodes.find((n) => n.kind === 'gateway')?.label).toBe('IF gv_release_status = 2');
  });
});

/* ================================================================== *
 * Rule 7 — two nodes never collide
 * ================================================================== */

test.describe('rule 7 — kind and line are not an identity', () => {
  test('no two nodes of any shipped program share an id', () => {
    for (const [file] of SHIPPED) {
      const skeleton = skeletonOf(file);
      expect(new Set(skeleton.nodes.map((n) => n.id)).size, `${file} has two nodes with one id`)
        .toBe(skeleton.nodes.length);
    }
  });

  test('three statements on one line are three statements, and at most one node each', () => {
    const source = [
      'REPORT z_oneline.',
      'START-OF-SELECTION.',
      '  PERFORM one.',
      'FORM one.',
      "  SELECT SINGLE * FROM vbak INTO @DATA(ls_a). IF sy-subrc = 0. UPDATE vbak SET lifsk = 'X'. ENDIF.",
      'ENDFORM.',
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    const onLine5 = skeleton.nodes.filter((n) => n.anchor?.lineStart === 5);
    // The middle one was a `gateway` until roadmap 2.15: `IF sy-subrc = 0`
    // behind a `SELECT SINGLE` is that read reporting whether it found a row,
    // so it is now the boundary event on the read. What this test is about is
    // untouched — three statements, three statement indices, three ids.
    expect(onLine5.map((n) => n.kind)).toEqual(['read', 'error-boundary', 'write']);
    // Kind and line would give three different keys here by accident. The thing
    // that actually keeps them apart is the statement index.
    expect(new Set(onLine5.map((n) => n.anchor?.statementIndex)).size).toBe(3);
    expect(new Set(onLine5.map((n) => n.id)).size).toBe(3);
  });

  test('two nodes of the same kind on the same line are two nodes', () => {
    // The case the rule exists for. `COND #( … )` writes two arms on one line;
    // a chain writes two statements on one. Here both routines write, so both
    // call sites collapse to the same kind — and kind plus line, which is what
    // an id scheme reaches for first, is the same string for both of them.
    const source = [
      'REPORT z_collide.',
      'START-OF-SELECTION.',
      '  PERFORM: mark_a, mark_b.',
      'FORM mark_a.',
      "  UPDATE vbak SET lifsk = 'A'.",
      'ENDFORM.',
      'FORM mark_b.',
      "  UPDATE vbap SET matnr = 'B'.",
      'ENDFORM.',
    ].join('\n');

    const skeleton = buildProcessSkeleton(source);
    const onLine3 = skeleton.nodes.filter((n) => n.anchor?.lineStart === 3);
    // Three nodes on one line: both call sites and the end of the event block,
    // which is anchored at the last statement the block contains.
    expect(onLine3.map((n) => n.label)).toEqual(['START-OF-SELECTION', 'MARK_A', 'MARK_B']);
    const calls = onLine3.filter((n) => n.expandsTo);
    expect(calls.map((n) => n.kind), 'the same kind, on the same line').toEqual(['write', 'write']);
    expect(new Set(onLine3.map((n) => n.id)).size, 'one id for two steps').toBe(3);
    expect(new Set(calls.map((n) => n.anchor?.statementIndex)).size).toBe(2);
    // And the flow through them is two steps long, not one.
    expect(skeleton.edges.filter((e) => e.to === calls[1].id).map((e) => e.from))
      .toEqual([calls[0].id]);
  });

  test('two nodes on the same statement differ by their slot', () => {
    const skeleton = skeletonOf(LEGACY);
    const sameStatement = new Map<number, string[]>();
    for (const node of skeleton.nodes) {
      if (!node.anchor) continue;
      const list = sameStatement.get(node.anchor.statementIndex) ?? [];
      list.push(node.id);
      sameStatement.set(node.anchor.statementIndex, list);
    }
    const shared = [...sameStatement.values()].filter((ids) => ids.length > 1);
    expect(shared.length, 'the shipped program does put two nodes on one statement').toBeGreaterThan(0);
    for (const ids of shared) {
      const slots = ids.map((id) => id.split('-')[2]);
      expect(new Set(slots).size, 'two nodes on one statement with one slot').toBe(ids.length);
      // The statement alone is not the identity either — without the slot these
      // ids would be the same string.
      expect(new Set(ids.map((id) => id.split('-').slice(0, 2).join('-'))).size).toBe(1);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

test('a ring of macros does not take the reader down with it', () => {
  // Security audit of b88c77b, SEC-2026-227: the effect reader followed a macro
  // into itself with no floor; two DEFINEs naming each other were a stack
  // overflow, and one crafted upload the end of the analysis.
  const source = [
    'REPORT z_macro_ring.',
    'DEFINE loop_a.',
    '  loop_b.',
    'END-OF-DEFINITION.',
    'DEFINE loop_b.',
    '  loop_a.',
    "  SELECT SINGLE * FROM mara INTO @DATA(ls_mara) WHERE matnr = '1'.",
    'END-OF-DEFINITION.',
    'FORM read_it.',
    '  loop_a.',
    'ENDFORM.',
    'START-OF-SELECTION.',
    '  PERFORM read_it.',
  ].join('\n');
  const skeleton = buildProcessSkeleton(source);
  expect(skeleton).toBeTruthy();
});

/* -------------------------- b88c77b4b5d1 / CR-07 — the steps that were missing
 *
 * Three readings of a statement that the walker did not have: a source list
 * taken out of a literal, an ABAP SQL read that does not begin with SELECT, and
 * a functional method call that executes SQL. Each of them left the displayed
 * process without a step the program takes.
 */

test.describe('the steps the walker used to miss (b88c77b4b5d1, CR-07)', () => {
  const kindsOf = (source: string, kind: string) =>
    buildProcessSkeleton(source).nodes.filter((n) => n.kind === kind).map((n) => n.label);

  test('a FROM inside a literal draws no read (b785524eb15e)', () => {
    const code = [
      'REPORT zp.',
      'START-OF-SELECTION.',
      "  SELECT 'FROM KNA1' AS note FROM vbak INTO TABLE @DATA(rows).",
    ].join('\n');
    expect(kindsOf(code, 'read'), 'the table the statement reads, and only it').toEqual(['VBAK']);
  });

  test('a CTE and a cursor draw their read (854c7e288bb7)', () => {
    const cte = [
      'REPORT zp.',
      'START-OF-SELECTION.',
      '  WITH +m AS ( SELECT matnr FROM mara )',
      '    SELECT * FROM +m INTO TABLE @DATA(rows).',
    ].join('\n');
    expect(kindsOf(cte, 'read')).toEqual(['MARA']);
    const cursor = [
      'REPORT zp.',
      'DATA lc TYPE cursor.',
      'START-OF-SELECTION.',
      '  OPEN CURSOR lc FOR SELECT * FROM mara.',
    ].join('\n');
    expect(kindsOf(cursor, 'read')).toEqual(['MARA']);
  });

  test('the ADBC call is a step, and the CATCH hangs on it (CR-07)', () => {
    // CC-034. `lv_rows = lo_stmt->execute_update( lv_sql ).` is a functional
    // method call in an assignment: no keyword announces it, so the whole
    // effect of the program was absent from the flow — and because the
    // protected part of the TRY drew no node at all, the handler hung on
    // nothing and was reported as unreachable after an abort that the source
    // nowhere shows.
    const source = readFileSync(join(process.cwd(), 'tests/korpus/cases/CC-034/source.abap'), 'utf8');
    const skeleton = buildProcessSkeleton(source);
    const call = skeleton.nodes.find((n) => n.kind === 'call-opaque');
    expect(call, 'the statement that executes the SQL is a step').toBeTruthy();
    expect(call!.label).toBe('EXECUTE_UPDATE');
    expect(call!.anchor?.lineStart, 'anchored on the call, not on the assignment target').toBe(15);
    expect(call!.detail, 'it says the SQL is not in this statement').toMatchObject({
      nativeSql: true,
      statement: 'lv_sql',
    });

    const boundary = skeleton.nodes.find((n) => n.kind === 'error-boundary');
    expect(boundary!.detail?.attachedTo, 'the handler sits on the call').toBe(call!.id);
    expect(skeleton.edges.some((e) => e.from === call!.id && e.to === boundary!.id && e.kind === 'boundary'))
      .toBe(true);
    expect(skeleton.notes.map((n) => n.reason), 'nothing here is unreachable')
      .not.toContain('unreachable-after-abort');
  });

  test('a handler on a protected part that draws no step is still a path', () => {
    // The other half of the same rule: where there is nothing to attach to, the
    // CATCH stays connected to what entered the TRY rather than being called
    // unreachable.
    const code = [
      'REPORT zcatch.',
      'DATA lv_rows TYPE i.',
      'START-OF-SELECTION.',
      '  TRY.',
      '      lv_rows = lv_rows + 1.',
      '    CATCH cx_sy_arithmetic_error.',
      "      WRITE / 'ERROR'.",
      '  ENDTRY.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(code);
    const boundary = skeleton.nodes.find((n) => n.kind === 'error-boundary');
    expect(boundary, 'the handler is drawn').toBeTruthy();
    expect(skeleton.edges.some((e) => e.to === boundary!.id), 'and something leads to it').toBe(true);
    expect(skeleton.notes.map((n) => n.reason)).not.toContain('unreachable-after-abort');
  });

  test('a handler of a step-free TRY after LEAVE PROGRAM is unreachable, and says so (carried QA findings ba3b2a7987ef / 1b831a4853c2)', () => {
    const code = [
      'REPORT zdead.',
      'START-OF-SELECTION.',
      '  LEAVE PROGRAM.',
      '  TRY.',
      '      lv_x = 1.',
      '    CATCH cx_root.',
      "      UPDATE zlog SET done = 'X'.",
      '  ENDTRY.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(code);
    const stranded = skeleton.notes.filter((n) => n.reason === 'unreachable-after-abort');
    expect(stranded.map((n) => n.lineStart)).toContain(6);
  });

  test('every handler of a step-free TRY at the start of a routine stays reachable', () => {
    const code = [
      'REPORT zform.',
      'START-OF-SELECTION.',
      '  PERFORM run.',
      'FORM run.',
      '  TRY.',
      '      lv_x = 1.',
      '    CATCH cx_sy_arithmetic_error.',
      "      UPDATE zlog SET kind = 'A'.",
      '    CATCH cx_root.',
      "      UPDATE zlog SET kind = 'B'.",
      '  ENDTRY.',
      'ENDFORM.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(code);
    expect(skeleton.nodes.filter((n) => n.kind === 'error-boundary')).toHaveLength(2);
    expect(skeleton.notes.map((n) => n.reason)).not.toContain('unreachable-after-abort');
  });
});

/* ================================================================== *
 * Roadmap 2.15 — a return code is the effect of a step, not a decision
 * ================================================================== */

/**
 * The three things 2.15 says it is finished when, each measured here rather
 * than argued: no activity is drawn with a boundary event **and** a `sy-subrc`
 * gateway behind it, the share of purely technical XOR has come down, and every
 * arm of every folded gateway is still a flow carrying the words the source
 * wrote on it.
 *
 * The condition rule itself is not tested here — it lives in
 * `lib/abap/element-comparability.ts` and `tests/element-comparability.spec.ts`
 * pins it. What is tested here is what the skeleton **does** with it.
 */
test.describe('roadmap 2.15 — a return code is the effect of a step', () => {
  /** Every technical marker of 2.15, so this file does not depend on the other spec. */
  const TECHNICAL = /\bSY-SUBRC\b|\bSY-TABIX\b|\bIS\s+(?:NOT\s+)?ASSIGNED\b|\bIS\s+(?:NOT\s+)?BOUND\b|\bLINES\s*\(/i;

  test('no activity carries a boundary event and a return-code gateway behind it (5 → 0)', () => {
    // The double drawing, and the number 2.15 names: 5 of 5 activities with a
    // boundary event were followed by a gateway that read the same `sy-subrc`.
    // `walkFunction` hung the boundary, `walkBranch` drew the `IF` anyway, and
    // the map said the same thing twice with two different symbols.
    const offenders: string[] = [];
    let boundaries = 0;
    for (const [file] of SHIPPED) {
      const skeleton = skeletonOf(file);
      const byId = new Map(skeleton.nodes.map((n) => [n.id, n]));
      for (const node of skeleton.nodes) {
        if (node.kind !== 'error-boundary') continue;
        boundaries += 1;
        for (const edge of skeleton.edges.filter((e) => e.from === node.id)) {
          const next = byId.get(edge.to);
          if (!next || next.kind !== 'gateway') continue;
          const conditions = skeleton.edges
            .filter((e) => e.from === next.id)
            .map((e) => e.condition)
            .filter((c) => c.trim());
          if (conditions.length && conditions.every((c) => TECHNICAL.test(c))) {
            offenders.push(`${file} ${next.id} ${next.label}`);
          }
        }
      }
    }
    console.log(`2.15: ${boundaries} boundary events over the eight examples, ${offenders.length} with a sy-subrc gateway behind them`);
    expect(offenders, offenders.join(' · ')).toHaveLength(0);
  });

  test('the share of purely technical gateways falls from 27 of 68 to 7 of 48', () => {
    // 2.15 asks for ≤ 10 % and calls the figure a setting, not a measured
    // optimum. It is **not reached**: 7 of 48 is 14,6 %, and the seven are
    // counted out one by one below rather than rounded away. Each of them fails
    // the rule as 2.15 writes it, and five of them for one and the same reason
    // — the statement that set `sy-subrc` draws no step of its own
    // (`AUTHORITY-CHECK`, `READ TABLE`), so there is nothing to hang the error
    // on and nothing that proves the branch is about the step in front of it.
    const remaining: string[] = [];
    let gateways = 0;
    for (const [file] of SHIPPED) {
      const skeleton = skeletonOf(file);
      for (const node of skeleton.nodes) {
        if (node.kind !== 'gateway') continue;
        gateways += 1;
        const conditions = skeleton.edges
          .filter((e) => e.from === node.id)
          .map((e) => e.condition)
          .filter((c) => c.trim());
        if (conditions.length && conditions.every((c) => TECHNICAL.test(c))) {
          remaining.push(`${file}:${node.anchor?.lineStart} ${node.label}`);
        }
      }
    }
    console.log(`2.15: ${remaining.length} of ${gateways} gateways are still purely technical — ${remaining.join(' · ')}`);
    expect(gateways).toBe(48);
    expect(remaining).toHaveLength(7);
    // Three `AUTHORITY-CHECK` and one `READ TABLE`: statements that set
    // `sy-subrc` and draw no node (the first is lane evidence, 2.16; the second
    // is not a database read). One `OPEN DATASET`, drawn as an `output` node,
    // which the predecessor half of the rule refuses on purpose since the QA
    // review of `9e408888bfec`. One condition that is half a business
    // comparison, which the fold will not move onto a boundary event. And one
    // `READ TABLE gt_return` between `BAPI_PO_CREATE1` and its `IF` — the
    // return code there is the table read's, not the call's.
    expect(remaining.filter((r) => r.includes('ZLEGACY'))).toHaveLength(3);
    expect(remaining.filter((r) => r.includes('Z_MM'))).toHaveLength(3);
    expect(remaining.filter((r) => r.includes('Z_INVOICE'))).toHaveLength(1);
  });

  test('every arm of every folded gateway is still a flow, with its words on it', () => {
    // The third acceptance of 2.15, and the one that makes the step safe: the
    // branch is not deleted, it starts one node further up. For a boundary event
    // the fold made, the error condition stands verbatim on the flow leaving it
    // — rule 6 is untouched — and the other arm leaves the step itself.
    let folded = 0;
    for (const [file] of SHIPPED) {
      const skeleton = skeletonOf(file);
      const byId = new Map(skeleton.nodes.map((n) => [n.id, n]));
      for (const node of skeleton.nodes) {
        if (node.kind !== 'error-boundary' || node.detail?.foldedGateway !== true) continue;
        folded += 1;
        // It hangs on a step, and something still leaves both of them: the error
        // arm from the boundary event, the other arm from the step.
        const step = byId.get(String(node.detail?.attachedTo ?? ''));
        expect(step, `${file} ${node.id} hangs on nothing`).toBeTruthy();
        expect(skeleton.edges.some((e) => e.from === step!.id && e.to === node.id && e.kind === 'boundary')).toBe(true);
        const fromBoundary = skeleton.edges.filter((e) => e.from === node.id);
        const fromStep = skeleton.edges.filter((e) => e.from === step!.id && e.kind !== 'boundary');
        expect(fromBoundary.length, `${file} ${node.id} leads nowhere`).toBeGreaterThan(0);
        expect(fromStep.length, `${file} ${step!.id} leads nowhere`).toBeGreaterThan(0);
        // And the words are still there. `IF sy-subrc <> 0.` writes them on the
        // error arm, `IF sy-subrc = 0. … ELSE.` on the other one — one of the
        // two carries the text of the source, verbatim, and which one is not
        // this engine's choice (rule 6).
        const written = [...fromBoundary, ...fromStep].map((e) => e.condition);
        expect(written.filter((c) => TECHNICAL.test(c)), `${file} ${node.id} lost its condition`)
          .not.toHaveLength(0);
        const condition = String(node.detail?.condition ?? '');
        if (condition) expect(fromBoundary.map((e) => e.condition)).toContain(condition);
      }
    }
    // 16 of the 21 folds keep the node (the gateway becomes the boundary); the
    // other 5 joined a boundary event `walkFunction` had already drawn and are
    // counted by the first test of this block. 15 until 2.14: the `IF sy-subrc
    // <> 0` of `Z_ORDER_INTEGRITY_CHECK` had never been walked, because nothing
    // in that file was an entry point.
    expect(folded).toBe(16);
  });

  test('one call, one boundary event, no gateway — and both arms still there', () => {
    const source = [
      'REPORT z_subrc.',
      'START-OF-SELECTION.',
      "  CALL FUNCTION 'Z_READ_ORDER'",
      "    EXPORTING vbeln = '1'",
      '    EXCEPTIONS not_found = 1 OTHERS = 2.',
      '  IF sy-subrc <> 0.',
      "    MESSAGE 'not found' TYPE 'E'.",
      '  ELSE.',
      '    UPDATE vbak SET lifsk = space.',
      '  ENDIF.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.nodes.filter((n) => n.kind === 'gateway'), 'the IF is not a decision').toHaveLength(0);
    const boundaries = skeleton.nodes.filter((n) => n.kind === 'error-boundary');
    expect(boundaries, 'and it is drawn once, not twice').toHaveLength(1);

    const call = skeleton.nodes.find((n) => n.kind === 'service-task')!;
    expect(skeleton.edges.filter((e) => e.from === call.id && e.kind === 'boundary'))
      .toHaveLength(1);
    // The error arm leaves the boundary event and says why, in the words of the
    // source; the normal arm leaves the call.
    const fromBoundary = skeleton.edges.filter((e) => e.from === boundaries[0].id);
    expect(fromBoundary.map((e) => e.condition)).toContain('sy-subrc <> 0');
    expect(fromBoundary.map((e) => skeleton.nodes.find((n) => n.id === e.to)?.kind)).toContain('end-error');
    const fromCall = skeleton.edges.filter((e) => e.from === call.id && e.kind !== 'boundary');
    expect(fromCall).toHaveLength(1);
    expect(skeleton.nodes.find((n) => n.id === fromCall[0].to)?.kind).toBe('write');
  });

  test('a decision on a business field behind the same call stays a decision', () => {
    // The other half of the rule, and the one that keeps it honest: the step is
    // about return codes, not about every `IF` that follows a call.
    const source = [
      'REPORT z_business.',
      'START-OF-SELECTION.',
      '  SELECT SINGLE * FROM vbak INTO @DATA(ls_vbak) WHERE vbeln = @gv_vbeln.',
      '  IF ls_vbak-netwr > 10000.',
      "    UPDATE vbak SET lifsk = 'X'.",
      '  ENDIF.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    const gateways = skeleton.nodes.filter((n) => n.kind === 'gateway');
    expect(gateways).toHaveLength(1);
    expect(gateways[0].label).toContain('netwr');
    expect(skeleton.nodes.filter((n) => n.kind === 'error-boundary')).toHaveLength(0);
  });

  test('a return-code gateway with no step in front of it stays a gateway', () => {
    // `AUTHORITY-CHECK` draws no node — it is lane evidence (2.16) — so the
    // `IF sy-subrc <> 0.` behind it has nothing to hang on. A fold here would
    // put the authorisation error on whatever step happened to stand above it,
    // and "we do not know" never becomes a drawing. This is four of the six
    // gateways the step leaves behind, and it is deliberate.
    const source = [
      'REPORT z_auth.',
      'START-OF-SELECTION.',
      "  AUTHORITY-CHECK OBJECT 'V_VBAK_VKO' ID 'ACTVT' FIELD '03'.",
      '  IF sy-subrc <> 0.',
      "    MESSAGE 'no authorisation' TYPE 'E'.",
      '  ENDIF.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.nodes.filter((n) => n.kind === 'gateway')).toHaveLength(1);
    expect(skeleton.nodes.filter((n) => n.kind === 'error-boundary')).toHaveLength(0);
  });

  test('the fold reads the graph the walk left, never its own result', () => {
    // `check_authority` of Z_MM_PO_APPROVAL, in miniature: a `SELECT` with its
    // own `IF sy-subrc`, and an `AUTHORITY-CHECK` with a second one behind it.
    // Folding the first moves the `SELECT`s other arm onto the `SELECT` — and if
    // the pass then read its own result, the authorisation error would hang on
    // that read. It does not: the second `IF` keeps its gateway.
    const source = [
      'REPORT z_two.',
      'START-OF-SELECTION.',
      '  SELECT SINGLE ekgrp FROM eban INTO @DATA(lv_ekgrp) WHERE banfn = @gv_banfn.',
      '  IF sy-subrc <> 0.',
      "    MESSAGE 'requisition not found' TYPE 'E'.",
      '  ENDIF.',
      "  AUTHORITY-CHECK OBJECT 'M_BANF_EKG' ID 'ACTVT' FIELD '02'.",
      '  IF sy-subrc <> 0.',
      "    MESSAGE 'no authorisation' TYPE 'E'.",
      '  ENDIF.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.nodes.filter((n) => n.kind === 'error-boundary'), 'the read reports itself').toHaveLength(1);
    expect(skeleton.nodes.filter((n) => n.kind === 'gateway'), 'the authorisation check does not').toHaveLength(1);
  });
});

/* ================================================================== *
 * Roadmap 2.16 — lanes: who acts
 * ================================================================== */

/**
 * A lane is the one element of this product that could say something about
 * **people**, and §8 of the roadmap forbids role lists and role mandates. So
 * every assertion here is about the same two things: a lane exists only where
 * the code proves an actor, and its name is a token the source itself contains.
 *
 * The reference holding of 1.246 SAP diagrams has 3.711 lanes, median 2 per
 * diagram, 71 % of them with at least two. Our maps had **none** until this
 * step. What follows is measured against the eight programs this product ships,
 * not against a snippet written to suit the rule.
 */
test.describe('roadmap 2.16 — lanes', () => {
  /** Every lane, over the eight shipped programs, with the source it came from. */
  const lanesOfShipped = () => SHIPPED.map(([file]) => ({
    file,
    source: read(file),
    lanes: skeletonOf(file).lanes,
  }));

  test('ZLEGACY carries exactly two lanes, both anchored: the run and the checker', () => {
    // The number 2.16 names. Four kinds of evidence are in this program —
    // AUTHORITY-CHECK (L197/L205), IN UPDATE TASK (L509), an ALV display (L616)
    // and a DESTINATION (L401) — and they make two lanes: the destination is a
    // collapsed pool and not a lane, the two authority checks name one and the
    // same object, and the program's own steps are one run however many things
    // that run does.
    const skeleton = skeletonOf(LEGACY);
    expect(skeleton.lanes).toHaveLength(2);
    const [run, checker] = skeleton.lanes;
    expect(run.kind).toBe('system');
    // Roadmap 3.0.7: the run lane carries the role, not the token that proved
    // it (was 'UPDATE TASK'); the token stays in the lane's evidence.
    expect(run.name).toBe('System');
    expect(run.evidence[0].token).toBe('UPDATE TASK');
    expect(run.anchor.lineStart).toBe(509);
    expect(run.nodeIds).toHaveLength(skeleton.nodes.length);
    expect(checker.kind).toBe('authority');
    expect(checker.name).toBe('V_VBAK_VKO');
    expect(checker.anchor.lineStart).toBe(197);
    // Two checks on one object are one actor.
    expect(checker.evidence.map((e) => e.anchor.lineStart)).toEqual([197, 205]);
    // §5.8: "checker (outside the program)". The checker runs no statement
    // of this program, so the lane holds no flow node — and claiming otherwise
    // would be a sentence the source does not contain.
    expect(checker.nodeIds).toEqual([]);
    for (const lane of skeleton.lanes) {
      expect(lane.anchor, `${lane.name} has a line anchor`).toBeTruthy();
      expect(lane.status).toBe('reconstructed');
    }
  });

  test('a program with no evidence has exactly one lane, named after itself', () => {
    // Five of the eight shipped programs prove nothing about who acts. Each of
    // them gets one lane, and its name is the program's own name out of the
    // `REPORT` statement — a token of the source, never a job title.
    //
    // Four until 2.14: `Z_ORDER_INTEGRITY_CHECK` drew no node at all, so it had
    // no actor either. It now begins at the `FORM` nothing performs, and it
    // still proves nothing about who acts — one lane, no evidence.
    const bare = lanesOfShipped().filter(({ lanes }) => lanes.every((l) => l.kind === 'program'));
    const withNodes = bare.filter(({ lanes }) => lanes.length > 0);
    expect(withNodes.length, 'five programs prove nothing about who acts').toBe(5);
    for (const { file, lanes } of withNodes) {
      expect(lanes, `${file} has exactly one lane`).toHaveLength(1);
      expect(lanes[0].evidence, `${file} has no evidence`).toEqual([]);
      expect(lanes[0].name.length, `${file}'s lane is named`).toBeGreaterThan(0);
    }
    const opened = skeletonOf('Z_ORDER_INTEGRITY_CHECK.txt');
    expect(opened.lanes).toHaveLength(1);
    expect(opened.lanes[0].kind).toBe('program');
    expect(opened.lanes[0].evidence).toEqual([]);
  });

  test('no lane exists without a line anchor, and never more lanes than distinct evidence', () => {
    for (const [file] of SHIPPED) {
      const skeleton = skeletonOf(file);
      for (const lane of skeleton.lanes) {
        expect(lane.anchor, `${file} ${lane.name} is anchored`).toBeTruthy();
        expect(lane.anchor.lineStart, `${file} ${lane.name} has a real line`).toBeGreaterThan(0);
      }
      // "Lane-Zahl = Zahl verschiedener Beweise, nie mehr". Exactly: one lane
      // for the run, which exists wherever there is a process at all, and
      // beyond it one lane per **distinct** `AUTHORITY-CHECK` object and
      // nothing else. Human and system evidence names the run rather than
      // multiplying it, which is why the 1.000-line example has two lanes and
      // not four.
      const objects = new Set(
        skeleton.laneEvidence.filter((e) => e.kind === 'authority').map((e) => e.token),
      );
      const expected = skeleton.nodes.length ? Math.min(1 + objects.size, MAX_LANES) : 0;
      expect(skeleton.lanes.length, `${file}: ${objects.size} distinct authority objects`).toBe(expected);
      for (const lane of skeleton.lanes.slice(1)) {
        expect(lane.evidence.length, `${file} ${lane.name} rests on evidence`).toBeGreaterThan(0);
      }
    }
  });

  test('no lane name contains a token the source does not contain', () => {
    // The whole of §8 in one assertion. A lane is where a role list would creep
    // in, and `tests/process-naming.spec.ts` ("CFO is rejected") holds for a
    // deterministic lane too — so the test is not "is this word on a blacklist"
    // but "is this word in the file".
    //
    // Roadmap 3.0.7 (MM case review, decision Sonny): the run
    // lane is named for its role, `User` or `System` — the two roles BPMN
    // knows, never a job title — and the token that proved it moves to its
    // evidence. So for a run lane the evidence tokens are what must be in the
    // file, and the name is exactly one of the two roles.
    for (const { file, source, lanes } of lanesOfShipped()) {
      const haystack = source.toUpperCase();
      for (const lane of lanes) {
        const isRun = lane.kind === 'human' || lane.kind === 'system';
        if (isRun) expect(lane.name, `${file}: run lane`).toBe(lane.kind === 'human' ? 'User' : 'System');
        const tokens = isRun ? lane.evidence.flatMap((e) => e.token.split(/\s+/)) : lane.name.split(/\s+/);
        for (const token of tokens.filter(Boolean)) {
          expect(
            haystack.includes(token.toUpperCase()),
            `${file}: "${token}" of lane "${lane.name}" is in the source`,
          ).toBe(true);
        }
      }
    }
  });

  test('evidence in code no entry point reaches opens no lane', () => {
    // `legacy_call_screen_example` holds the one `CALL SCREEN` of the
    // 1.000-line example, and no `PERFORM` names it: the skeleton lists the
    // routine under "not reached". 2.16 says such a piece of evidence does not
    // count, and the walk is what makes that true — the statement is never
    // passed, so it never reaches the evidence list at all.
    const skeleton = skeletonOf(LEGACY);
    expect(skeleton.notDrawn.unreached.map((r) => r.name)).toContain('LEGACY_CALL_SCREEN_EXAMPLE');
    expect(skeleton.laneEvidence.map((e) => e.anchor.lineStart)).not.toContain(670);
    expect(skeleton.lanes.flatMap((l) => l.evidence.map((e) => e.token))).not.toContain('SCREEN 9000');

    // And the counter-proof, so the assertion above is not green for the wrong
    // reason: the same statement in code an entry point does reach opens a lane.
    const reached = buildProcessSkeleton([
      'REPORT zreach.',
      'START-OF-SELECTION.',
      '  PERFORM show.',
      'FORM show.',
      '  CALL SCREEN 9000.',
      'ENDFORM.',
    ].join('\n'));
    // 3.0.7: the lane is named for the role; the token is its evidence.
    expect(reached.lanes.map((l) => l.name)).toContain('User');
    expect(reached.lanes[0].evidence.map((e) => e.token)).toContain('SCREEN 9000');
    expect(reached.lanes[0].kind).toBe('human');
  });

  test('a DESTINATION is evidence and stays a pool, never a lane', () => {
    // §5.8 draws another system as a collapsed pool with a message flow, and
    // `lib/bpmn/model.ts` has done that since 2.6. 2.16 records the evidence so
    // the reason is visible, and opens no lane for it.
    const skeleton = skeletonOf(LEGACY);
    const foreign = skeleton.laneEvidence.filter((e) => e.kind === 'foreign-system');
    expect(foreign).toHaveLength(1);
    expect(foreign[0].anchor.lineStart).toBe(401);
    expect(skeleton.lanes.map((l) => l.name)).not.toContain(foreign[0].token);
  });

  test('one lane per distinct authority object, not one per check', () => {
    const source = [
      'REPORT zauth.',
      'START-OF-SELECTION.',
      "  AUTHORITY-CHECK OBJECT 'V_VBAK_VKO' ID 'ACTVT' FIELD '03'.",
      "  AUTHORITY-CHECK OBJECT 'V_VBAK_VKO' ID 'ACTVT' FIELD '02'.",
      "  AUTHORITY-CHECK OBJECT 'M_BANF_EKG' ID 'ACTVT' FIELD '02'.",
      '  WRITE / 1.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    const authority = skeleton.lanes.filter((l) => l.kind === 'authority');
    expect(authority.map((l) => l.name)).toEqual(['V_VBAK_VKO', 'M_BANF_EKG']);
    expect(authority[0].evidence).toHaveLength(2);
    expect(skeleton.laneEvidence.filter((e) => e.kind === 'authority')).toHaveLength(3);
  });

  test('the upper bound holds, and what it leaves out stays visible', () => {
    // "mit Obergrenze" (2.16). A source with more distinct authority objects
    // than `MAX_LANES` gets `MAX_LANES` lanes and not one more — and the
    // evidence it did not draw a lane for is still in `laneEvidence`, so
    // "not drawn" is visible rather than silent.
    const checks = Array.from({ length: MAX_LANES + 8 }, (_, i) =>
      `  AUTHORITY-CHECK OBJECT 'Z_OBJ_${i}' ID 'ACTVT' FIELD '02'.`);
    const skeleton = buildProcessSkeleton([
      'REPORT zmany.',
      'START-OF-SELECTION.',
      ...checks,
      '  WRITE / 1.',
    ].join('\n'));
    expect(skeleton.lanes).toHaveLength(MAX_LANES);
    expect(skeleton.laneEvidence.filter((e) => e.kind === 'authority')).toHaveLength(MAX_LANES + 8);
  });

  test('the lane changes nothing about the graph — 2.15 and the CC-055 argument hold', () => {
    // The warning this step was given: in `Z_MM_PO_APPROVAL/check_authority`
    // the only graph predecessor of the second `IF sy-subrc <> 0.` is the
    // `SELECT … FROM eban` of the *first* check. `AUTHORITY-CHECK` is lane
    // evidence now, with a name and an anchor — and it still draws no node, so
    // nothing can fold onto that read and claim the authorisation failed there.
    const skeleton = skeletonOf(PO);
    const authorityBranch = skeleton.nodes.find((n) => n.anchor?.lineStart === 111);
    expect(authorityBranch?.kind, 'the branch behind AUTHORITY-CHECK is still a gateway').toBe('gateway');
    const eban = skeleton.nodes.find((n) => n.kind === 'read' && n.label === 'EBAN');
    const hangingOnEban = skeleton.nodes.filter(
      (n) => n.kind === 'error-boundary' && n.detail?.attachedTo === eban?.id,
    );
    expect(
      hangingOnEban.map((n) => n.anchor?.lineStart),
      'nothing folded the authority check onto the read',
    ).not.toContain(111);
    // And no node was added anywhere: the counts are the ones 2.15 left behind.
    // 110 → 124 with ADR-054 — nine plane starts and five early ends, none of
    // them a lane's doing. 124 → 129 with engine 3.1.0: four flag steps and the
    // plane start of `REQUEST_APPROVAL` (see `SHIPPED_310`), none of them a lane's
    // doing either; a run signed before 3.1.0 keeps 124.
    expect(skeletonOf(PO, BEFORE_310).nodes).toHaveLength(124);
    expect(skeleton.nodes).toHaveLength(129);
    // 105 → 114 with 2.17 (b) — nine loop-body regions, each with an end event.
    // `Z_MM_PO_APPROVAL` has no `LOOP AT` at all and is untouched, which is what
    // makes it the right program for this assertion. 114 → 124 with ADR-054.
    // 124 → 143 with engine 3.1.0: nine loop-level starts, seven helper calls and
    // three flag steps (`SHIPPED_310`).
    expect(skeletonOf(LEGACY, BEFORE_310).nodes).toHaveLength(124);
    expect(skeletonOf(LEGACY).nodes).toHaveLength(143);
  });
});

test.describe('roadmap 2.17 — DESIGN.md §5.8 and the code in agreement', () => {
  /* ---------------- (a) the parallel gateway ---------------- */

  /**
   * The parallel probe. Two asynchronous calls, a callback that receives the
   * result, and a `WAIT UNTIL` that holds the caller for both.
   */
  const PARALLEL = [
    'REPORT z_parallel.',
    'DATA gv_done TYPE i.',
    'START-OF-SELECTION.',
    "  CALL FUNCTION 'Z_CC_PRICE' STARTING NEW TASK 'T1'",
    '    PERFORMING on_end ON END OF TASK.',
    "  CALL FUNCTION 'Z_CC_STOCK' STARTING NEW TASK 'T2'",
    '    PERFORMING on_end ON END OF TASK.',
    '  WAIT UNTIL gv_done >= 2.',
    "  WRITE / 'both back'.",
    'FORM on_end USING p_task TYPE clike.',
    "  RECEIVE RESULTS FROM FUNCTION 'Z_CC_PRICE'.",
    '  gv_done = gv_done + 1.',
    'ENDFORM.',
  ].join('\n');

  const forks = (s: ProcessSkeleton) =>
    s.nodes.filter((n) => n.kind === 'parallel-gateway' && n.detail?.direction === 'diverging');
  const joins = (s: ProcessSkeleton) =>
    s.nodes.filter((n) => n.kind === 'parallel-gateway' && n.detail?.direction === 'converging');

  test('two STARTING NEW TASK and a WAIT UNTIL: one fork, one join, two parallel service tasks', () => {
    const skeleton = buildProcessSkeleton(PARALLEL);
    expect(forks(skeleton)).toHaveLength(1);
    expect(joins(skeleton)).toHaveLength(1);

    const fork = forks(skeleton)[0];
    const join = joins(skeleton)[0];
    // Rule 6: three words that stand in the source, and the `WAIT` statement as
    // the source writes it. Rule 1: both anchored, the fork at the `STARTING`
    // token of the first call, which is the evidence it is drawn from.
    expect(fork.label).toBe('STARTING NEW TASK');
    expect(fork.anchor?.lineStart).toBe(4);
    expect(fork.anchor?.tokenOffset).toBe(3);
    expect(join.label).toBe('WAIT UNTIL gv_done >= 2');
    expect(join.anchor?.lineStart).toBe(8);

    // Two branches, each exactly one asynchronous call, and both join again.
    const branches = skeleton.edges.filter((e) => e.from === fork.id);
    expect(branches).toHaveLength(2);
    const tasks = branches.map((e) => skeleton.nodes.find((n) => n.id === e.to)!);
    expect(tasks.map((t) => t.kind)).toEqual(['service-task', 'service-task']);
    expect(tasks.map((t) => t.label)).toEqual(['Z_CC_PRICE', 'Z_CC_STOCK']);
    for (const task of tasks) expect(task.detail?.startingNewTask).toBe(true);
    expect(skeleton.edges.filter((e) => e.to === join.id).map((e) => e.from).sort())
      .toEqual(tasks.map((t) => t.id).sort());

    // A parallel gateway never carries a condition — it is not a decision.
    for (const edge of skeleton.edges.filter((e) => e.from === fork.id || e.from === join.id)) {
      expect(edge.condition).toBe('');
    }
  });

  test('without WAIT UNTIL there is a fork and no join — the source writes one half', () => {
    // `DESIGN.md` §5.8 and the reference holding both allow it: of 172 diagrams
    // with parallelism, 91 carry only one of the two halves. Without the wait
    // the caller does not wait, so a join would be a sentence the code does not
    // make. The `RECEIVE RESULTS` in the callback is what still proves the fork.
    const skeleton = buildProcessSkeleton(PARALLEL.replace('  WAIT UNTIL gv_done >= 2.' + '\n', ''));
    expect(forks(skeleton)).toHaveLength(1);
    expect(joins(skeleton)).toHaveLength(0);
    const fork = forks(skeleton)[0];
    // Two task branches **and** the caller's own branch: the fork is what runs
    // concurrently, and without a wait the caller is one of the concurrent
    // paths. QA finding 3ef9d0de98ec (HIGH): before the fix the `WRITE` hung on
    // the two task exits, which draws "the caller waited" — the one sentence
    // this source refuses to write.
    expect(skeleton.edges.filter((e) => e.from === fork.id)).toHaveLength(3);
  });

  test('a fork without a join does not carry the caller on: the WRITE hangs on the fork', () => {
    // The defect this replaces was structural, not cosmetic: `walkParallel`
    // returned the **branch** exits when there was no join, so the walker hung
    // the caller's next statement on the asynchronous tasks. Same class as
    // CC-055 at 2.15 — a sentence the source does not contain.
    const skeleton = buildProcessSkeleton(PARALLEL.replace('  WAIT UNTIL gv_done >= 2.' + '\n', ''));
    const fork = forks(skeleton)[0];
    const write = skeleton.nodes.find((n) => n.kind === 'output')!;
    const tasks = skeleton.nodes.filter((n) => n.detail?.startingNewTask === true);
    expect(tasks).toHaveLength(2);

    const intoWrite = skeleton.edges.filter((e) => e.to === write.id);
    expect(intoWrite.map((e) => e.from)).toEqual([fork.id]);
    for (const task of tasks) {
      expect(skeleton.edges.some((e) => e.from === task.id)).toBe(false);
    }

    // And the reader is told, rather than left to read the missing edge.
    const note = skeleton.notes.find((n) => n.reason === 'fork-without-join');
    expect(note).toBeTruthy();
    expect(note!.lineStart).toBe(4);

    // The wait puts it back: with `WAIT UNTIL` the write does hang on the join.
    const waited = buildProcessSkeleton(PARALLEL);
    const join = joins(waited)[0];
    const waitedWrite = waited.nodes.find((n) => n.kind === 'output')!;
    expect(waited.edges.filter((e) => e.to === waitedWrite.id).map((e) => e.from)).toEqual([join.id]);
    expect(waited.notes.some((n) => n.reason === 'fork-without-join')).toBe(false);
  });

  test('one STARTING NEW TASK stays a service task, and two without a proof stay two', () => {
    const single = buildProcessSkeleton([
      'REPORT z_single.',
      'START-OF-SELECTION.',
      "  CALL FUNCTION 'Z_CC_PRICE' STARTING NEW TASK 'T1'",
      '    PERFORMING on_end ON END OF TASK.',
      "  WRITE / 'started'.",
      'FORM on_end USING p_task TYPE clike.',
      "  RECEIVE RESULTS FROM FUNCTION 'Z_CC_PRICE'.",
      'ENDFORM.',
    ].join('\n'));
    expect(single.nodes.filter((n) => n.kind === 'parallel-gateway')).toHaveLength(0);
    // The starting call is one service task; since ADR-066's residual rules the
    // callback's RECEIVE RESULTS is a service task of its own, in the callback.
    expect(single.nodes.filter((n) => n.kind === 'service-task' && n.detail?.startingNewTask)).toHaveLength(1);
    expect(single.nodes.filter((n) => n.kind === 'service-task' && n.detail?.receivesResults)
      .map((n) => n.container)).toEqual(['on_end']);

    // Two calls, but nothing in the source waits for them and no callback takes
    // a result: §5.8 draws a parallel gateway *only* where the code proves
    // parallelism, and "two tasks were started" is not that proof.
    const unproven = buildProcessSkeleton([
      'REPORT z_noproof.',
      'START-OF-SELECTION.',
      "  CALL FUNCTION 'Z_CC_PRICE' STARTING NEW TASK 'T1'.",
      "  CALL FUNCTION 'Z_CC_STOCK' STARTING NEW TASK 'T2'.",
      "  WRITE / 'started'.",
    ].join('\n'));
    expect(unproven.nodes.filter((n) => n.kind === 'parallel-gateway')).toHaveLength(0);
    expect(unproven.nodes.filter((n) => n.kind === 'service-task')).toHaveLength(2);
  });

  test('a step between the two calls means no fork — the branch would be invented', () => {
    // Which branch would the `UPDATE` belong to? Neither: it runs on the
    // caller's own line. Picking one would be a sentence the source does not
    // write, so the calls stay two service tasks in a row, each anchored.
    const skeleton = buildProcessSkeleton([
      'REPORT z_between.',
      'DATA gv_done TYPE i.',
      'START-OF-SELECTION.',
      "  CALL FUNCTION 'Z_CC_PRICE' STARTING NEW TASK 'T1'",
      '    PERFORMING on_end ON END OF TASK.',
      '  UPDATE vbak SET loekz = 1.',
      "  CALL FUNCTION 'Z_CC_STOCK' STARTING NEW TASK 'T2'",
      '    PERFORMING on_end ON END OF TASK.',
      '  WAIT UNTIL gv_done >= 2.',
      'FORM on_end USING p_task TYPE clike.',
      "  RECEIVE RESULTS FROM FUNCTION 'Z_CC_PRICE'.",
      'ENDFORM.',
    ].join('\n'));
    expect(skeleton.nodes.filter((n) => n.kind === 'parallel-gateway')).toHaveLength(0);
    expect(skeleton.nodes.filter((n) => n.kind === 'service-task' && n.detail?.startingNewTask)).toHaveLength(2);
    expect(skeleton.nodes.filter((n) => n.kind === 'service-task' && !n.detail?.startingNewTask)
      .map((n) => [n.container, n.detail?.receivesResults])).toEqual([['on_end', true]]);
    expect(skeleton.nodes.filter((n) => n.kind === 'write')).toHaveLength(1);
  });

  /* ---------------- (b) LOOP AT as a multi-instance activity ---------------- */

  const body = (head: string, ...lines: string[]) => buildProcessSkeleton(
    ['REPORT z_loop.', 'START-OF-SELECTION.', `  ${head}`, ...lines.map((l) => `    ${l}`), '  ENDLOOP.'].join('\n'),
  );

  test('a LOOP AT whose body stays inside it is one multi-instance activity', () => {
    const skeleton = body('LOOP AT gt_orders INTO ls_order.', 'UPDATE vbak SET loekz = 1.');
    const loop = skeleton.nodes.find((n) => n.kind === 'loop')!;
    expect(loop.detail?.multiInstance).toBe(true);
    expect(loop.detail?.isSequential).toBe(true);
    expect(loop.detail?.over).toBe('GT_ORDERS');
    // The body is a region — the marker sits on the element that contains it.
    const region = skeleton.regions.find((r) => r.key === loop.expandsTo)!;
    expect(region.multiInstance).toBe(true);
    expect(region.kind).toBe('sub-process');
    // Engine 3.1.0 (022c9a3a): the level also begins at a start event of its own, on its `LOOP` line.
    expect(skeleton.nodes.filter((n) => n.region === region.key).map((n) => n.kind).sort())
      .toEqual(['end', 'start', 'write']);
    expect(skeleton.nodes.find((n) => n.region === region.key && n.kind === 'start')?.anchor?.lineStart).toBe(3);
    // A run signed before 3.1.0 keeps the level it had: the body and its end.
    const signedBefore = buildProcessSkeleton(
      ['REPORT z_loop.', 'START-OF-SELECTION.', '  LOOP AT gt_orders INTO ls_order.', '    UPDATE vbak SET loekz = 1.', '  ENDLOOP.'].join('\n'),
      { engineVersion: BEFORE_310 },
    );
    const regionBefore = signedBefore.regions.find((r) => r.multiInstance)!;
    expect(signedBefore.nodes.filter((n) => n.region === regionBefore.key).map((n) => n.kind).sort())
      .toEqual(['end', 'write']);
    // And no cycle: nothing flows back into the loop element.
    expect(skeleton.edges.filter((e) => e.to === loop.id && e.kind === 'loop-back')).toHaveLength(0);
  });

  test('a body that leaves the block stays a cycle — the exception keeps its argument', () => {
    // `lib/bpmn/model.ts` decision 2 refused the marker for every loop on this
    // argument: a sequence flow cannot leave a sub-process boundary. 2.17 keeps
    // the argument exactly where it holds.
    const leaves: Array<[string, string]> = [
      ['EXIT', 'EXIT.'],
      ['CHECK', 'CHECK ls_order-netwr > 100.'],
      ['RETURN', 'RETURN.'],
      ['an error MESSAGE', 'MESSAGE e001(zz).'],
    ];
    for (const [name, statement] of leaves) {
      const skeleton = body('LOOP AT gt_orders INTO ls_order.', 'UPDATE vbak SET loekz = 1.', statement);
      const loop = skeleton.nodes.find((n) => n.kind === 'loop')!;
      expect(loop.detail?.multiInstance, `${name} leaves the block`).toBeUndefined();
      expect(loop.expandsTo, `${name} opens no plane`).toBeUndefined();
      // No plane means the body stays where it was: beside the loop, in the
      // region of the entry, which is what makes the loop a cycle rather than a
      // container.
      expect(skeleton.nodes.find((n) => n.kind === 'write')?.region, name).toBe(loop.region);
      expect(skeleton.regions.some((r) => r.multiInstance), name).toBe(false);
    }

    // And the cycle is really drawn where a path comes back. `EXIT` as the last
    // statement of the body is the one that does not: it breaks past the loop,
    // so there is nothing left to flow back — the loop is still a gateway, and
    // saying otherwise would be pinning a shape the source does not have.
    const withCheck = body('LOOP AT gt_orders INTO ls_order.', 'UPDATE vbak SET loekz = 1.', 'CHECK ls_order-netwr > 100.');
    const checkLoop = withCheck.nodes.find((n) => n.kind === 'loop')!;
    expect(withCheck.edges.some((e) => e.to === checkLoop.id && e.kind === 'loop-back')).toBe(true);
  });

  test('DO and WHILE stay cycles, and an EXIT in a nested loop leaves that one', () => {
    for (const head of ['DO 5 TIMES.', 'WHILE lv_done = abap_false.']) {
      const close = head.startsWith('DO') ? 'ENDDO.' : 'ENDWHILE.';
      const skeleton = buildProcessSkeleton(
        ['REPORT z.', 'START-OF-SELECTION.', `  ${head}`, '    UPDATE vbak SET loekz = 1.', `  ${close}`].join('\n'),
      );
      const loop = skeleton.nodes.find((n) => n.kind === 'loop')!;
      expect(loop.detail?.loopKind, head).toBe('standard');
      expect(loop.detail?.multiInstance, head).toBeUndefined();
    }

    // `EXIT` acts on the innermost enclosing loop. The `DO` is the one it
    // leaves; the `LOOP AT` around it never sees it.
    const nested = buildProcessSkeleton([
      'REPORT z.', 'START-OF-SELECTION.',
      '  LOOP AT gt_orders INTO ls_order.',
      '    DO 3 TIMES.', '      EXIT.', '    ENDDO.',
      '    UPDATE vbak SET loekz = 1.',
      '  ENDLOOP.',
    ].join('\n'));
    const outer = nested.nodes.find((n) => n.kind === 'loop' && n.label === 'gt_orders')!;
    const inner = nested.nodes.find((n) => n.kind === 'loop' && n.label === 'DO')!;
    expect(outer.detail?.multiInstance).toBe(true);
    expect(inner.detail?.multiInstance).toBeUndefined();
  });

  test('a LOOP AT whose body draws nothing is one activity, not a plane with an end event alone', () => {
    // §5.8 gives a calculation no element, so the region would hold an end event
    // and nothing that reaches it. The other half of the same row answers it:
    // *an activity* with the marker.
    const skeleton = body('LOOP AT gt_orders INTO ls_order.', 'lv_sum = lv_sum + ls_order-netwr.');
    const loop = skeleton.nodes.find((n) => n.kind === 'loop')!;
    expect(loop.detail?.multiInstance).toBe(true);
    expect(loop.expandsTo).toBeUndefined();
    expect(skeleton.regions.filter((r) => r.multiInstance)).toHaveLength(0);
    // Every node still has a way in, which is what the empty region broke.
    const entries = new Set(skeleton.regions.map((r) => r.entryNodeId));
    for (const node of skeleton.nodes) {
      if (skeleton.edges.some((e) => e.to === node.id)) continue;
      expect(entries.has(node.id), `${node.kind} ${node.label} has no incoming flow`).toBe(true);
    }
  });

  test('the 1.000-line example: all eleven loops are markers, and nine of them open a plane', () => {
    const skeleton = skeletonOf(LEGACY);
    const loops = skeleton.nodes.filter((n) => n.kind === 'loop');
    expect(loops).toHaveLength(11);
    expect(loops.filter((n) => n.detail?.multiInstance)).toHaveLength(11);
    // Measured, not assumed: not one loop of this program leaves its block, and
    // two of them do nothing a BPMN element stands for.
    expect(loops.filter((n) => n.expandsTo)).toHaveLength(9);
    expect(skeleton.edges.filter((e) => e.kind === 'loop-back')).toHaveLength(0);
    // §5.8's right-hand column, per line: je Auftrag (L423), je Position
    // (L320), je Kunde (L287).
    for (const line of [423, 320, 287]) {
      expect(loops.find((n) => n.anchor?.lineStart === line)?.detail?.multiInstance,
        `L${line}`).toBe(true);
    }
  });

  test('a routine built around a LOOP AT is a phase, not one box', () => {
    // The body moved one plane in, so the routine around it counts two elements
    // where it counted twelve. §5.8 collapses a routine that *is* one step; one
    // that repeats a step per row is not one.
    const skeleton = skeletonOf(LEGACY);
    const callSite = (name: string) =>
      skeleton.nodes.find((n) => n.label === name && n.expandsTo === `form:${name}`);
    for (const name of ['SELECT_ITEMS', 'PERSIST_RUN_LOG', 'CALCULATE_RISK_SCORES']) {
      expect(callSite(name)?.collapsed, name).toBe(false);
    }
    expect(callSite('SELECT_ITEMS')?.kind).toBe('sub-process');
    expect(callSite('PERSIST_RUN_LOG')?.kind).toBe('sub-process');
    // A decision table stays a decision table — only its collapsing changed.
    expect(callSite('CALCULATE_RISK_SCORES')?.kind).toBe('business-rule-task');
  });
});


/* ================================================================== *
 * Roadmap 2.14 — "choose the entry point" (CR-08)
 *
 * On 18.09.2026 nine of the corpus sources ended with `no-entry-point`
 * and zero nodes: a class method, a module pool, a BAdI implementation,
 * a RAP handler and a bare `FORM`. Zero nodes is not a careful answer.
 *
 * Every test here is about one sentence: *where does this process
 * begin?* — and about the two ways of getting that wrong. Inventing a
 * beginning the source does not write is one. Refusing to name one the
 * source does write is the other.
 * ================================================================== */

test.describe('roadmap 2.14 — where the process begins', () => {
  const starts = (s: ProcessSkeleton) => s.nodes.filter((n) => n.kind === 'start');
  const reasons = (s: ProcessSkeleton) => s.notes.map((n) => n.reason);

  /* ---------------- FUNCTION is not a report (§16 V5) ---------------- */

  test('a FUNCTION opens a start event with its own name, never START-OF-SELECTION', () => {
    const skeleton = buildProcessSkeleton([
      'FUNCTION z_cc_route_get.',
      '  SELECT SINGLE land1 FROM kna1 INTO @DATA(lv_land) WHERE kunnr = @iv_kunnr.',
      '  ev_land = lv_land.',
      'ENDFUNCTION.',
    ].join('\n'));

    expect(starts(skeleton)).toHaveLength(1);
    const start = starts(skeleton)[0];
    // §16 V5, verbatim: the name of the function, and `implicit = false`.
    expect(start.label).toBe('z_cc_route_get');
    expect(start.detail?.implicit).toBe(false);
    expect(start.detail?.origin).toBe('function');
    expect(start.anchor?.lineStart).toBe(1);
    expect(skeleton.entries).toEqual(['entry:z_cc_route_get@1']);
    // The body used to be swallowed by the implicit event of a report, which
    // put `START-OF-SELECTION` on a function group.
    expect(skeleton.nodes.some((n) => n.label === 'START-OF-SELECTION')).toBe(false);
    expect(reasons(skeleton)).not.toContain('no-entry-point');
    // And the function's own end, at `ENDFUNCTION`.
    expect(skeleton.nodes.find((n) => n.kind === 'end')?.anchor?.lineStart).toBe(4);
  });

  test('two function modules in one file are two beginnings, not one and an orphan', () => {
    // No rank is invented between equals. The source writes two function
    // modules; picking one of them as *the* beginning would be a sentence it
    // does not contain, and the other half of the file would silently vanish.
    const skeleton = buildProcessSkeleton([
      'FUNCTION z_cc_read.',
      '  SELECT SINGLE land1 FROM kna1 INTO @DATA(l1) WHERE kunnr = @iv_kunnr.',
      'ENDFUNCTION.',
      'FUNCTION z_cc_write.',
      '  UPDATE kna1 SET land1 = @iv_land WHERE kunnr = @iv_kunnr.',
      'ENDFUNCTION.',
    ].join('\n'));
    expect(starts(skeleton).map((n) => [n.label, n.anchor?.lineStart]))
      .toEqual([['z_cc_read', 1], ['z_cc_write', 4]]);
    expect(skeleton.nodes.some((n) => n.kind === 'read')).toBe(true);
    expect(skeleton.nodes.some((n) => n.kind === 'write')).toBe(true);
  });

  /* ---------------- a method (§16 V5) ---------------- */

  test('a public method of a global class is a start event, a private one is not', () => {
    const source = (section: string) => [
      'CLASS zcl_cc_route DEFINITION PUBLIC FINAL CREATE PUBLIC.',
      `  ${section} SECTION.`,
      '    METHODS determine IMPORTING iv_amount TYPE p RETURNING VALUE(rv) TYPE string.',
      'ENDCLASS.',
      'CLASS zcl_cc_route IMPLEMENTATION.',
      '  METHOD determine.',
      "    UPDATE zsd_route SET amount = @iv_amount.",
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n');

    const open = buildProcessSkeleton(source('PUBLIC'));
    expect(starts(open).map((n) => [n.label, n.anchor?.lineStart])).toEqual([['determine', 6]]);
    expect(starts(open)[0].detail?.origin).toBe('method');
    expect(starts(open)[0].detail?.trigger).toBe('public');
    expect(reasons(open)).not.toContain('no-entry-point');

    // A private method is callable from nowhere outside the class, and nothing
    // else in this source says where it begins. That is the honest "no".
    const shut = buildProcessSkeleton(source('PRIVATE'));
    expect(starts(shut)).toHaveLength(0);
    expect(reasons(shut)).toContain('no-entry-point');
  });

  test('PUBLIC SECTION in a LOCAL class is not an entry — local is not callable from outside', () => {
    // The defect this catches is a claim, not a miss: `CLASS lcl_x DEFINITION`
    // is visible inside the program only, so `PUBLIC SECTION` there says
    // nothing about the world outside the file.
    const skeleton = buildProcessSkeleton([
      'REPORT z_local.',
      'CLASS lcl_helper DEFINITION.',
      '  PUBLIC SECTION.',
      '    METHODS run.',
      'ENDCLASS.',
      'CLASS lcl_helper IMPLEMENTATION.',
      '  METHOD run.',
      '    UPDATE zsd_log SET x = 1.',
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n'));
    expect(starts(skeleton)).toHaveLength(0);
    expect(reasons(skeleton)).toContain('no-entry-point');
  });

  test('a method implemented through an interface is an entry; the interface alone is not', () => {
    const implementation = buildProcessSkeleton([
      'CLASS zcl_cc_route_impl DEFINITION PUBLIC FINAL CREATE PUBLIC.',
      '  PUBLIC SECTION.',
      '    INTERFACES zif_cc_route.',
      'ENDCLASS.',
      'CLASS zcl_cc_route_impl IMPLEMENTATION.',
      '  METHOD zif_cc_route~determine.',
      '    IF iv_amount > 10000.',
      "      UPDATE zsd_route SET route = 'MANAGER'.",
      '    ENDIF.',
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n'));
    expect(starts(implementation).map((n) => n.label)).toEqual(['zif_cc_route~determine']);
    expect(starts(implementation)[0].detail?.trigger).toBe('interface');
  });

  test('a METHOD intf~name whose class definition is not in the source is an entry (§5.8 "BAdI-Methode")', () => {
    // §5.8, Startereignis: "Einstieg: … BAdI-Methode …". The tilde stands in
    // the implementation and says the method is an interface component —
    // public wherever it is implemented. Written for this test.
    const withClass = buildProcessSkeleton([
      'CLASS zcl_im_order_check IMPLEMENTATION.', //                          1
      '  METHOD zif_ex_order_check~before_save.', //                          2
      "    CHECK is_order-auart = 'ZOR'.", //                                 3
      "    UPDATE zsd_order_log SET checked = 'X' WHERE vbeln = @is_order-vbeln.", // 4
      '  ENDMETHOD.', //                                                      5
      '  METHOD format_text.', //                                             6
      '    rv_text = iv_text.', //                                            7
      '  ENDMETHOD.', //                                                      8
      'ENDCLASS.', //                                                         9
    ].join('\n'));
    expect(starts(withClass).map((n) => [n.label, n.anchor?.lineStart, n.detail?.origin, n.detail?.trigger]))
      .toEqual([['zif_ex_order_check~before_save', 2, 'method', 'interface']]);
    expect(withClass.nodes.some((n) => n.kind === 'write' && n.anchor?.lineStart === 4)).toBe(true);
    expect(withClass.nodes.find((n) => n.kind === 'end')?.anchor?.lineStart).toBe(5);
    // What triggers it is not in the source and is said, not guessed.
    expect(reasons(withClass)).toContain('entry-trigger-not-determined');
    expect(reasons(withClass)).not.toContain('no-entry-point');

    // The method alone, as an excerpt: the same evidence.
    const excerpt = buildProcessSkeleton([
      'METHOD zif_ex_order_check~before_save.',
      "  UPDATE zsd_order_log SET checked = 'X' WHERE vbeln = @is_order-vbeln.",
      'ENDMETHOD.',
    ].join('\n'));
    expect(starts(excerpt).map((n) => [n.label, n.detail?.trigger])).toEqual([['zif_ex_order_check~before_save', 'interface']]);

    // Where the definition **is** here it decides: a local class stays local
    // (2.14, "public does not mean callable from outside").
    const local = buildProcessSkeleton([
      'CLASS lcl_check DEFINITION.',
      '  PUBLIC SECTION.',
      '    INTERFACES lif_check.',
      'ENDCLASS.',
      'CLASS lcl_check IMPLEMENTATION.',
      '  METHOD lif_check~run.',
      "    UPDATE zsd_order_log SET checked = 'X'.",
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n'));
    expect(starts(local)).toHaveLength(0);

    // And a report holds only local classes: an implementation without its
    // definition there is a partial upload, not a BAdI.
    const report = buildProcessSkeleton([
      'REPORT z_partial.',
      'START-OF-SELECTION.',
      "  UPDATE zsd_run SET done = 'X'.",
      'CLASS lcl_check IMPLEMENTATION.',
      '  METHOD lif_check~run.',
      "    UPDATE zsd_order_log SET checked = 'X'.",
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n'));
    expect(starts(report).map((n) => n.label)).toEqual(['START-OF-SELECTION']);
  });

  test('last resort: a method no call reaches, of a class whose definition is not here, begins like an unperformed FORM', () => {
    // §5.8, start event: "a `FORM` that no `PERFORM` reaches" — its
    // caller is outside the source. A method of a class whose definition this
    // upload does not hold, and which no call of the source reaches, has the
    // same caller. Written for this test.
    const excerpt = buildProcessSkeleton([
      'CLASS zcl_freight IMPLEMENTATION.', //                                    1
      '  METHOD get_rate.', //                                                   2
      '    SELECT SINGLE rate FROM zfreight INTO @rv_rate WHERE land1 = @iv_land1.', // 3
      '    log_rate( rv_rate ).', //                                             4
      '  ENDMETHOD.', //                                                         5
      '  METHOD log_rate.', //                                                   6
      '    INSERT zfreight_log FROM @( VALUE #( rate = iv_rate ) ).', //          7
      '  ENDMETHOD.', //                                                         8
      'ENDCLASS.', //                                                            9
    ].join('\n'));
    // `log_rate` is reached by a call, so it is a step of `get_rate`, not a second beginning.
    expect(starts(excerpt).filter((n) => n.detail?.origin).map((n) => [n.label, n.anchor?.lineStart, n.detail?.origin, n.detail?.trigger]))
      .toEqual([['get_rate', 2, 'method', undefined]]);
    expect(starts(excerpt)[0].detail?.triggerNotDetermined).toBe(true);
    expect(reasons(excerpt)).toContain('entry-trigger-not-determined');
    expect(excerpt.nodes.some((n) => n.anchor?.lineStart === 4)).toBe(true);

    // Methods on their own, without any class around them (a controller
    // excerpt): the call on the name reaches the other one.
    // Engine 4 (3.6.0) does not resolve a call on a receiver of unknown type by the method's name: the call stays
    // opaque there (pinned below, `test.fixme`); before it, the name reaches the other method.
    const bare = buildProcessSkeleton(BARE_METHODS, { engineVersion: BEFORE_360 });
    expect(starts(bare).filter((n) => n.detail?.origin).map((n) => [n.label, n.anchor?.lineStart]))
      .toEqual([['onaction_save', 1]]);
    expect(bare.nodes.filter((n) => n.anchor?.lineStart === 2).map((n) => n.kind)).not.toContain('call-opaque');

    // Only the last resort: a report has said where it begins.
    const report = buildProcessSkeleton([
      'REPORT z_partial.',
      'START-OF-SELECTION.',
      "  UPDATE zsd_run SET done = 'X'.",
      'CLASS lcl_calc IMPLEMENTATION.',
      '  METHOD run.',
      "    UPDATE zsd_log SET x = 1.",
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n'));
    expect(starts(report).map((n) => n.label)).toEqual(['START-OF-SELECTION']);
  });

  test('a REDEFINITION of a superclass outside the source is an entry: the superclass calls it', () => {
    // §5.8, Startereignis: a routine the source declares callable from outside
    // (2.14). A redefinition replaces a method the superclass declares, and the
    // superclass's code — not in this source — is its caller. Written for this test.
    const source = (superclass: string) => [
      ...(superclass === 'zcl_order_dpc'
        ? ['CLASS zcl_order_dpc DEFINITION PUBLIC.', '  PROTECTED SECTION.', '    METHODS orders_get_entityset.', 'ENDCLASS.']
        : []),
      'CLASS zcl_order_dpc_ext DEFINITION PUBLIC INHERITING FROM zcl_order_dpc_base CREATE PUBLIC.'
        .replace('zcl_order_dpc_base', superclass),
      '  PUBLIC SECTION.',
      '  PROTECTED SECTION.',
      '    METHODS orders_get_entityset REDEFINITION.',
      'ENDCLASS.',
      'CLASS zcl_order_dpc_ext IMPLEMENTATION.',
      '  METHOD orders_get_entityset.',
      '    SELECT * FROM zorder INTO TABLE @et_entityset UP TO 100 ROWS.',
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n');
    const outside = buildProcessSkeleton(source('zcl_order_dpc_base'));
    expect(starts(outside).map((n) => [n.label, n.anchor?.lineStart, n.detail?.origin, n.detail?.trigger]))
      .toEqual([['orders_get_entityset', 7, 'method', 'REDEFINITION OF ZCL_ORDER_DPC_BASE']]);
    // What triggers the superclass is still not in the source, and is said.
    expect(outside.notes.find((n) => n.reason === 'entry-trigger-not-determined')?.detail)
      .toContain('redefines a method of ZCL_ORDER_DPC_BASE');

    // A superclass this source holds is not outside.
    expect(starts(buildProcessSkeleton(source('zcl_order_dpc')))).toHaveLength(0);

    // A local subclass in a report runs when the report hands it over — not
    // the redefinition's to say.
    const report = buildProcessSkeleton([
      'REPORT z_local_sub.',
      'CLASS lcl_sub DEFINITION INHERITING FROM zcl_framework_base.',
      '  PROTECTED SECTION.',
      '    METHODS do_work REDEFINITION.',
      'ENDCLASS.',
      'CLASS lcl_sub IMPLEMENTATION.',
      '  METHOD do_work.',
      "    UPDATE zsd_log SET x = 1.",
      '  ENDMETHOD.',
      'ENDCLASS.',
      'START-OF-SELECTION.',
      "  UPDATE zsd_run SET done = 'X'.",
    ].join('\n'));
    expect(starts(report).map((n) => n.label)).toEqual(['START-OF-SELECTION']);
  });

  test('a RAP handler is an entry although its section is private', () => {
    // Corpus case CC-059. `FOR DETERMINE ON MODIFY` stands in the source and
    // says the runtime calls this method; the section does not contradict it.
    const skeleton = buildProcessSkeleton([
      'CLASS lhc_order DEFINITION INHERITING FROM cl_abap_behavior_handler.',
      '  PRIVATE SECTION.',
      '    METHODS set_status FOR DETERMINE ON MODIFY IMPORTING keys FOR order~set_status.',
      'ENDCLASS.',
      'CLASS lhc_order IMPLEMENTATION.',
      '  METHOD set_status.',
      '    UPDATE zi_order SET status = @lv_status.',
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n'));
    expect(starts(skeleton).map((n) => [n.label, n.anchor?.lineStart])).toEqual([['set_status', 6]]);
    expect(starts(skeleton)[0].detail?.trigger).toBe('RAP DETERMINE');
  });

  /* ---------------- a dynpro event (§16 V5) ---------------- */

  test('a module pool begins at its screen modules — PBO and PAI, and both of them', () => {
    // Corpus case CC-013, whose expected process begins at the PBO module and
    // runs into the PAI module. Until 2.14 both were counted as unreached code
    // "because the dynpro is not in this source" — true of the screen, not of
    // the module, whose `OUTPUT` / `INPUT` word is written down.
    const skeleton = buildProcessSkeleton([
      'PROGRAM zcc_pool.',
      'DATA ok_code TYPE c LENGTH 20.',
      'MODULE status_0100 OUTPUT.',
      "  SET PF-STATUS 'MAIN'.",
      'ENDMODULE.',
      'MODULE user_command_0100 INPUT.',
      "  IF ok_code = 'CHECK'.",
      '    UPDATE zsd_route SET x = 1.',
      '  ENDIF.',
      'ENDMODULE.',
    ].join('\n'));
    expect(starts(skeleton).map((n) => [n.label, n.anchor?.lineStart])).toEqual([
      ['status_0100 OUTPUT', 3],
      ['user_command_0100 INPUT', 6],
    ]);
    expect(starts(skeleton).map((n) => n.detail?.trigger)).toEqual(['dynpro PBO', 'dynpro PAI']);
    expect(reasons(skeleton)).not.toContain('no-entry-point');
    // Drawn, therefore no longer listed as code no entry point reaches.
    expect(skeleton.notDrawn.unreached).toEqual([]);
  });

  test('a report with screen modules still begins at its event block, and the modules stay unreached', () => {
    // The counter-direction, and the one that keeps the change small: where the
    // program says itself where it begins, nothing new is added. A `CALL SCREEN`
    // the report never reaches is not a second beginning.
    const skeleton = buildProcessSkeleton([
      'REPORT z_both.',
      'START-OF-SELECTION.',
      '  UPDATE zsd_route SET x = 1.',
      'MODULE status_0100 OUTPUT.',
      "  SET PF-STATUS 'MAIN'.",
      'ENDMODULE.',
    ].join('\n'));
    expect(starts(skeleton).map((n) => n.label)).toEqual(['START-OF-SELECTION']);
    expect(skeleton.notDrawn.unreached.map((r) => [r.name, r.kind])).toEqual([['STATUS_0100', 'module']]);
  });

  /* ---------------- a bare FORM ---------------- */

  test('a user exit is its own beginning, and two of them are two beginnings', () => {
    const skeleton = buildProcessSkeleton([
      'FORM userexit_save_document.',
      "  IF vbak-auart = 'TA' AND vbak-netwr > 20000.",
      "    vbak-lifsk = '01'.",
      '  ENDIF.',
      'ENDFORM.',
      'FORM userexit_check_vbap.',
      '  UPDATE vbap SET abgru = @lv_reason.',
      'ENDFORM.',
    ].join('\n'));
    expect(starts(skeleton).map((n) => [n.label, n.anchor?.lineStart])).toEqual([
      ['userexit_save_document', 1],
      ['userexit_check_vbap', 6],
    ]);
    for (const start of starts(skeleton)) expect(start.detail?.origin).toBe('form');
  });

  test('a FORM the source performs is a step of its caller, not a second beginning', () => {
    const skeleton = buildProcessSkeleton([
      'REPORT z_perform.',
      'START-OF-SELECTION.',
      '  PERFORM write_log.',
      'FORM write_log.',
      '  UPDATE zsd_log SET x = 1.',
      'ENDFORM.',
    ].join('\n'));
    expect(starts(skeleton).map((n) => n.label)).toEqual(['START-OF-SELECTION']);
  });

  /* ---------------- "not applicable", with the explanation ---------------- */

  test('an interface-only upload says "not applicable" and why, instead of 0 steps', () => {
    // Corpus case CC-009's second file. Zero nodes with no word is the one
    // answer that reads as a failure of the engine rather than a property of
    // the upload — the roadmap names this result explicitly.
    const skeleton = buildProcessSkeleton([
      'INTERFACE zif_cc_route PUBLIC.',
      '  INTERFACES if_badi_interface.',
      '  METHODS determine IMPORTING iv_amount TYPE p',
      '                    CHANGING cv_route TYPE string.',
      'ENDINTERFACE.',
    ].join('\n'));
    expect(skeleton.nodes).toEqual([]);
    expect(reasons(skeleton)).toEqual(['entry-not-applicable']);
    const note = skeleton.notes[0];
    expect(note.detail).toContain('not applicable');
    // The explanation has to say what to do next, or it is only a refusal.
    expect(note.detail).toContain('implements this interface');
    expect(note.lineStart).toBe(1);
    expect(reasons(skeleton)).not.toContain('no-entry-point');
  });

  /* ---------------- the multi-file case ---------------- */

  test('a main program of nothing but INCLUDEs asks for the files it is missing', () => {
    const skeleton = buildProcessSkeleton([
      'PROGRAM sapmzcc_pool.',
      'INCLUDE mzcc_pooltop.',
      'INCLUDE mzcc_poolo01.',
      'INCLUDE mzcc_pooli01.',
    ].join('\n'));
    expect(skeleton.nodes).toEqual([]);
    const note = skeleton.notes.find((n) => n.reason === 'no-entry-point');
    expect(note, 'a main program that includes everything has no beginning of its own').toBeTruthy();
    // Named, not implied: which files to add.
    expect(note!.detail).toContain('mzcc_pooltop');
    expect(note!.detail).toContain('mzcc_poolo01');
    expect(note!.detail).toContain('mzcc_pooli01');
    expect(note!.detail).toContain('Upload them');
    // And the includes are still reported one by one as text that was not read.
    expect(skeleton.notes.filter((n) => n.reason === 'include-not-read')).toHaveLength(3);
  });

  /* ---------------- what the source does not say ---------------- */

  test('the trigger is Not determined with a reason — an RFC or an IDoc is never guessed', () => {
    // Across the reference holding 14 % of processes begin on a message. That
    // is a fact about the holding and no evidence at all about one source, so
    // the start event says what it is drawn from and leaves the rest open.
    const skeleton = buildProcessSkeleton([
      'FUNCTION z_cc_idoc_input.',
      '  UPDATE zsd_route SET x = 1.',
      'ENDFUNCTION.',
    ].join('\n'));
    const note = skeleton.notes.find((n) => n.reason === 'entry-trigger-not-determined');
    expect(note?.lineStart).toBe(1);
    expect(note?.detail).toContain('not determined');
    expect(note?.detail).toContain('z_cc_idoc_input');
    expect(starts(skeleton)[0].detail?.triggerNotDetermined).toBe(true);
    // The name says IDoc. The engine does not.
    expect(starts(skeleton)[0].kind).toBe('start');
    expect(JSON.stringify(starts(skeleton)[0].detail)).not.toContain('IDoc');
  });

  /* ---------------- the measurement ---------------- */

  test('every shape §16 V5 measured at zero nodes now draws a process', () => {
    // "gemessen ergeben heute Klassenmethode, Modulpool und nackte FORM null
    // Knoten" — the three, in one test, so a regression shows up as the number
    // it is rather than as a corpus case name.
    const shapes: Array<[string, string]> = [
      ['class method', [
        'CLASS zcl_cc_a DEFINITION PUBLIC FINAL CREATE PUBLIC.',
        '  PUBLIC SECTION.',
        '    METHODS run.',
        'ENDCLASS.',
        'CLASS zcl_cc_a IMPLEMENTATION.',
        '  METHOD run.',
        '    UPDATE zsd_a SET x = 1.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ].join('\n')],
      ['module pool', [
        'PROGRAM zcc_b.',
        'MODULE user_command_0100 INPUT.',
        '  UPDATE zsd_b SET x = 1.',
        'ENDMODULE.',
      ].join('\n')],
      ['bare FORM', [
        'FORM userexit_c.',
        '  UPDATE zsd_c SET x = 1.',
        'ENDFORM.',
      ].join('\n')],
      ['function module', [
        'FUNCTION z_cc_d.',
        '  UPDATE zsd_d SET x = 1.',
        'ENDFUNCTION.',
      ].join('\n')],
    ];
    for (const [what, source] of shapes) {
      const skeleton = buildProcessSkeleton(source);
      expect(starts(skeleton), `${what} has a beginning`).toHaveLength(1);
      expect(skeleton.nodes.length, `${what} draws a process`).toBeGreaterThan(2);
      expect(skeleton.nodes.some((n) => n.kind === 'write'), `${what} keeps its step`).toBe(true);
      expect(reasons(skeleton), `${what} no longer refuses`).not.toContain('no-entry-point');
    }
  });
});

/* ================================================================== *
 * DESIGN.md §5.8 against the engine — four defects, 27.09.2026
 *
 * Found on the learning half of the process benchmark; every source below is
 * written for this spec, none is taken from the benchmark. Each test quotes
 * the sentence of §5.8 the engine did not keep.
 * ================================================================== */

test.describe('§5.8 and the engine — the four defects of 27.09.2026', () => {
  const startsOf = (skeleton: ProcessSkeleton) => skeleton.nodes.filter((n) => n.kind === 'start');

  test('D3 — a FORM that a PERFORM reaches is a step of its caller, not a second beginning', () => {
    // §5.8, start event: "… and a `FORM` that no `PERFORM` reaches".
    const skeleton = buildProcessSkeleton([
      'FORM userexit_save.',
      '  PERFORM post_change.',
      'ENDFORM.',
      '',
      'FORM post_change.',
      '  UPDATE zsd_log SET done = abap_true.',
      'ENDFORM.',
    ].join('\n'));
    expect(startsOf(skeleton).map((n) => n.label)).toEqual(['userexit_save']);
    // Drawn exactly once: inside the sub-process the call opens, and not in an
    // entry region of its own.
    const update = skeleton.nodes.filter((n) => n.anchor?.lineStart === 6);
    expect(update.map((n) => n.region)).toEqual(['form:POST_CHANGE']);
    expect(skeleton.regions.filter((r) => r.kind === 'entry').map((r) => r.label)).toEqual(['userexit_save']);
    // And drawn is not "not reached".
    expect(skeleton.notDrawn.unreached).toEqual([]);
  });

  test('D1 — screen modules and function modules are entries beside an event block', () => {
    // §5.8, Startereignis: "dazu (2.14): `FUNCTION name.`, …, ein Dynpro-Ereignis
    // (`MODULE … OUTPUT` und `… INPUT`)". The screen runtime calls a module, an
    // outside caller a function module — a `LOAD-OF-PROGRAM` in the same source
    // calls neither of them.
    const pool = buildProcessSkeleton([
      'PROGRAM zcc_pool.',
      'LOAD-OF-PROGRAM.',
      '  CLEAR gv_count.',
      'MODULE status_0100 OUTPUT.',
      "  SET PF-STATUS 'MAIN'.",
      'ENDMODULE.',
      'MODULE user_command_0100 INPUT.',
      "  IF ok_code = 'SAVE'.",
      '    UPDATE zsd_route SET x = 1.',
      '  ENDIF.',
      'ENDMODULE.',
      'FUNCTION z_cc_post.',
      '  INSERT zsd_log FROM ls_log.',
      'ENDFUNCTION.',
    ].join('\n'));
    expect(startsOf(pool).map((n) => [n.label, n.detail?.origin])).toEqual([
      ['LOAD-OF-PROGRAM', 'event'],
      ['status_0100 OUTPUT', 'module'],
      ['user_command_0100 INPUT', 'module'],
      ['z_cc_post', 'function'],
    ]);
    expect(pool.notDrawn.unreached).toEqual([]);
    expect(pool.nodes.filter((n) => n.kind === 'write').map((n) => n.anchor?.lineStart)).toEqual([9, 13]);
    // The event block ends where the function module begins.
    expect(pool.nodes.find((n) => n.kind === 'write' && n.anchor?.lineStart === 13)?.region).toBe('entry:z_cc_post@12');

    // A report that writes START-OF-SELECTION has said where it begins (§5.8,
    // note on 2.14): its screen modules run when it calls a screen, and then
    // they are entries too.
    const report = buildProcessSkeleton([
      'REPORT zcc_report.',
      'START-OF-SELECTION.',
      '  CALL SCREEN 100.',
      'MODULE user_command_0100 INPUT.',
      '  UPDATE zsd_route SET x = 1.',
      'ENDMODULE.',
    ].join('\n'));
    expect(startsOf(report).map((n) => n.label)).toEqual(['START-OF-SELECTION', 'user_command_0100 INPUT']);
    expect(report.notDrawn.unreached).toEqual([]);
  });

  test('D4 — an information message is a popup the user confirms: a user task', () => {
    // §5.8, user task: "a person acts in the program: `CALL SCREEN`, popup, …".
    const skeleton = buildProcessSkeleton([
      'REPORT zcc_msg.',
      'START-OF-SELECTION.',
      '  MESSAGE i012(zsd) WITH gv_count.',
      "  MESSAGE 'Nothing selected' TYPE 'I'.",
      '  MESSAGE s013(zsd).',
      '  MESSAGE w014(zsd).',
      "  MESSAGE e015(zsd) INTO gv_text.",
      "  MESSAGE i016(zsd) INTO gv_text.",
      '  UPDATE zsd_log SET done = abap_true.',
    ].join('\n'));
    const at = (line: number) => skeleton.nodes.filter((n) => n.anchor?.lineStart === line).map((n) => n.kind);
    expect(at(3)).toEqual(['user-task']);
    expect(at(4)).toEqual(['user-task']);
    // The status line and the context-dependent warning draw nothing.
    expect(at(5)).toEqual([]);
    expect(at(6)).toEqual([]);
    // `MESSAGE … INTO` shows nothing and ends nothing, whatever its type: the
    // flow reaches the write behind it.
    expect(at(7)).toEqual([]);
    expect(at(8)).toEqual([]);
    const write = skeleton.nodes.find((n) => n.kind === 'write')!;
    expect(skeleton.edges.some((e) => e.to === write.id)).toBe(true);
    // A popup is a person: lane evidence of the kind `human`.
    expect(skeleton.laneEvidence.filter((e) => e.kind === 'human').map((e) => e.token))
      .toEqual(['MESSAGE I012', "MESSAGE TYPE 'I'"]);
  });

  test('a FORM named ON END OF TASK is called by the runtime: an entry of its own, not "not reached"', () => {
    // §5.8 draws a start event where the source says something outside its own
    // flow calls a routine (2.14: "FUNCTION", "MODULE … INPUT/OUTPUT"). The
    // asynchronous call names its callback in so many words. Written for this test.
    const source = [
      'REPORT zasync_callback.', //                                                    1
      'START-OF-SELECTION.', //                                                        2
      "  CALL FUNCTION 'Z_PRICE_TASK' STARTING NEW TASK 'T1'", //                      3
      '    PERFORMING take_result ON END OF TASK.', //                                 4
      '  WAIT UNTIL gv_done = abap_true.', //                                          5
      'FORM take_result USING pv_task TYPE clike.', //                                 6
      "  RECEIVE RESULTS FROM FUNCTION 'Z_PRICE_TASK' IMPORTING ev_price = gv_price.", // 7
      '  IF sy-subrc <> 0.', //                                                        8
      '    RETURN.', //                                                                9
      '  ENDIF.', //                                                                   10
      "  UPDATE zprice SET price = @gv_price WHERE id = 1.", //                        11
      '  gv_done = abap_true.', //                                                     12
      'ENDFORM.', //                                                                   13
      'FORM never_called.', //                                                         14
      "  CALL FUNCTION 'Z_OTHER_TASK' STARTING NEW TASK 'T2'", //                      15
      '    PERFORMING orphan_result ON END OF TASK.', //                               16
      'ENDFORM.', //                                                                   17
      'FORM orphan_result USING pv_task TYPE clike.', //                               18
      "  UPDATE zprice SET price = 0 WHERE id = 2.", //                                19
      'ENDFORM.', //                                                                   20
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    const starts = skeleton.nodes.filter((n) => n.kind === 'start');
    expect(starts.map((n) => [n.label, n.anchor?.lineStart, n.detail?.origin, n.detail?.trigger])).toEqual([
      ['START-OF-SELECTION', 2, 'event', undefined],
      ['take_result', 6, 'callback', 'ON END OF TASK'],
    ]);
    const region = skeleton.regions.find((r) => r.anchor?.lineStart === 6);
    const inside = skeleton.nodes.filter((n) => n.region === region?.key).map((n) => [n.kind, n.anchor?.lineStart]);
    // RECEIVE RESULTS is the step the `sy-subrc` check reads, so the check is
    // that step's error boundary (2.15), as after any other drawn step.
    expect(inside).toEqual(expect.arrayContaining([
      ['service-task', 7], ['error-boundary', 8], ['end', 9], ['write', 11], ['end', 13],
    ]));
    // The trigger is written down, so it is not "not determined".
    expect(skeleton.notes.filter((n) => n.reason === 'entry-trigger-not-determined')).toEqual([]);
    // A callback of a call nothing reaches is not reached either.
    expect(skeleton.notDrawn.unreached.map((u) => u.name)).toEqual(['NEVER_CALLED', 'ORPHAN_RESULT']);
  });

  test('a METHOD named with CALLING … ON END OF TASK is the same entry as the FORM: once, trigger ON END OF TASK', () => {
    // QA review of ca7373c0cee0 (42ae5d7e15ad): `recordCallback` reads the
    // method spelling too, and nothing held it. Written for this test.
    const source = [
      'REPORT zasync_method.', //                                                      1
      'CLASS lcl_price DEFINITION.', //                                                2
      '  PUBLIC SECTION.', //                                                          3
      '    METHODS start.', //                                                         4
      '    METHODS take_result IMPORTING p_task TYPE clike.', //                       5
      'ENDCLASS.', //                                                                  6
      'CLASS lcl_price IMPLEMENTATION.', //                                            7
      '  METHOD start.', //                                                            8
      "    CALL FUNCTION 'Z_PRICE_TASK' STARTING NEW TASK 'T1'", //                    9
      '      CALLING take_result ON END OF TASK.', //                                  10
      '    WAIT UNTIL gv_done = abap_true.', //                                        11
      '  ENDMETHOD.', //                                                               12
      '  METHOD take_result.', //                                                      13
      "    RECEIVE RESULTS FROM FUNCTION 'Z_PRICE_TASK' IMPORTING ev_price = gv_price.", // 14
      '    UPDATE zprice SET price = @gv_price WHERE id = 1.', //                      15
      '    gv_done = abap_true.', //                                                   16
      '  ENDMETHOD.', //                                                               17
      'ENDCLASS.', //                                                                  18
      'START-OF-SELECTION.', //                                                        19
      '  NEW lcl_price( )->start( ).', //                                              20
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    const starts = skeleton.nodes.filter((n) => n.kind === 'start');
    expect(starts.map((n) => [n.label, n.anchor?.lineStart, n.detail?.origin, n.detail?.trigger])).toEqual([
      ['START-OF-SELECTION', 19, 'event', undefined],
      ['take_result', 13, 'callback', 'ON END OF TASK'],
    ]);
    const region = skeleton.regions.find((r) => r.anchor?.lineStart === 13);
    expect(skeleton.nodes.filter((n) => n.region === region?.key).map((n) => [n.kind, n.anchor?.lineStart]))
      .toEqual(expect.arrayContaining([['write', 15], ['end', 17]]));
    expect(skeleton.notDrawn.unreached).toEqual([]);
  });

  test('D2 — a method call is a step: a sub-process where the source implements it, opaque where not', () => {
    // §5.8, collapsed sub-process: "a `FORM`/method with an effect of its own".
    const skeleton = buildProcessSkeleton([
      'REPORT zcc_calls.',
      'CLASS lcl_order DEFINITION.',
      '  PUBLIC SECTION.',
      '    METHODS: save, text RETURNING VALUE(rv) TYPE string, total RETURNING VALUE(rv) TYPE i.',
      'ENDCLASS.',
      'CLASS lcl_order IMPLEMENTATION.',
      '  METHOD save.',
      '    UPDATE zsd_order SET done = abap_true.',
      '  ENDMETHOD.',
      '  METHOD text.',
      "    rv = 'open'.",
      '  ENDMETHOD.',
      '  METHOD total.',
      '    SELECT SINGLE netwr FROM vbak INTO @rv.',
      '  ENDMETHOD.',
      'ENDCLASS.',
      'START-OF-SELECTION.',
      '  DATA(lo_order) = NEW lcl_order( ).',
      '  lo_order->save( ).',
      '  DATA(lv_text) = lo_order->text( ).',
      '  DATA(lv_total) = lo_order->total( ).',
      '  CALL METHOD cl_salv_table=>factory IMPORTING r_salv_table = go_alv CHANGING t_table = gt_out.',
    ].join('\n'));
    const at = (line: number) => skeleton.nodes.filter((n) => n.anchor?.lineStart === line);

    // The statement is the call, and the method is here: a sub-process into
    // the method's region (collapsed to the one write it does), anchored at the
    // call, with the definition as the secondary range.
    const save = at(19);
    expect(save).toHaveLength(1);
    expect(save[0].expandsTo).toBe('method:LCL_ORDER=>SAVE');
    expect(save[0].anchor?.secondary).toMatchObject({ lineStart: 7, lineEnd: 9, reason: 'routine-definition' });
    expect(skeleton.nodes.some((n) => n.region === 'method:LCL_ORDER=>SAVE' && n.kind === 'write')).toBe(true);
    // An operand without an effect of its own — a getter — draws nothing, and
    // is folded like a technical helper.
    expect(at(20)).toEqual([]);
    expect(skeleton.notDrawn.technicalHelpers.map((h) => h.name)).toContain('LCL_ORDER=>TEXT');
    // An operand with an effect is a step before the statement that uses it.
    expect(at(21).map((n) => n.expandsTo)).toEqual(['method:LCL_ORDER=>TOTAL']);
    // A method this source does not implement is opaque, and the flow returns.
    // (The end event of START-OF-SELECTION shares the line: it is anchored at
    // the last statement of the block.)
    const factory = at(22).filter((n) => n.kind !== 'end');
    expect(factory.map((n) => [n.kind, n.label])).toEqual([['call-opaque', 'CL_SALV_TABLE=>FACTORY']]);
    expect(factory[0].detail?.returns).toBe(true);
    // The constructor is not implemented here: no node for `NEW`.
    expect(at(18)).toEqual([]);
    // In order: start → save → total → factory → end.
    const start = skeleton.nodes.find((n) => n.kind === 'start')!;
    const next = (id: string) => skeleton.edges.filter((e) => e.from === id).map((e) => e.to);
    expect(next(start.id)).toEqual([save[0].id]);
    expect(next(save[0].id)).toEqual([at(21)[0].id]);
    expect(next(at(21)[0].id)).toEqual([factory[0].id]);
  });

  test('D2 — a method whose step is a call on a method not in the source has an effect, like a PERFORM into another program', () => {
    // §5.8, collapsed sub-process: "a `FORM`/method with an effect of its
    // own"; a technical helper has none. A call the reader cannot see
    // into is an effect — `PERFORM x IN PROGRAM y` already counts as one — so
    // the routine that makes it is not folded away with it. Written for this test.
    const skeleton = buildProcessSkeleton([
      'REPORT zopaque_only.', //                                                  1
      'CLASS lcl_sync DEFINITION.', //                                            2
      '  PUBLIC SECTION.', //                                                     3
      '    METHODS push IMPORTING io_api TYPE REF TO zif_remote_api.', //         4
      'ENDCLASS.', //                                                             5
      'CLASS lcl_sync IMPLEMENTATION.', //                                        6
      '  METHOD push.', //                                                        7
      '    io_api->transmit( ).', //                                              8
      '  ENDMETHOD.', //                                                          9
      'ENDCLASS.', //                                                             10
      'START-OF-SELECTION.', //                                                   11
      '  DATA(lo_sync) = NEW lcl_sync( ).', //                                    12
      '  lo_sync->push( go_api ).', //                                            13
      "  WRITE / 'done'.", //                                                     14
    ].join('\n'), { engineVersion: BEFORE_360 });
    const at = (line: number) => skeleton.nodes.filter((n) => n.anchor?.lineStart === line);
    expect(at(13).map((n) => [n.kind, n.label])).toEqual([['call-opaque', 'PUSH']]);
    expect(at(13)[0].detail?.effects).toEqual(['call']);
    expect(at(8).map((n) => [n.kind, n.label])).toEqual([['call-opaque', 'IO_API->TRANSMIT']]);
    expect(skeleton.notDrawn.technicalHelpers).toEqual([]);
  });

  test('D2 — an ambiguous method is not guessed, and a called method is not also an entry', () => {
    const ambiguous = buildProcessSkeleton([
      'CLASS lcl_a IMPLEMENTATION.',
      '  METHOD run.',
      '    UPDATE zsd_a SET x = 1.',
      '  ENDMETHOD.',
      'ENDCLASS.',
      'CLASS lcl_b IMPLEMENTATION.',
      '  METHOD run.',
      '    UPDATE zsd_b SET x = 1.',
      '  ENDMETHOD.',
      'ENDCLASS.',
      'FORM userexit_go USING io_worker.',
      '  io_worker->run( ).',
      '  lcl_b=>run( ).',
      'ENDFORM.',
    ].join('\n'));
    const at = (line: number) => ambiguous.nodes.filter((n) => n.anchor?.lineStart === line);
    // Two classes implement `run`, and the call does not say which: opaque.
    expect(at(12).map((n) => [n.kind, n.detail?.ambiguous])).toEqual([['call-opaque', true]]);
    // `lcl_b=>run` says it.
    expect(at(13).map((n) => n.expandsTo)).toEqual(['method:LCL_B=>RUN']);

    // A public method of a global class that another method of this source
    // calls is drawn there, as a sub-process — not a second time as a start.
    // Recursion stops at the region already being built.
    const globalSource = [
      'CLASS zcl_cc_post DEFINITION PUBLIC.',
      '  PUBLIC SECTION.',
      '    METHODS: run, post.',
      'ENDCLASS.',
      'CLASS zcl_cc_post IMPLEMENTATION.',
      '  METHOD run.',
      '    me->post( ).',
      '  ENDMETHOD.',
      '  METHOD post.',
      '    INSERT zsd_log FROM ls_log.',
      '    IF sy-dbcnt = 0.',
      '      post( ).',
      '    ENDIF.',
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n');
    const global = buildProcessSkeleton(globalSource);
    // Engine 3.1.0 (AB-15a, 702380a8) lets a routine that calls a phase of its own stay a phase. `post( )` calling
    // itself is not that: before the fix it made POST a phase of its own and gave it a second start (L9).
    expect(startsOf(global).map((n) => n.label)).toEqual(['run']);
    expect(global.nodes.find((n) => n.anchor?.lineStart === 7)?.collapsed).toBe(true);
    expect(global.nodes.find((n) => n.anchor?.lineStart === 7)?.expandsTo).toBe('method:ZCL_CC_POST=>POST');
    expect(global.nodes.find((n) => n.anchor?.lineStart === 12)?.expandsTo).toBe('method:ZCL_CC_POST=>POST');
    // A map rebuilt for a run signed before 3.1.0 reads the same source as it did then (QA review of e1b11dcdc13b).
    const before = buildProcessSkeleton(globalSource, { engineVersion: BEFORE_310 });
    expect(startsOf(before).map((n) => n.label)).toEqual(['run']);
    expect(before.nodes.find((n) => n.anchor?.lineStart === 7)?.collapsed).toBe(true);
    expect(before.nodes.find((n) => n.anchor?.lineStart === 7)?.expandsTo).toBe('method:ZCL_CC_POST=>POST');
    expect(before.nodes.find((n) => n.anchor?.lineStart === 12)?.expandsTo).toBe('method:ZCL_CC_POST=>POST');
    expect(before.nodes.map((n) => [n.kind, n.label])).toEqual(global.nodes.map((n) => [n.kind, n.label]));
  });

  test('D2 — a call that names its class is answered by that class and its superclasses, never by a namesake', () => {
    // QA review of be3f06343260 (045fbec9b5a4): `lcl_a=>run( )` on a class that
    // implements no `run` fell through to the name-only lookup and opened
    // LCL_B's method. The qualifier is the source saying which class; an
    // inherited method answers it, an unrelated one does not.
    const skeleton = buildProcessSkeleton([
      'CLASS lcl_base DEFINITION.',
      '  PUBLIC SECTION. CLASS-METHODS audit.',
      'ENDCLASS.',
      'CLASS lcl_a DEFINITION INHERITING FROM lcl_base.',
      'ENDCLASS.',
      'CLASS lcl_b DEFINITION.',
      '  PUBLIC SECTION. CLASS-METHODS run.',
      'ENDCLASS.',
      'CLASS lcl_base IMPLEMENTATION.',
      '  METHOD audit.',
      '    INSERT zsd_audit FROM ls_audit.',
      '  ENDMETHOD.',
      'ENDCLASS.',
      'CLASS lcl_b IMPLEMENTATION.',
      '  METHOD run.',
      '    UPDATE zsd_b SET x = 1.',
      '  ENDMETHOD.',
      'ENDCLASS.',
      'START-OF-SELECTION.',
      '  lcl_a=>run( ).',
      '  lcl_a=>audit( ).',
    ].join('\n'));
    // The implicit end of START-OF-SELECTION sits on its last statement, line 21.
    const at = (line: number) => skeleton.nodes.filter((n) => n.anchor?.lineStart === line && n.kind !== 'end');
    // LCL_A has no `run`, itself or by inheritance: not LCL_B's.
    expect(at(20).map((n) => [n.kind, n.expandsTo ?? null])).toEqual([['call-opaque', null]]);
    // LCL_A inherits `audit` from LCL_BASE: that one.
    expect(at(21).map((n) => n.expandsTo)).toEqual(['method:LCL_BASE=>AUDIT']);
  });
});

/* ================================================================== *
 * ADR-054 — a start in every plane, an end for every early exit
 * ================================================================== */

test.describe('ADR-054 — events in sub-processes and at early exits', () => {
  /**
   * Written for this block, not taken from an example: a report that performs
   * one routine with an effect of its own, and that routine leaves early when a
   * delivery block is set. Line numbers are the array index plus one.
   */
  const RELEASE = [
    'REPORT zadr054_release.', //                                                  1
    'PARAMETERS p_vbeln TYPE vbeln.', //                                           2
    'START-OF-SELECTION.', //                                                      3
    '  PERFORM release_order.', //                                                 4
    "  WRITE / 'done'.", //                                                        5
    'FORM release_order.', //                                                      6
    '  SELECT SINGLE * FROM vbak INTO @DATA(ls_vbak) WHERE vbeln = @p_vbeln.', //  7
    '  IF ls_vbak-lifsk IS NOT INITIAL.', //                                       8
    '    RETURN.', //                                                              9
    '  ENDIF.', //                                                                 10
    "  UPDATE vbak SET lifsk = ' ' WHERE vbeln = @p_vbeln.", //                     11
    "  CALL FUNCTION 'Z_NOTIFY_SALES'.", //                                        12
    'ENDFORM.', //                                                                 13
  ].join('\n');

  const mapOf = (source: string) => buildProcessMapModel({
    bpmn: buildBpmnExportFromSource(source, { processName: 'r', sourceFileName: 'r.abap' }),
    named: applyNaming(namingContextOf(source), null, 'no-key'),
    fileName: 'r.abap',
  });

  test('a routine drawn as a plane starts at its FORM line, inside the plane and nowhere else', () => {
    const skeleton = buildProcessSkeleton(RELEASE);
    const region = skeleton.regions.find((r) => r.key === 'form:RELEASE_ORDER');
    const caller = skeleton.nodes.find((n) => n.expandsTo === 'form:RELEASE_ORDER');
    expect(caller?.kind, 'the routine is a sub-process with a plane of its own').toBe('sub-process');

    const starts = skeleton.nodes.filter((n) => n.kind === 'start');
    const inside = starts.filter((n) => n.region === 'form:RELEASE_ORDER');
    expect(inside.map((n) => [n.label, n.anchor?.lineStart, n.detail?.subProcess])).toEqual([
      ['RELEASE_ORDER', 6, true],
    ]);
    // The caller's level keeps exactly the one start it had: the event block.
    expect(starts.filter((n) => n.region === caller?.region).map((n) => n.label)).toEqual(['START-OF-SELECTION']);
    // It is the region's entry, and it leads to what the routine does first.
    expect(region?.entryNodeId).toBe(inside[0].id);
    const first = skeleton.edges.filter((e) => e.from === inside[0].id)
      .map((e) => skeleton.nodes.find((n) => n.id === e.to));
    expect(first.map((n) => [n?.kind, n?.anchor?.lineStart])).toEqual([['read', 7]]);

    // In the file it is a `startEvent` inside the `subProcess`; the top plane
    // still holds one box for the routine and one start for the program.
    const xml = buildBpmnExportFromSource(RELEASE, { processName: 'r', sourceFileName: 'r.abap' }).xml;
    const sub = new RegExp(`<bpmn:subProcess id="${caller?.id}"[\\s\\S]*?</bpmn:subProcess>`).exec(xml)?.[0] ?? '';
    expect(sub.match(/<bpmn:startEvent /g)).toHaveLength(1);
    expect(xml.match(/<bpmn:startEvent /g)).toHaveLength(2);
  });

  test('an early STOP and an EXIT outside a loop end on their own lines too, with the condition on the flow', () => {
    // QA review of b29fab3c2773 (7a0cc3ecbbbb): the rule names RETURN, EXIT
    // outside a loop and STOP, and only RETURN had a test of its own.
    const source = [
      'REPORT zadr054_stop.', //                                                     1
      'PARAMETERS: p_werks TYPE werks_d, p_test AS CHECKBOX.', //                   2
      'START-OF-SELECTION.', //                                                     3
      '  PERFORM check_plant.', //                                                  4
      '  IF p_test = abap_true.', //                                                5
      '    STOP.', //                                                               6
      '  ENDIF.', //                                                                7
      "  UPDATE zplant_run SET done = 'X' WHERE werks = @p_werks.", //               8
      'END-OF-SELECTION.', //                                                       9
      "  WRITE / 'end'.", //                                                        10
      'FORM check_plant.', //                                                       11
      '  SELECT SINGLE * FROM t001w INTO @DATA(ls_w) WHERE werks = @p_werks.', //   12
      '  IF sy-dbcnt = 0.', //                                                      13
      '    EXIT.', //                                                               14
      '  ENDIF.', //                                                                15
      '  INSERT zplant_log FROM @( VALUE #( werks = p_werks ) ).', //                16
      "  CALL FUNCTION 'Z_PLANT_NOTIFY'.", //                                       17
      'ENDFORM.', //                                                                18
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    const early = skeleton.nodes.filter((n) => n.detail?.early === true)
      .sort((a, b) => (a.anchor?.lineStart ?? 0) - (b.anchor?.lineStart ?? 0));
    expect(early.map((n) => [n.kind, n.label, n.anchor?.lineStart, n.region, n.detail?.routine])).toEqual([
      ['end', 'STOP', 6, 'entry:START-OF-SELECTION@3', 'START-OF-SELECTION'],
      ['end', 'EXIT', 14, 'form:CHECK_PLANT', 'CHECK_PLANT'],
    ]);
    const into = (id: string) => skeleton.edges.filter((e) => e.to === id)
      .map((e) => [e.kind, e.condition, e.reason, skeleton.nodes.find((n) => n.id === e.from)?.kind]);
    expect(into(early[0].id)).toEqual([['conditional', 'p_test = abap_true', 'stop', 'gateway']]);
    expect(into(early[1].id)).toEqual([['conditional', 'sy-dbcnt = 0', 'return', 'gateway']]);
    // The normal ends stay where the blocks end.
    const endLine = (key: string) => {
      const region = skeleton.regions.find((r) => r.key === key);
      return skeleton.nodes.find((n) => n.id === region?.endNodeId)?.anchor?.lineStart;
    };
    expect(endLine('entry:START-OF-SELECTION@3')).toBe(8);
    expect(endLine('form:CHECK_PLANT')).toBe(18);
  });

  test('an early RETURN ends on its own line, and the flow into it carries the condition', () => {
    const skeleton = buildProcessSkeleton(RELEASE);
    const early = skeleton.nodes.filter((n) => n.detail?.early === true);
    expect(early.map((n) => [n.kind, n.label, n.anchor?.lineStart, n.region, n.detail?.routine])).toEqual([
      ['end', 'RETURN', 9, 'form:RELEASE_ORDER', 'RELEASE_ORDER'],
    ]);
    const into = skeleton.edges.filter((e) => e.to === early[0].id);
    expect(into.map((e) => [e.kind, e.condition, e.reason])).toEqual([
      ['conditional', 'ls_vbak-lifsk IS NOT INITIAL', 'return'],
    ]);
    expect(skeleton.nodes.find((n) => n.id === into[0].from)?.kind).toBe('gateway');
    // The normal end at ENDFORM is still there, and still the region's end.
    const region = skeleton.regions.find((r) => r.key === 'form:RELEASE_ORDER');
    expect(skeleton.nodes.find((n) => n.id === region?.endNodeId)?.anchor?.lineStart).toBe(13);

    // On the map it is called what it is, and named by the routine it leaves.
    const model = mapOf(RELEASE);
    expect(model.elements.filter((e) => e.early).map((e) => [e.kind, e.technicalName, e.event])).toEqual([
      [EARLY_END_WORD, 'RELEASE_ORDER (RETURN)', true],
    ]);
    expect(model.elements.filter((e) => e.tag === 'endEvent' && !e.early).every((e) => e.kind === 'End')).toBe(true);
  });

  test('an exit with nothing drawn after it is the normal end, not a second one', () => {
    const source = [
      'REPORT zadr054_late.',
      'START-OF-SELECTION.',
      '  PERFORM post.',
      'FORM post.',
      "  UPDATE zlog SET x = 'X'.",
      "  CALL FUNCTION 'Z_NOTIFY'.",
      '  SELECT SINGLE * FROM mara INTO @DATA(ls_mara).',
      '  IF ls_mara-lvorm = abap_true.',
      '    RETURN.',
      '    RETURN.',
      '  ENDIF.',
      '  CLEAR ls_mara.',
      'ENDFORM.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.nodes.filter((n) => n.detail?.early === true), 'no early end before ENDFORM').toEqual([]);
    const region = skeleton.regions.find((r) => r.key === 'form:POST');
    // Two RETURNs in one branch: the second has no way in, so there is one
    // flow, and it goes to the one end the routine has.
    const returns = skeleton.edges.filter((e) => e.reason === 'return');
    expect(returns.map((e) => e.to)).toEqual([region?.endNodeId]);
    expect(skeleton.nodes.filter((n) => n.kind === 'end' && n.region === 'form:POST')).toHaveLength(1);
  });

  test('a CHECK that leaves the routine is a conditional flow to the normal end, not an early end', () => {
    // §5.8 draws a leaving `CHECK` as a conditional flow, not as an element of
    // its own — so ADR-054 gives it no end event, steps after it or not.
    const NL = String.fromCharCode(10);
    const source = RELEASE.replace('  IF ls_vbak-lifsk IS NOT INITIAL.' + NL + '    RETURN.' + NL + '  ENDIF.', '  CHECK ls_vbak-lifsk IS INITIAL.');
    expect(source).toContain('CHECK ls_vbak-lifsk IS INITIAL.');
    const skeleton = buildProcessSkeleton(source);
    expect(skeleton.nodes.filter((n) => n.detail?.early === true)).toEqual([]);
    const region = skeleton.regions.find((r) => r.key === 'form:RELEASE_ORDER');
    const leaving = skeleton.edges.filter((e) => e.reason === 'check-leaves-form');
    expect(leaving.map((e) => [e.to, e.kind, e.condition])).toEqual([
      [region?.endNodeId, 'conditional', 'NOT ( ls_vbak-lifsk IS INITIAL )'],
    ]);
  });

  test('two RETURNs in one branch before more steps are one early end', () => {
    const source = RELEASE.replace('    RETURN.', '    RETURN.\n    RETURN.');
    expect(buildProcessSkeleton(source).nodes.filter((n) => n.detail?.early === true)).toHaveLength(1);
  });

  test('a routine small enough to be one step gets no start event', () => {
    const source = [
      'REPORT zadr054_small.',
      'START-OF-SELECTION.',
      '  PERFORM log_it.',
      'FORM log_it.',
      "  UPDATE zlog SET x = 'X'.",
      'ENDFORM.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    const caller = skeleton.nodes.find((n) => n.expandsTo === 'form:LOG_IT');
    expect([caller?.kind, caller?.collapsed]).toEqual(['write', true]);
    expect(skeleton.nodes.filter((n) => n.kind === 'start').map((n) => n.label)).toEqual(['START-OF-SELECTION']);
  });

  test('RAISE EVENT calls the handlers and goes on — it is not an error end', () => {
    // §5.8 draws an error end for "`RAISE`" — an exception. `RAISE EVENT` only
    // shares the word: the handlers `SET HANDLER` registered run, and the next
    // statement runs after them. Written for this test.
    const source = [
      'REPORT zraise_event.', //                                          1
      'CLASS lcl_order DEFINITION.', //                                   2
      '  PUBLIC SECTION.', //                                             3
      '    EVENTS released.', //                                          4
      '    METHODS release IMPORTING iv_vbeln TYPE vbeln.', //            5
      'ENDCLASS.', //                                                     6
      'CLASS lcl_order IMPLEMENTATION.', //                               7
      '  METHOD release.', //                                             8
      "    UPDATE vbak SET lifsk = ' ' WHERE vbeln = @iv_vbeln.", //      9
      '    RAISE EVENT released.', //                                     10
      "    CALL FUNCTION 'Z_NOTIFY_SALES'.", //                           11
      '    IF iv_vbeln IS INITIAL. RAISE EXCEPTION TYPE cx_sy_no_handler. ENDIF.', // 12
      '  ENDMETHOD.', //                                                  13
      'ENDCLASS.', //                                                     14
      'START-OF-SELECTION.', //                                           15
      '  NEW lcl_order( )->release( iv_vbeln = 1 ).', //                  16
    ].join('\n');
    const skeleton = buildProcessSkeleton(source);
    const at = (line: number) => skeleton.nodes.filter((n) => n.anchor?.lineStart === line).map((n) => n.kind);
    expect(at(10), 'the event is a call whose handlers are decided at run time').toEqual(['call-opaque']);
    expect(skeleton.nodes.find((n) => n.anchor?.lineStart === 10)?.label).toBe('RELEASED');
    // The flow goes on: the call after it is reached from the event.
    const event = skeleton.nodes.find((n) => n.anchor?.lineStart === 10);
    const next = skeleton.edges.filter((e) => e.from === event?.id).map((e) => skeleton.nodes.find((n) => n.id === e.to));
    expect(next.map((n) => [n?.kind, n?.anchor?.lineStart])).toEqual([['service-task', 11]]);
    // The exception is still what it was: an error end.
    expect(at(12)).toContain('end-error');
    expect(skeleton.notes.filter((n) => n.reason === 'unreachable-after-abort')).toEqual([]);
  });

  test('RAISE EVENT opens the handler SET HANDLER binds as a sub-process; unbound it stays opaque', () => {
    // §5.8, collapsed sub-process: "a `FORM`/method with an effect of its
    // own". A handler the source both declares (`FOR EVENT … OF`) and
    // registers (`SET HANDLER`) is what `RAISE EVENT` runs, right there. Written
    // for this test.
    const source = (registration: string) => [
      'REPORT zevent_bound.', //                                                       1
      'CLASS lcl_order DEFINITION.', //                                                2
      '  PUBLIC SECTION.', //                                                          3
      '    EVENTS released EXPORTING VALUE(ev_id) TYPE i.', //                         4
      '    METHODS release IMPORTING iv_id TYPE i.', //                                5
      'ENDCLASS.', //                                                                  6
      'CLASS lcl_log DEFINITION.', //                                                  7
      '  PUBLIC SECTION.', //                                                          8
      '    METHODS on_released FOR EVENT released OF lcl_order IMPORTING ev_id.', //  9
      'ENDCLASS.', //                                                                  10
      'CLASS lcl_order IMPLEMENTATION.', //                                            11
      '  METHOD release.', //                                                          12
      "    UPDATE zorder SET status = 'R' WHERE id = @iv_id.", //                      13
      '    RAISE EVENT released EXPORTING ev_id = iv_id.', //                          14
      "    CALL FUNCTION 'Z_NOTIFY'.", //                                              15
      '  ENDMETHOD.', //                                                               16
      'ENDCLASS.', //                                                                  17
      'CLASS lcl_log IMPLEMENTATION.', //                                              18
      '  METHOD on_released.', //                                                      19
      '    SELECT SINGLE * FROM zorder INTO @DATA(ls_order) WHERE id = @ev_id.', //    20
      "    IF ls_order-prio = 'H'.", //                                                21
      '      INSERT zorder_log FROM @( VALUE #( id = ev_id ) ).', //                   22
      '    ENDIF.', //                                                                 23
      "    MESSAGE 'Released' TYPE 'I'.", //                                           24
      '  ENDMETHOD.', //                                                               25
      'ENDCLASS.', //                                                                  26
      'START-OF-SELECTION.', //                                                        27
      '  DATA(lo_order) = NEW lcl_order( ).', //                                       28
      '  DATA(lo_log) = NEW lcl_log( ).', //                                           29
      `  ${registration}`, //                                                          30
      '  lo_order->release( 1 ).', //                                                  31
    ].join('\n');

    const bound = buildProcessSkeleton(source('SET HANDLER lo_log->on_released FOR lo_order.'));
    const at = (s: ProcessSkeleton, line: number) => s.nodes.filter((n) => n.anchor?.lineStart === line);
    const call = at(bound, 14);
    expect(call.map((n) => [n.kind, n.label])).toEqual([['sub-process', 'ON_RELEASED']]);
    expect(call[0].anchor?.secondary?.lineStart).toBe(19);
    expect(call[0].expandsTo).toBeTruthy();
    // The handler's own plane begins on its METHOD line (ADR-054) and holds its steps.
    expect(at(bound, 19).map((n) => n.kind)).toEqual(['start']);
    expect(at(bound, 22).map((n) => n.kind)).toEqual(['write']);
    // The flow goes on after the handler returns.
    const next = bound.edges.filter((e) => e.from === call[0].id).map((e) => bound.nodes.find((n) => n.id === e.to));
    expect(next.map((n) => [n?.kind, n?.anchor?.lineStart])).toEqual([['service-task', 15]]);
    // Reached from a call, so not a second beginning.
    expect(bound.nodes.filter((n) => n.kind === 'start' && n.detail?.origin)).toHaveLength(1);

    // Declared but never registered: nothing in the source binds it, and the
    // event stays an opaque call (rule 3), as before.
    const unbound = buildProcessSkeleton(source('WRITE / lo_order.'));
    expect(at(unbound, 14).map((n) => [n.kind, n.label])).toEqual([['call-opaque', 'RELEASED']]);
    expect(at(unbound, 19)).toEqual([]);
    // Deregistering is not a binding either.
    const off = buildProcessSkeleton(source("SET HANDLER lo_log->on_released FOR lo_order ACTIVATION ' '."));
    expect(at(off, 14).map((n) => n.kind)).toEqual(['call-opaque']);

    // QA review of 3fae0f200cec (05f4cc9b4009): the binding must be in force
    // at the RAISE. Registered only after the call that raises: opaque.
    const late = buildProcessSkeleton(source('lo_order->release( 1 ).')
      .replace(/\n {2}lo_order->release\( 1 \)\.$/, '\n  SET HANDLER lo_log->on_released FOR lo_order.'));
    expect(at(late, 14).map((n) => n.kind)).toEqual(['call-opaque']);
    // Registered, then switched off before the RAISE: opaque.
    const switchedOff = buildProcessSkeleton(source(
      "SET HANDLER lo_log->on_released FOR lo_order.\n  SET HANDLER lo_log->on_released FOR lo_order ACTIVATION ' '."));
    expect(at(switchedOff, 14).map((n) => n.kind)).toEqual(['call-opaque']);
    // An activation the reader cannot pin to 'X' may switch it off: opaque.
    const variable = buildProcessSkeleton(source('SET HANDLER lo_log->on_released FOR lo_order ACTIVATION gv_on.'));
    expect(at(variable, 14).map((n) => n.kind)).toEqual(['call-opaque']);
    // QA review of 4b19e798aa85 (9311b96162e2): a registration inside a
    // branch may not run — past ENDIF the RAISE stays opaque.
    const conditional = buildProcessSkeleton(source(
      'IF lo_order IS BOUND.\n    SET HANDLER lo_log->on_released FOR lo_order.\n  ENDIF.'));
    expect(at(conditional, 14).map((n) => n.kind)).toEqual(['call-opaque']);
    // The same inside a loop body.
    const looped = buildProcessSkeleton(source(
      'DO 1 TIMES.\n    SET HANDLER lo_log->on_released FOR lo_order.\n  ENDDO.'));
    expect(at(looped, 14).map((n) => n.kind)).toEqual(['call-opaque']);
    // Registration and RAISE in the same branch: it holds there.
    const sameBranch = buildProcessSkeleton(source(
      'IF lo_order IS BOUND.\n    SET HANDLER lo_log->on_released FOR lo_order.\n    lo_order->release( 2 ).\n  ENDIF.'));
    expect(at(sameBranch, 14).map((n) => n.kind)).toEqual(['sub-process']);
    // QA review of 58f29a1ef618 (0d7a5847a0ca): the arms exclude each other —
    // a registration in one arm is not in force in the other.
    const otherArm = buildProcessSkeleton(source(
      'IF lo_order IS BOUND.\n    SET HANDLER lo_log->on_released FOR lo_order.\n  ELSE.\n'
      + '    lo_order->release( 2 ).\n  ENDIF.'));
    expect(at(otherArm, 14).map((n) => n.kind)).toEqual(['call-opaque']);
    const otherWhen = buildProcessSkeleton(source(
      "CASE sy-ucomm.\n    WHEN 'LOG'.\n      SET HANDLER lo_log->on_released FOR lo_order.\n"
      + "    WHEN 'REL'.\n      lo_order->release( 2 ).\n  ENDCASE."));
    expect(at(otherWhen, 14).map((n) => n.kind)).toEqual(['call-opaque']);
    const otherCatch = buildProcessSkeleton(source(
      'TRY.\n    SET HANDLER lo_log->on_released FOR lo_order.\n    lo_order->check( ).\n'
      + '  CATCH cx_root.\n    lo_order->release( 2 ).\n  ENDTRY.'));
    expect(at(otherCatch, 14).map((n) => n.kind)).toEqual(['call-opaque']);
    // A routine that can leave before its SET HANDLER does not register for
    // its caller; one that cannot, does.
    const viaForm = (body: string) => buildProcessSkeleton(`${source('PERFORM register.')}
FORM register.
${body}
  SET HANDLER lo_log->on_released FOR lo_order.
ENDFORM.`);
    expect(at(viaForm('  CHECK lo_order IS BOUND.'), 14).map((n) => n.kind)).toEqual(['call-opaque']);
    expect(at(viaForm("  WRITE / 'register'."), 14).map((n) => n.kind)).toEqual(['sub-process']);
    // A registration holds within one run: two function modules are called on
    // their own, the event blocks of a report run one after another.
    const classes = source('').split('\n').slice(1, 26).join('\n');
    const pool = (a: string, b: string) => buildProcessSkeleton([
      'FUNCTION-POOL zevents.',
      'DATA: lo_order TYPE REF TO lcl_order, lo_log TYPE REF TO lcl_log.',
      classes,
      'FUNCTION z_first.', a, 'ENDFUNCTION.',
      'FUNCTION z_second.', b, 'ENDFUNCTION.',
    ].join('\n'));
    const register = '  SET HANDLER lo_log->on_released FOR lo_order.';
    const raise = '  lo_order->release( 1 ).';
    expect(at(pool(register, raise), 15).map((n) => n.kind)).toEqual(['call-opaque']);
    expect(at(pool(`${register}\n${raise}`, "  WRITE / 'x'."), 15).map((n) => n.kind)).toEqual(['sub-process']);
    const report = (first: string, second: string) => buildProcessSkeleton([
      'REPORT zevents_run.',
      'DATA: lo_order TYPE REF TO lcl_order, lo_log TYPE REF TO lcl_log.',
      classes,
      first, second,
    ].join('\n'));
    // INITIALIZATION runs before START-OF-SELECTION, wherever it is written.
    expect(at(report(`START-OF-SELECTION.\n${raise}`, `INITIALIZATION.\n${register}`), 15).map((n) => n.kind))
      .toEqual(['sub-process']);
    // …but not past a way out of the block that registers.
    expect(at(report(`START-OF-SELECTION.\n${raise}`, `INITIALIZATION.\n  CHECK sy-batch = abap_false.\n${register}`), 15)
      .map((n) => n.kind)).toEqual(['call-opaque']);
    // And the explicit 'X' is a registration like the bare one.
    const explicit = buildProcessSkeleton(source("SET HANDLER lo_log->on_released FOR lo_order ACTIVATION 'X'."));
    expect(at(explicit, 14).map((n) => n.kind)).toEqual(['sub-process']);
  });

  test('a handler SET HANDLER registers for an event of a class outside the source is an entry, trigger the event', () => {
    // §5.8 draws a start event where the source says something outside its
    // own flow calls a routine — the same evidence as `ON END OF TASK`: the
    // registration names the routine, the declaration names the event. No
    // `RAISE EVENT` of this source can run it. Written for this test.
    const source = (registration: string) => [
      'REPORT zgrid_click.', //                                                               1
      'CLASS lcl_events DEFINITION.', //                                                      2
      '  PUBLIC SECTION.', //                                                                 3
      '    METHODS on_double_click FOR EVENT double_click OF cl_gui_alv_grid IMPORTING e_row.', // 4
      'ENDCLASS.', //                                                                         5
      'CLASS lcl_events IMPLEMENTATION.', //                                                  6
      '  METHOD on_double_click.', //                                                         7
      '    READ TABLE gt_order INTO DATA(ls_order) INDEX e_row-index.', //                    8
      "    SET PARAMETER ID 'AUN' FIELD ls_order-vbeln.", //                                  9
      "    CALL TRANSACTION 'VA03' AND SKIP FIRST SCREEN.", //                                10
      '  ENDMETHOD.', //                                                                      11
      'ENDCLASS.', //                                                                         12
      'START-OF-SELECTION.', //                                                               13
      '  SELECT * FROM vbak INTO TABLE @gt_order UP TO 50 ROWS.', //                          14
      '  DATA(lo_events) = NEW lcl_events( ).', //                                            15
      `  ${registration}`, //                                                                 16
      '  CALL SCREEN 100.', //                                                                17
    ].join('\n');
    const starts = (s: ProcessSkeleton) => s.nodes.filter((n) => n.kind === 'start' && n.detail?.origin)
      .map((n) => [n.label, n.anchor?.lineStart, n.detail?.origin, n.detail?.trigger]);

    const registered = buildProcessSkeleton(source('SET HANDLER lo_events->on_double_click FOR go_grid.'));
    expect(starts(registered)).toEqual([
      ['START-OF-SELECTION', 13, 'event', undefined],
      ['on_double_click', 7, 'callback', 'EVENT DOUBLE_CLICK OF CL_GUI_ALV_GRID'],
    ]);
    expect(registered.nodes.some((n) => n.kind === 'transaction' && n.anchor?.lineStart === 10)).toBe(true);
    // The event is written down, so the trigger is not "not determined".
    expect(registered.notes.filter((n) => n.reason === 'entry-trigger-not-determined')).toEqual([]);

    // Declared but not registered: nothing says the method ever runs.
    const declared = buildProcessSkeleton(source('WRITE / lo_events.'));
    expect(starts(declared)).toEqual([['START-OF-SELECTION', 13, 'event', undefined]]);

    // QA review of 3fae0f200cec (05f4cc9b4009): a handler the source may
    // switch off is not an entry either, and a registration no walk passes
    // (a FORM nothing performs) registers nothing.
    const off = buildProcessSkeleton(source(
      "SET HANDLER lo_events->on_double_click FOR go_grid.\n  SET HANDLER lo_events->on_double_click FOR go_grid ACTIVATION space."));
    expect(starts(off)).toEqual([['START-OF-SELECTION', 13, 'event', undefined]]);
    const unwalked = buildProcessSkeleton(`${source('WRITE / lo_events.')}
FORM never_performed.
  SET HANDLER lo_events->on_double_click FOR go_grid.
ENDFORM.`);
    expect(starts(unwalked)).toEqual([['START-OF-SELECTION', 13, 'event', undefined]]);
  });

  test('LEAVE TO SCREEN and LEAVE LIST-PROCESSING end the step where they stand; LEAVE TO LIST-PROCESSING does not', () => {
    // §5.8 / ADR-054: "every way out ends where it goes out". Both
    // statements leave the dialog step on the spot — the statement after them
    // never runs. Written for this test.
    const pool = [
      'PROGRAM zleave_screen.', //                                        1
      'MODULE user_command_0100 INPUT.', //                               2
      '  CASE sy-ucomm.', //                                              3
      "    WHEN 'BACK'.", //                                              4
      '      LEAVE TO SCREEN 0.', //                                      5
      "    WHEN 'SAVE'.", //                                              6
      "      UPDATE zorder SET status = 'S' WHERE id = @gv_id.", //       7
      '  ENDCASE.', //                                                    8
      "  CALL FUNCTION 'Z_NOTIFY_SALES'.", //                             9
      'ENDMODULE.', //                                                    10
    ].join('\n');
    const skeleton = buildProcessSkeleton(pool);
    const early = skeleton.nodes.filter((n) => n.detail?.early === true);
    expect(early.map((n) => [n.kind, n.label, n.anchor?.lineStart])).toEqual([['end', 'LEAVE TO SCREEN', 5]]);
    const into = skeleton.edges.filter((e) => e.to === early[0].id);
    expect(into.map((e) => [e.condition, e.reason])).toEqual([["'BACK'", 'leave-screen']]);
    // The call after the CASE is not reached from the BACK arm any more.
    const call = skeleton.nodes.find((n) => n.anchor?.lineStart === 9);
    const fromBack = skeleton.edges.filter((e) => e.to === call?.id && e.condition === "'BACK'");
    expect(fromBack).toEqual([]);

    // QA review of ca7373c0cee0 (d6615cfbdbaa): the short spelling `LEAVE
    // SCREEN` leaves the step just the same — held on its own.
    const plain = buildProcessSkeleton(pool.replace('LEAVE TO SCREEN 0.', 'LEAVE SCREEN.'));
    const plainEarly = plain.nodes.filter((n) => n.detail?.early === true);
    expect(plainEarly.map((n) => [n.kind, n.label, n.anchor?.lineStart])).toEqual([['end', 'LEAVE SCREEN', 5]]);
    expect(plain.edges.filter((e) => e.from === plainEarly[0].id)).toEqual([]);
    const plainCall = plain.nodes.find((n) => n.anchor?.lineStart === 9);
    expect(plain.edges.filter((e) => e.to === plainCall?.id && e.condition === "'BACK'")).toEqual([]);

    const report = (leave: string) => [
      'REPORT zleave_list.', //                                           1
      'END-OF-SELECTION.', //                                             2
      '  SELECT * FROM zorder INTO TABLE @DATA(lt_order).', //            3
      '  IF lt_order IS INITIAL.', //                                     4
      `    ${leave}`, //                                                  5
      '  ENDIF.', //                                                      6
      "  CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY'.", //                     7
    ].join('\n');
    const list = buildProcessSkeleton(report('LEAVE LIST-PROCESSING.'));
    expect(list.nodes.filter((n) => n.detail?.early === true).map((n) => [n.label, n.anchor?.lineStart]))
      .toEqual([['LEAVE LIST-PROCESSING', 5]]);
    // `LEAVE TO LIST-PROCESSING` only switches the output to a list: no end.
    const toList = buildProcessSkeleton(report('LEAVE TO LIST-PROCESSING.'));
    expect(toList.nodes.filter((n) => n.detail?.early === true)).toEqual([]);
    expect(toList.nodes.filter((n) => n.kind === 'end')).toHaveLength(1);
  });

  test('events are not steps: first look, "Ask this case" and the map count what they counted', () => {
    const skeleton = buildProcessSkeleton(RELEASE);
    const stage = processStage(skeleton);
    const figure = (key: string) => stage.figures.find((f) => f.key === key)?.value;
    // Steps: the sub-process, the WRITE, the read, the write and the call —
    // not the two starts and not the three ends.
    expect(figure('steps')).toBe('5');
    expect(figure('decisions')).toBe('1');
    // One way into the program; the plane's start is not a second one.
    expect(figure('starts')).toBe('1');
    expect(figure('ends')).toBe('3');

    const answer = preAnsweredQuestion(skeleton, deriveBusinessRules(RELEASE));
    if (answer.kind !== 'answered') throw new Error('the IF should be answered in advance');
    expect(skeleton.nodes.find((n) => n.id === answer.nodeId)?.kind).toBe('gateway');
    const ending = answer.branches.find((b) => b.condition === 'ls_vbak-lifsk IS NOT INITIAL');
    expect([ending?.target, ending?.endsFlow]).toEqual(['RETURN', true]);

    expect(mapOf(RELEASE).overview).toBe('Process with 5 steps and 1 decision point.');
  });
});

test('a CLEANUP passes the exception on: its end is never the statement after ENDTRY (codex code-engine-04)', () => {
  // The inner TRY catches nothing; its CLEANUP releases the reservation while
  // the exception goes on to the outer CATCH. Before the fix the cleanup's last
  // step led to Z_POST — a release followed by a successful posting, which
  // ABAP never runs.
  const skeleton = buildProcessSkeleton([
    'REPORT z_cleanup.',
    'START-OF-SELECTION.',
    '  TRY.',
    '      TRY.',
    "          CALL FUNCTION 'Z_RESERVE'.",
    '        CLEANUP.',
    "          CALL FUNCTION 'Z_RELEASE'.",
    '      ENDTRY.',
    "      CALL FUNCTION 'Z_POST'.",
    '    CATCH cx_root.',
    "      CALL FUNCTION 'Z_LOG'.",
    '  ENDTRY.',
  ].join('\n'));
  const byLabel = (label: string) => skeleton.nodes.find((n) => n.label === label && n.kind !== 'error-boundary')!;
  const release = byLabel('Z_RELEASE');
  const post = byLabel('Z_POST');
  const after = skeleton.edges.filter((e) => e.from === release.id).map((e) => skeleton.nodes.find((n) => n.id === e.to)!);
  expect(after.map((n) => n.id)).not.toContain(post.id);
  expect(after.map((n) => [n.kind, n.anchor?.lineStart])).toEqual([['end-error', 6]]);
  // A CATCH still joins the flow after its ENDTRY.
  const log = byLabel('Z_LOG');
  const afterLog = skeleton.edges.filter((e) => e.from === log.id).map((e) => skeleton.nodes.find((n) => n.id === e.to)!.kind);
  expect(afterLog).toEqual(['end']);
});

/* ================================================================== *
 * Engine 4 (3.6.0): rules it keeps differently by decision, and the ones it does not keep yet
 * ================================================================== */

test.describe("engine 4 (3.6.0) beside today's rules", () => {
  test('F20 (owner 25.11.2026, as built): a routine whose only step is a call on a method outside the source is folded', () => {
    const skeleton = buildProcessSkeleton([
      'REPORT zopaque_only.',
      'CLASS lcl_sync DEFINITION.',
      '  PUBLIC SECTION.',
      '    METHODS push IMPORTING io_api TYPE REF TO zif_remote_api.',
      'ENDCLASS.',
      'CLASS lcl_sync IMPLEMENTATION.',
      '  METHOD push.',
      '    io_api->transmit( ).',
      '  ENDMETHOD.',
      'ENDCLASS.',
      'START-OF-SELECTION.',
      '  DATA(lo_sync) = NEW lcl_sync( ).',
      '  lo_sync->push( go_api ).',
      "  WRITE / 'done'.",
    ].join('\n'), { engineVersion: ENGINE4 });
    // Today (pinned above against 3.5.8) draws PUSH as an opaque call with a level; engine 4 folds it and goes on.
    expect(skeleton.nodes.filter((n) => n.anchor?.lineStart === 13)).toEqual([]);
    expect(skeleton.nodes.filter((n) => n.anchor?.lineStart === 8)).toEqual([]);
    expect(skeleton.nodes.some((n) => n.kind === 'output' && n.anchor?.lineStart === 14)).toBe(true);
  });

  // Two gaps of 13.12.2026 closed by the QA round of 3.6.0 (c4a661f24614, f3e73d724213): engine 4 keeps both rules,
  // with today's map of the same source.
  test("a macro's effect is drawn where the macro is used (rule 2), as today", () => {
    const src = [
      'REPORT z_macro.',
      'DEFINE log_it.',
      "  UPDATE zlog SET note = &1.",
      'END-OF-DEFINITION.',
      'START-OF-SELECTION.',
      '  PERFORM work.',
      'FORM work.',
      "  log_it 'started'.",
      'ENDFORM.',
    ].join('\n');
    const skeleton = buildProcessSkeleton(src, { engineVersion: ENGINE4 });
    const write = skeleton.nodes.find((n) => n.kind === 'write' && n.anchor?.lineStart === 8);
    expect(write?.label).toBe('ZLOG');
    expect(write?.region).toBe('form:WORK');
    expect(write?.anchor?.secondary).toMatchObject({ lineStart: 3, reason: 'macro-definition' });
    expect(skeleton.nodes.find((n) => n.anchor?.lineStart === 6 && n.kind === 'write')?.expandsTo).toBe('form:WORK');
    const before = buildProcessSkeleton(src, { engineVersion: BEFORE_360 });
    const shape = (sk: typeof skeleton) => sk.nodes.map((n) => `${n.id} ${n.kind} ${n.label} ${n.region} ${n.expandsTo ?? ''}`).sort();
    expect(shape(skeleton)).toEqual(shape(before));
  });

  test('a call on a receiver of unknown type reaches the method of that name in a bare excerpt (2.14), as today', () => {
    const bare = buildProcessSkeleton(BARE_METHODS, { engineVersion: ENGINE4 });
    expect(bare.nodes.filter((n) => n.anchor?.lineStart === 2).map((n) => n.kind)).not.toContain('call-opaque');
    expect(bare.nodes.find((n) => n.anchor?.lineStart === 2)?.expandsTo).toBe('method:=>SAVE_ORDER');
    expect(bare.nodes.some((n) => n.kind === 'write' && n.label === 'ZORDER' && n.region === 'method:=>SAVE_ORDER')).toBe(true);
  });
});
