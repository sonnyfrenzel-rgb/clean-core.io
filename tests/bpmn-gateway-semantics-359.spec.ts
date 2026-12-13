import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { buildBpmnExportFromSource } from '../lib/bpmn/export';
import { ENGINE_READS_359_FROM } from '../lib/abap/engine-reads-359-gate';
import { pinnedExamplePath } from './helpers/starter-example-files';
import { buildProcessMapModel } from '../lib/process-map';
import { applyNaming, namingContextOf } from '../lib/process-naming';
import { buildNavigation, readRunSwitches, runVariant } from '../lib/process-navigation';

/**
 * Release 3.5.9 — what the exported BPMN 2.0 file *does*, evaluated the way the standard evaluates it (external
 * review A4-1, A4-2; `ExportModelOptions.exactBranches` and `ExportFlow.formal` in `lib/bpmn/model.ts`).
 *
 * Every file is read back with `bpmn-moddle` and played as a token game by the rules of BPMN 2.0 (§13.3): out of an
 * exclusive gateway the first conditional flow in document order whose `conditionExpression` holds, else its default;
 * out of an activity or an event *every* flow whose condition holds (an implicit inclusive split), every flow without
 * one, and the default only when no condition holds. The conditions are evaluated as ABAP evaluates them — `NOT`,
 * `AND`, `OR`, parentheses, `= 'X'`, `= abap_true`, `IS INITIAL`. For each position of the program's switches the
 * table says which steps run, how often, and how many tokens end; the expectation is the program's own control flow.
 */

interface ModdleElement {
  $type: string;
  id: string;
  name?: string;
  $instanceOf(type: string): boolean;
  [key: string]: unknown;
}

async function parse(xml: string): Promise<ModdleElement> {
  const loaded = (await import('bpmn-moddle')) as unknown as {
    BpmnModdle: new () => { fromXML(xml: string): Promise<{ rootElement: ModdleElement; warnings: unknown[] }> };
  };
  const { rootElement, warnings } = await new loaded.BpmnModdle().fromXML(xml);
  expect(warnings).toEqual([]);
  return rootElement;
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

function topProcess(definitions: ModdleElement): ModdleElement {
  return list<ModdleElement>(definitions.rootElements).find((r) => r.$type === 'bpmn:Process')!;
}

function everyFlow(container: ModdleElement): ModdleElement[] {
  const out: ModdleElement[] = [];
  for (const e of list<ModdleElement>(container.flowElements)) {
    if (e.$type === 'bpmn:SequenceFlow') out.push(e);
    if (e.$instanceOf('bpmn:SubProcess')) out.push(...everyFlow(e));
  }
  return out;
}

const expressionOf = (flow: ModdleElement): string | null =>
  (flow.conditionExpression as { body?: string } | undefined)?.body ?? null;

/* ------------------------------------------------------------------ *
 * An evaluator for the conditions the engine writes
 * ------------------------------------------------------------------ */

type Switches = Record<string, boolean>;

function evaluate(condition: string, on: Switches): boolean {
  const tokens = condition.match(/'[^']*'|\(|\)|[^\s()]+/g) ?? [];
  let at = 0;
  const peek = () => tokens[at]?.toUpperCase();
  const or = (): boolean => {
    let value = and();
    while (peek() === 'OR') { at += 1; const right = and(); value = value || right; }
    return value;
  };
  const and = (): boolean => {
    let value = not();
    while (peek() === 'AND') { at += 1; const right = not(); value = value && right; }
    return value;
  };
  const not = (): boolean => {
    if (peek() === 'NOT') { at += 1; return !not(); }
    if (peek() === '(') {
      at += 1;
      const value = or();
      expect(tokens[at], `closing parenthesis in ${condition}`).toBe(')');
      at += 1;
      return value;
    }
    const name = tokens[at++].toLowerCase();
    expect(name in on, `switch ${name} of ${condition} is in the table`).toBe(true);
    if (peek() === 'IS') {
      at += 1;
      const negated = peek() === 'NOT';
      if (negated) at += 1;
      expect(peek()).toBe('INITIAL');
      at += 1;
      return negated ? on[name] : !on[name];
    }
    expect(peek(), `comparison in ${condition}`).toBe('=');
    at += 1;
    const literal = tokens[at++].toLowerCase();
    const isTrue = literal === 'abap_true' || literal === "'x'";
    expect(isTrue || literal === 'abap_false' || literal === "' '", `literal in ${condition}`).toBe(true);
    return on[name] === isTrue;
  };
  const value = or();
  expect(at, `the whole of ${condition} was read`).toBe(tokens.length);
  return value;
}

/* ------------------------------------------------------------------ *
 * The token game
 * ------------------------------------------------------------------ */

interface Played {
  /** Element id → how many tokens arrived at it. */
  visits: Map<string, number>;
  /** Tokens that reached an end event. */
  ended: number;
  /** Tokens that stopped at an element no flow led out of that is not an end — a dead end in the file. */
  stuck: string[];
}

function play(container: ModdleElement, on: Switches): Played {
  const elements = list<ModdleElement>(container.flowElements);
  const flows = elements.filter((e) => e.$type === 'bpmn:SequenceFlow');
  const outOf = (id: string) => flows.filter((f) => (f.sourceRef as ModdleElement).id === id);
  const visits = new Map<string, number>();
  const stuck: string[] = [];
  let ended = 0;
  const queue = elements.filter((e) => e.$type === 'bpmn:StartEvent').map((e) => e.id);
  expect(queue.length, 'one start event').toBe(1);
  for (let steps = 0; queue.length; steps += 1) {
    expect(steps, 'the game ends').toBeLessThan(1000);
    const id = queue.shift()!;
    visits.set(id, (visits.get(id) ?? 0) + 1);
    const element = elements.find((e) => e.id === id)!;
    const outs = outOf(id);
    if (element.$type === 'bpmn:EndEvent') { ended += 1; continue; }
    if (!outs.length) { stuck.push(id); continue; }
    const fallback = (element.default as ModdleElement | undefined)?.id;
    const holds = (f: ModdleElement) => { const c = expressionOf(f); return c === null || evaluate(c, on); };
    let taken: ModdleElement[];
    if (element.$type === 'bpmn:ExclusiveGateway') {
      const first = outs.find((f) => f.id !== fallback && holds(f));
      taken = first ? [first] : outs.filter((f) => f.id === fallback);
    } else if (element.$type === 'bpmn:ParallelGateway') {
      taken = outs;
    } else {
      const conditional = outs.filter((f) => f.id !== fallback && expressionOf(f) !== null);
      const plain = outs.filter((f) => f.id !== fallback && expressionOf(f) === null);
      const held = conditional.filter(holds);
      taken = [...plain, ...held, ...(held.length || !conditional.length ? [] : outs.filter((f) => f.id === fallback))];
    }
    if (!taken.length) stuck.push(id);
    for (const f of taken) queue.push((f.targetRef as ModdleElement).id);
  }
  return { visits, ended, stuck };
}

function positions(names: string[]): Switches[] {
  return Array.from({ length: 2 ** names.length }, (_, i) =>
    Object.fromEntries(names.map((n, bit) => [n, ((i >> bit) & 1) === 1])));
}

const named = (container: ModdleElement, pattern: RegExp): string[] =>
  list<ModdleElement>(container.flowElements)
    .filter((e) => e.$type !== 'bpmn:SequenceFlow' && pattern.test(`${e.name ?? ''} ${traceName(e)}`))
    .map((e) => e.id);

function traceName(e: ModdleElement): string {
  const values = (e.extensionElements as { values?: Array<Record<string, string>> } | undefined)?.values ?? [];
  return values.find((v) => v.$type === 'cc:trace')?.technicalName ?? '';
}

const OLD = '3.5.8';
const NEW = ENGINE_READS_359_FROM;
const NAMES = ['technical', 'plain'] as const;

async function exported(source: string, engine: string, names: 'technical' | 'plain'): Promise<ModdleElement> {
  const { xml } = buildBpmnExportFromSource(source, {
    processName: 'ZT', sourceFileName: 'zt.abap', exporterVersion: engine, names,
  });
  return parse(xml);
}

/* ================================================================== *
 * A4-2 — the file never evaluates a display label
 * ================================================================== */

const FIVE_CHECKS = `REPORT zt.
PARAMETERS: p_a TYPE c, p_b TYPE c, p_c TYPE c, p_d TYPE c, p_e TYPE c.
START-OF-SELECTION.
  IF p_a IS INITIAL. MESSAGE 'a' TYPE 'S'. RETURN. ENDIF.
  IF p_b IS INITIAL. MESSAGE 'b' TYPE 'S'. RETURN. ENDIF.
  IF p_c IS INITIAL. RETURN. ENDIF.
  IF p_d IS INITIAL. RETURN. ENDIF.
  IF p_e IS INITIAL. RETURN. ENDIF.
  CALL FUNCTION 'BAPI_PO_CREATE1'.
`;

test.describe('A4-2: a condition cut to fit the map is never the condition of the file', () => {
  for (const engine of [OLD, NEW]) {
    for (const names of NAMES) {
      test(`five collapsed checks, engine ${engine}, ${names} names`, async () => {
        const process = topProcess(await exported(FIVE_CHECKS, engine, names));
        const flows = everyFlow(process);
        for (const flow of flows) {
          const body = expressionOf(flow);
          if (body === null) continue;
          expect(body, flow.id).not.toMatch(/more\)|…/);
        }
        // The way out names every check, in the file; the map's label may stay short.
        const failed = flows.find((f) => /__fl-failed$/.test(f.id))!;
        expect(failed, 'the checks are collapsed').toBeTruthy();
        expect(expressionOf(failed)).toBe('p_a IS INITIAL OR p_b IS INITIAL OR p_c IS INITIAL OR p_d IS INITIAL OR p_e IS INITIAL');
        expect(failed.name, 'the map draws a short label').not.toBe(expressionOf(failed));
        const documentation = list<{ text: string }>(failed.documentation).map((d) => d.text).join(' ');
        expect(documentation).toContain('p_e IS INITIAL');
      });
    }
  }
});

/* ================================================================== *
 * A4-1 — the truth tables
 * ================================================================== */

/** The shape of the 1,000-line example's tail: a routine, then two routines that each open with a run switch. */
const TWO_SWITCHES = `REPORT zt.
PARAMETERS: p_down AS CHECKBOX, p_mail AS CHECKBOX.
DATA ls_log TYPE ztlog.
START-OF-SELECTION.
  PERFORM persist_run_log.
  PERFORM download_result_file.
  PERFORM send_summary_mail.

FORM persist_run_log.
  INSERT ztlog FROM ls_log.
ENDFORM.

FORM download_result_file.
  CHECK p_down = abap_true.
  CALL FUNCTION 'GUI_DOWNLOAD'.
ENDFORM.

FORM send_summary_mail.
  CHECK p_mail = abap_true.
  CALL FUNCTION 'SO_NEW_DOCUMENT_SEND_API1'.
ENDFORM.
`;

test.describe('A4-1: two folded run switches in a row', () => {
  for (const names of NAMES) {
    test(`engine ${NEW}, ${names} names: every position runs each guarded step once when its switch is on, and ends once`, async () => {
      const process = topProcess(await exported(TWO_SWITCHES, NEW, names));
      const download = named(process, /DOWNLOAD_RESULT_FILE/i);
      const mail = named(process, /SEND_SUMMARY_MAIL/i);
      expect(download.length).toBe(1);
      expect(mail.length).toBe(1);
      const table: string[] = [];
      for (const on of positions(['p_down', 'p_mail'])) {
        const run = play(process, on);
        table.push(`down=${+on.p_down} mail=${+on.p_mail}: download ${run.visits.get(download[0]) ?? 0}, mail ${run.visits.get(mail[0]) ?? 0}, ended ${run.ended}`);
        expect(run.stuck, JSON.stringify(on)).toEqual([]);
        expect(run.visits.get(download[0]) ?? 0, JSON.stringify(on)).toBe(on.p_down ? 1 : 0);
        expect(run.visits.get(mail[0]) ?? 0, JSON.stringify(on)).toBe(on.p_mail ? 1 : 0);
        expect(run.ended, JSON.stringify(on)).toBe(1);
      }
      expect(table).toEqual([
        'down=0 mail=0: download 0, mail 0, ended 1',
        'down=1 mail=0: download 1, mail 0, ended 1',
        'down=0 mail=1: download 0, mail 1, ended 1',
        'down=1 mail=1: download 1, mail 1, ended 1',
      ]);
    });
  }

  test(`engine ${NEW}: a switch with an OR of its own is one operand of the AND`, async () => {
    const source = TWO_SWITCHES
      .replace('PARAMETERS: p_down AS CHECKBOX, p_mail AS CHECKBOX.', 'PARAMETERS: p_down AS CHECKBOX, p_mail AS CHECKBOX, p_force AS CHECKBOX.')
      .replace('CHECK p_mail = abap_true.', 'CHECK p_mail = abap_true OR p_force = abap_true.');
    const process = topProcess(await exported(source, NEW, 'technical'));
    const mail = named(process, /SEND_SUMMARY_MAIL/i);
    expect(mail.length).toBe(1);
    expect(everyFlow(process).map(expressionOf)).toContain('NOT ( p_down = abap_true ) AND ( p_mail = abap_true OR p_force = abap_true )');
    for (const on of positions(['p_down', 'p_mail', 'p_force'])) {
      const run = play(process, on);
      expect(run.stuck, JSON.stringify(on)).toEqual([]);
      expect(run.visits.get(mail[0]) ?? 0, JSON.stringify(on)).toBe(on.p_mail || on.p_force ? 1 : 0);
      expect(run.ended, JSON.stringify(on)).toBe(1);
    }
  });

  test(`engine ${OLD} keeps the map it was drawn with: out of the routine the file still sends two tokens`, async () => {
    // The reading of every engine before 3.5.9, pinned so the gate is visible: with both switches on the mail is
    // reached twice and the run ends twice — exact only for a reader that took the first true flow, as an exclusive
    // gateway does, which BPMN does not do out of an activity.
    const process = topProcess(await exported(TWO_SWITCHES, OLD, 'technical'));
    const mail = named(process, /SEND_SUMMARY_MAIL/i)[0];
    const run = play(process, { p_down: true, p_mail: true });
    expect(run.visits.get(mail)).toBe(2);
    expect(run.ended).toBe(2);
  });

  test(`engine ${NEW}: the map still draws the switch, the file writes what excludes the other way`, async () => {
    const process = topProcess(await exported(TWO_SWITCHES, NEW, 'technical'));
    const bypasses = everyFlow(process).filter((f) => /^bp-/.test(f.id));
    const written = bypasses.map((f) => `${f.name} => ${expressionOf(f)}`).sort();
    expect(written).toEqual([
      'NOT ( p_mail = abap_true ) => NOT ( p_down = abap_true ) AND NOT ( p_mail = abap_true )',
      'NOT ( p_mail = abap_true ) => NOT ( p_mail = abap_true )',
      'p_mail = abap_true => NOT ( p_down = abap_true ) AND p_mail = abap_true',
    ]);
  });
});

test.describe('A4-1: out of every element of the 1,000-line example the conditional flows exclude one another', () => {
  // The property the token game needs, checked on the shipped example's own switches: under every position of the
  // switches its conditions name, at most one conditional flow out of an activity or an event holds.
  const source = readFileSync(pinnedExamplePath('ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap'), 'utf8');
  for (const names of NAMES) {
    test(`engine ${NEW}, ${names} names`, async () => {
      const { xml } = buildBpmnExportFromSource(source, {
        processName: 'ZLEGACY', sourceFileName: 'zlegacy.abap', exporterVersion: NEW, names,
      });
      const definitions = await parse(xml);
      const flows = everyFlow(topProcess(definitions));
      const bySource = new Map<string, ModdleElement[]>();
      for (const f of flows) {
        const source = f.sourceRef as ModdleElement;
        if (source.$type.endsWith('Gateway') || expressionOf(f) === null) continue;
        bySource.set(source.id, [...(bySource.get(source.id) ?? []), f]);
      }
      const SWITCH = /^\s*(?:NOT \( )?(p_\w+) = abap_true(?: \))?\s*$/i;
      let checked = 0;
      for (const [id, outs] of bySource) {
        if (outs.length < 2) continue;
        const conditions = outs.map((f) => expressionOf(f)!);
        const operands = conditions.flatMap((c) => c.split(/\s+AND\s+/));
        if (!operands.every((o) => SWITCH.test(o))) continue;
        const switches = [...new Set(operands.map((o) => SWITCH.exec(o)![1].toLowerCase()))];
        for (const on of positions(switches)) {
          const holding = conditions.filter((c) => evaluate(c, on));
          expect(holding.length, `${id} with ${JSON.stringify(on)}: ${conditions.join(' | ')}`).toBeLessThanOrEqual(1);
        }
        checked += 1;
      }
      expect(checked, 'the routine before the two guarded steps is among them').toBeGreaterThan(0);
    });
  }
});

/** A run of checks whose leaving arm is the `ELSE`: the way on carries the condition, the way out none. */
const ELSE_CHECKS = `REPORT zt.
PARAMETERS: p_a TYPE c, p_b TYPE c, p_c TYPE c, p_d TYPE c.
START-OF-SELECTION.
  IF p_a = 'X'. ELSE. RETURN. ENDIF.
  IF p_b = 'X'. ELSE. RETURN. ENDIF.
  IF p_c = 'X'. ELSE. RETURN. ENDIF.
  IF p_d = 'X'. ELSE. RETURN. ENDIF.
  CALL FUNCTION 'BAPI_PO_CREATE1'.
`;

test.describe('A4-1: a run of collapsed checks', () => {
  for (const [label, source, switches] of [
    ['leaving arm is the THEN', FIVE_CHECKS, ['p_a', 'p_b', 'p_c', 'p_d', 'p_e']],
    ['leaving arm is the ELSE', ELSE_CHECKS, ['p_a', 'p_b', 'p_c', 'p_d']],
  ] as const) {
    for (const names of NAMES) {
      test(`${label}, engine ${NEW}, ${names} names: the step runs exactly when every check passes`, async () => {
        const process = topProcess(await exported(source, NEW, names));
        expect(everyFlow(process).some((f) => /__fl-failed$/.test(f.id)), 'the checks are collapsed').toBe(true);
        const step = named(process, /BAPI_PO_CREATE1/i);
        expect(step.length).toBe(1);
        for (const on of positions([...switches])) {
          const run = play(process, on);
          const passes = switches.every((s) => on[s]);
          expect(run.stuck, JSON.stringify(on)).toEqual([]);
          expect(run.visits.get(step[0]) ?? 0, JSON.stringify(on)).toBe(passes ? 1 : 0);
          expect(run.ended, JSON.stringify(on)).toBe(1);
        }
      });
    }
  }

  test(`engine ${OLD} keeps its reading: with the ELSE leaving, the way on tested the last check only`, async () => {
    const process = topProcess(await exported(ELSE_CHECKS, OLD, 'technical'));
    const step = named(process, /BAPI_PO_CREATE1/i)[0];
    const run = play(process, { p_a: false, p_b: true, p_c: true, p_d: true });
    expect(run.visits.get(step)).toBe(1);
  });
});

test.describe('the run variants read the 3.5.9 conditions as they read the old ones', () => {
  // `runVariant` (`lib/process-navigation.ts`) reads each flow's condition from the file. From 3.5.9 a bypass carries
  // `NOT ( p_down = abap_true ) AND p_mail = abap_true`; read as one phrase, the `p_down` inside the `NOT` would be
  // taken as demanded on. Every single switch turned, and the positions the code declares, dim the same steps as the
  // reading of 3.5.8 — whose answers `tests/process-navigation.spec.ts` pins.
  test('the 1,000-line example, every switch', () => {
    const source = readFileSync(pinnedExamplePath('ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap'), 'utf8');
    const variants = (engine: string) => {
      const bpmn = buildBpmnExportFromSource(source, { processName: 'ZLEGACY', sourceFileName: 'zlegacy.abap', exporterVersion: engine });
      const model = buildProcessMapModel({ bpmn, named: applyNaming(namingContextOf(source), null, 'no-key'), fileName: 'zlegacy.abap' });
      const nav = buildNavigation(model);
      const switches = readRunSwitches(source, model);
      const declared = new Map(switches.map((entry) => [entry.name, entry.defaultOn ?? true]));
      const outlines = (positions: Map<string, boolean>) =>
        [...runVariant(model, nav, switches, positions).excluded].map((id) => nav.entries.get(id)?.outline).sort().join(' ');
      const out: Record<string, string> = { declared: outlines(declared) };
      for (const entry of switches) out[entry.name] = outlines(new Map(declared).set(entry.name, !declared.get(entry.name)));
      return out;
    };
    const before = variants(OLD);
    expect(Object.keys(before).sort()).toEqual(['declared', 'p_alv', 'p_bdc', 'p_down', 'p_mail', 'p_rfc', 'p_upd']);
    expect(variants(NEW)).toEqual(before);
  });

  test('an OR inside one operand of an AND leaves the switch in another; an OR outside every parenthesis takes it', () => {
    // QA review of ecb34036be57 (1d0127a86654): the whole condition was given up on the first `OR` anywhere in it.
    const source = ['REPORT zcc_q.', 'PARAMETERS: p_mail AS CHECKBOX DEFAULT abap_true,', '            p_x AS CHECKBOX,', '            p_y AS CHECKBOX.', ''].join(String.fromCharCode(10));
    const modelOf = (condition: string) =>
      ({ elements: [{ id: 'a', branches: [{ to: 'b', condition }] }, { id: 'b', branches: [] }] }) as unknown as Parameters<typeof readRunSwitches>[1];
    const named = (condition: string) => readRunSwitches(source, modelOf(condition)).map((s) => s.name).sort();
    expect(named("p_mail = abap_true AND ( status = 'A' OR status = 'B' )")).toEqual(['p_mail']);
    expect(named("( status = 'A' OR status = 'B' ) AND NOT ( p_mail = abap_true )")).toEqual(['p_mail']);
    // ABAP's AND binds tighter: `p_mail OR ( p_x AND p_y )` holds with p_x and p_y off, and with p_mail off.
    expect(named('p_mail = abap_true OR p_x = abap_true AND p_y = abap_true')).toEqual([]);
    expect(named("p_mail = abap_true AND ( p_x = abap_true OR p_y = abap_true )")).toEqual(['p_mail']);
  });
});
