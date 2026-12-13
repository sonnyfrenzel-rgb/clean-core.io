/**
 * ABAP Code Assessment Engine (v1.9.0)
 *
 * Extracts code inventory items, database table coupling, and computes
 * complexity / business-criticality scores from raw ABAP source code.
 */

import type { CodeInventoryItem, DataCouplingEntry } from '@/lib/types';
import { readTableDependencies, type DependencyRoute } from './table-dependencies';
import { maskComments, maskNonCode } from './statement-reader';
import { isSideBySideRoute } from '../sap-naming';
import { successorInContext } from './sap-api-catalog';
import { APP_VERSION } from '../version';
import { guidelineChecksApply } from './guideline-checks-gate';
import { precisionFixesApply } from './precision-fixes-gate';
import { readClaimsApply } from './read-claims-gate';
import { engineReads359Apply } from './engine-reads-359-gate';
import { isCustomerObject, isNamespacedObject } from './abcd-classification';

// Well-known SAP standard tables and their recommended API/CDS replacements
const STANDARD_TABLE_MAP: Record<string, string> = {
  'BSEG': 'Use CDS View I_JournalEntryItem',
  'BKPF': 'Use CDS View I_JournalEntry',
  'VBAK': 'Use API_SALES_ORDER_SRV or CDS I_SalesOrder',
  'VBAP': 'Use API_SALES_ORDER_SRV or CDS I_SalesOrderItem',
  'EKKO': 'Use API_PURCHASEORDER_PROCESS_SRV',
  'EKPO': 'Use API_PURCHASEORDER_PROCESS_SRV',
  'MARA': 'Use API_PRODUCT_SRV or CDS I_Product',
  'MARC': 'Use CDS I_ProductPlant',
  'MARD': 'Use CDS I_MaterialStock',
  'KNA1': 'Use API_BUSINESS_PARTNER or CDS I_Customer',
  'LFA1': 'Use API_BUSINESS_PARTNER or CDS I_Supplier',
  'LIKP': 'Use API_OUTBOUND_DELIVERY_SRV',
  'LIPS': 'Use API_OUTBOUND_DELIVERY_SRV',
  'AFKO': 'Use CDS I_ProductionOrder',
  // Internal order unless the program reads production order tables — then
  // `successorInContext` names the production order successor (PP review).
  'AUFK': 'Use CDS I_InternalOrder',
  'CDHDR': 'Use CDS I_ChangeDocument',
  'CDPOS': 'Use CDS I_ChangeDocumentItem',
  'T001': 'Use CDS I_CompanyCode',
  'T001W': 'Use CDS I_Plant',
  'MAKT': 'Use CDS I_ProductDescription',
  'ADRC': 'Use CDS I_Address',
  'BUT000': 'Use API_BUSINESS_PARTNER',
  'KONV': 'Use CDS I_PricingElement',
  'MSEG': 'Use CDS I_MaterialDocumentItem',
  'MKPF': 'Use CDS I_MaterialDocument',
};

/**
 * Extract ABAP object inventory from source code.
 */
export function extractCodeInventory(code: string): CodeInventoryItem[] {
  const items: CodeInventoryItem[] = [];
  const lines = code.split(/\r?\n/);

  // Track already-added names to avoid duplicates
  const seen = new Set<string>();

  for (const line of lines) {
    const trimmed = line.trim().toUpperCase();

    // CLASS ... DEFINITION | IMPLEMENTATION
    const classMatch = trimmed.match(/^CLASS\s+([\w/]+)\s+(DEFINITION|IMPLEMENTATION)/);
    if (classMatch && !seen.has(classMatch[1])) {
      seen.add(classMatch[1]);
      items.push({
        objectName: classMatch[1],
        type: 'Class',
        module: inferModule(classMatch[1]),
        criticality: classMatch[1].startsWith('Z') || classMatch[1].startsWith('Y') ? 'High' : 'Medium',
      });
    }

    // REPORT
    const reportMatch = trimmed.match(/^REPORT\s+([\w/]+)/);
    if (reportMatch && !seen.has(reportMatch[1])) {
      seen.add(reportMatch[1]);
      items.push({
        objectName: reportMatch[1],
        type: 'Report',
        module: inferModule(reportMatch[1]),
        criticality: 'Medium',
      });
    }

    // FUNCTION-POOL — the function group. `^FUNCTION\s` below cannot see it:
    // the hyphen is not a blank. The inventory type list has no function group,
    // so it is an 'Other' with the category saying which.
    const poolMatch = trimmed.match(/^FUNCTION-POOL\s+([\w/]+)/);
    if (poolMatch && !seen.has(poolMatch[1])) {
      seen.add(poolMatch[1]);
      items.push({
        objectName: poolMatch[1],
        type: 'Other',
        category: 'Function Group',
        module: inferModule(poolMatch[1]),
        criticality: poolMatch[1].startsWith('Z') || poolMatch[1].startsWith('Y') ? 'High' : 'Low',
      });
    }

    // FUNCTION
    const funcMatch = trimmed.match(/^FUNCTION\s+([\w/]+)/);
    if (funcMatch && !seen.has(funcMatch[1])) {
      seen.add(funcMatch[1]);
      items.push({
        objectName: funcMatch[1],
        type: 'Function Module',
        module: inferModule(funcMatch[1]),
        criticality: funcMatch[1].startsWith('Z') || funcMatch[1].startsWith('Y') ? 'High' : 'Low',
      });
    }

    // FORM ... ENDFORM
    const formMatch = trimmed.match(/^FORM\s+([\w/]+)/);
    if (formMatch && !seen.has(formMatch[1])) {
      seen.add(formMatch[1]);
      items.push({
        objectName: formMatch[1],
        type: 'Form Routine',
        module: inferModule(formMatch[1]),
        criticality: 'Low',
      });
    }

    // INTERFACE ... DEFINITION
    const ifaceMatch = trimmed.match(/^INTERFACE\s+([\w/]+)\s+/);
    if (ifaceMatch && !seen.has(ifaceMatch[1])) {
      seen.add(ifaceMatch[1]);
      items.push({
        objectName: ifaceMatch[1],
        type: 'Interface',
        module: inferModule(ifaceMatch[1]),
        criticality: 'Medium',
      });
    }

    // INCLUDE — the program include. `INCLUDE STRUCTURE kna1` and `INCLUDE TYPE`
    // are dictionary statements inside a TYPES block, and reading them here put
    // an object called STRUCTURE in the inventory (R29: not v1-R16's missing
    // include). The dependency they carry is a table dependency and is read by
    // `table-dependencies.ts`.
    const includeMatch = trimmed.match(/^INCLUDE\s+(?!STRUCTURE\b|TYPE\b)([\w/]+)/);
    if (includeMatch && !seen.has(includeMatch[1])) {
      seen.add(includeMatch[1]);
      items.push({
        objectName: includeMatch[1],
        type: 'Include',
        module: inferModule(includeMatch[1]),
        criticality: 'Low',
      });
    }
  }

  return items;
}

/**
 * Extract database table coupling from ABAP source code.
 *
 * Which tables, and how, is read by `readTableDependencies` — the reader the
 * evidence engine uses too, so the two surfaces cannot disagree about whether
 * `gt_bp_data` is a table (it is a variable declared in the source) or whether
 * `FROM (lc_tab)` reads KNA1 (it does, `lc_tab` is a constant). This function
 * only aggregates: one entry per table, with its reads, writes and references.
 *
 * Two kinds of entry are new with 2.11 and both say what they are:
 *
 *   - `accessType: 'Reference'` — a dependency on the table's definition
 *     without a row read or written here (`TABLES`, `TYPE`, `INCLUDE
 *     STRUCTURE`, a logical-database node, another program's global field).
 *   - `possibleTargetOf` — the name is only a value a dynamic target may take
 *     (a DEFAULT), never the resolved dependency (R26). The dynamic statement
 *     itself is reported where an unresolved question belongs: as an unassessed
 *     construct in the coverage.
 */
export function extractDataCoupling(
  code: string,
  /**
   * The engine the coupling is read with; omitted, this one (`APP_VERSION`).
   * The successor that depends on context (AUFK beside the production order
   * tables) is 3.0.12's (`GUIDELINE_CHECKS_FROM`) and its RESB rule 3.0.13's
   * (`PRECISION_FIXES_FROM`), the same gates `evidence-model.ts` reads them
   * by; before, the plain mapping stands.
   */
  engineVersion?: string | null,
): DataCouplingEntry[] {
  const engine = engineVersion === undefined ? APP_VERSION : engineVersion;
  const contextual = guidelineChecksApply(engine);
  const precisionFixes = precisionFixesApply(engine);
  // From 3.5.9 (`ENGINE_READS_359_FROM`): a possible access stays possible beside an established one.
  const possibleStaysPossible = engineReads359Apply(engine);
  const entries: DataCouplingEntry[] = [];

  interface TableStats {
    tableName: string;
    reads: number;
    writes: number;
    references: number;
    /** Occurrences that are the table itself rather than a possible target. */
    known: number;
    possibleTargetOf: Set<string>;
    /** Established accesses only: the occurrences that are the table itself. */
    knownReads: number;
    knownWrites: number;
    /** The dynamic names through which a read or a write of this table is only possible. */
    possibleReadOf: Set<string>;
    possibleWriteOf: Set<string>;
    routes: Set<DependencyRoute>;
    programs: Set<string>;
    lineNumbers: number[];
    snippets: string[];
  }

  const statsMap = new Map<string, TableStats>();
  const dependencies = readTableDependencies(code).dependencies;
  // The tables this program reads or writes, for successors that depend on context (AUFK).
  const tablesHere = new Set(
    dependencies.filter((d) => d.access !== 'reference' && !d.possibleTargetOf).map((d) => d.table),
  );

  for (const dependency of dependencies) {
    let stats = statsMap.get(dependency.table);
    if (!stats) {
      stats = {
        tableName: dependency.table,
        reads: 0,
        writes: 0,
        references: 0,
        known: 0,
        possibleTargetOf: new Set(),
        knownReads: 0,
        knownWrites: 0,
        possibleReadOf: new Set(),
        possibleWriteOf: new Set(),
        routes: new Set(),
        programs: new Set(),
        lineNumbers: [],
        snippets: [],
      };
      statsMap.set(dependency.table, stats);
    }
    if (dependency.access === 'write') stats.writes++;
    else if (dependency.access === 'read') stats.reads++;
    else stats.references++;
    if (dependency.possibleTargetOf) {
      stats.possibleTargetOf.add(dependency.possibleTargetOf);
      if (dependency.access === 'write') stats.possibleWriteOf.add(dependency.possibleTargetOf);
      else if (dependency.access === 'read') stats.possibleReadOf.add(dependency.possibleTargetOf);
    } else {
      stats.known++;
      if (dependency.access === 'write') stats.knownWrites++;
      else if (dependency.access === 'read') stats.knownReads++;
    }
    stats.routes.add(dependency.route);
    if (dependency.program) stats.programs.add(dependency.program);
    if (!stats.lineNumbers.includes(dependency.line)) {
      stats.lineNumbers.push(dependency.line);
      stats.snippets.push(dependency.snippet);
    }
  }

  // Convert map to entries
  for (const [tableName, stats] of statsMap) {
    const possibleOnly = stats.known === 0;
    /**
     * From 3.5.9: where the table has established accesses, they alone set the
     * access type, the counts and the risk. A write through a dynamic name the
     * source does not close (`MODIFY (p_tab)` with `p_tab` DEFAULT 'ZORDERS')
     * is possible, not established, and turned a certain read into
     * "Read/Write", High, with nothing saying so. The possible accesses are
     * listed on the entry and named in its recommendation instead. An entry of
     * possible accesses only keeps its reading (`possibleTargetOf`).
     */
    const splitPossible = possibleStaysPossible && !possibleOnly;
    const hasRead = splitPossible ? stats.knownReads > 0 : stats.reads > 0;
    const hasWrite = splitPossible ? stats.knownWrites > 0 : stats.writes > 0;
    const possibleWriteOf = splitPossible && stats.knownWrites === 0 ? [...stats.possibleWriteOf].sort() : [];
    const possibleReadOf = splitPossible && stats.knownReads === 0 ? [...stats.possibleReadOf].sort() : [];
    const isCustom = tableName.startsWith('Z') || tableName.startsWith('Y');
    /**
     * Who owns the table, asked separately from whether this file happens to
     * carry replacement guidance for it.
     *
     * `isStandard` used to mean "is in `STANDARD_TABLE_MAP`", which made the
     * risk of a write depend on whether someone had typed a successor into a
     * 25-entry map: `UPDATE acdoca` — a write straight into the S/4HANA
     * universal journal — came back Medium, one step below the same write to
     * VBAK, and the `isStandard` recommendation branch below it was
     * unreachable.
     *
     * Three answers, not two. A reserved-namespace name (`/ACME/T_ORDER`) can
     * belong to SAP, to a partner or to the customer, and the name alone does
     * not say which — the rule `evidence-model.ts` and
     * `abcd-classification.ts` already apply. It is therefore neither custom
     * nor standard here, and nothing downstream may read it as either
     * (e955a181ba42). The catalog would answer it, and cannot be asked: this
     * module is imported by `analyze/page.tsx`, a client component, and
     * `catalog-service.ts` carries four megabytes of generated JSON.
     */
    const isNamespaced = /^\/[^/]+\//.test(tableName);
    const isStandard = !isCustom && !isNamespaced;
    const hasReplacement = STANDARD_TABLE_MAP[tableName] !== undefined;
    const referenceOnly = !hasRead && !hasWrite;

    let accessType: DataCouplingEntry['accessType'] = 'Reference';
    if (hasRead && hasWrite) accessType = 'Read/Write';
    else if (hasWrite) accessType = 'Write';
    else if (hasRead) accessType = 'Read';

    let riskLevel: 'High' | 'Medium' | 'Low' = 'Low';
    if (hasWrite && isStandard) riskLevel = 'High';
    else if (hasWrite && isCustom) riskLevel = 'High';
    else if (hasWrite) riskLevel = 'Medium';
    else if (hasRead && isStandard) riskLevel = 'Medium';
    // A write that is only possible is not a write, and not a reason for Low either: Medium until it is settled.
    if (possibleWriteOf.length > 0 && riskLevel === 'Low') riskLevel = 'Medium';

    let recommendation = '';
    let replacementConfidence: 'Catalog Match' | 'Verified' | 'Candidate' | 'Needs Validation' = 'Needs Validation';
    if (referenceOnly) {
      recommendation = referenceRecommendation(tableName, stats.routes, stats.programs);
    } else if (isStandard && hasReplacement) {
      const inContext = contextual ? successorInContext(tableName, tablesHere, { precisionFixes }) : null;
      recommendation = inContext
        ? `Use CDS ${inContext.entry.view} (${inContext.context}${inContext.readHere.length ? `: ${inContext.readHere.join(', ')}` : ''})`
        : STANDARD_TABLE_MAP[tableName];
      // Hand-written guidance in this file, not a lookup in SAP's release data,
      // and not checked against the target release or the fields read here. A
      // candidate to check, not a verified replacement.
      replacementConfidence = 'Candidate';
    } else if (isStandard) {
      recommendation = 'Verify API availability in SAP API Hub';
      replacementConfidence = 'Candidate';
    } else if (isCustom && hasWrite) {
      // Not "requires Side-by-Side": a table in the customer namespace is what
      // developer extensibility is for, on-stack, in Private Edition / RISE and
      // in Public Edition alike (CR-03/CR-04). This reader does not know the
      // target edition — the router does — so the advice names both paths and
      // claims neither.
      recommendation = 'Custom persistence: can stay on-stack with developer extensibility (a RAP business object on the customer table) or move Side-by-Side; the target edition and the requirement decide';
      replacementConfidence = 'Needs Validation';
    } else if (isCustom) {
      recommendation = 'Custom table — evaluate migration or retirement';
      replacementConfidence = 'Needs Validation';
    } else {
      recommendation = 'Verify API availability in SAP API Hub';
      replacementConfidence = 'Needs Validation';
    }
    if (!referenceOnly) {
      if (stats.routes.has('logical-database')) {
        recommendation += '. Read through a logical database (GET): the SELECT runs in the logical database, and a CDS view does not replace the binding';
      }
      if (stats.routes.has('adbc')) {
        recommendation += '. Accessed in native SQL through ADBC (CL_SQL_STATEMENT)';
      }
    }
    if (possibleOnly) {
      const names = [...stats.possibleTargetOf].sort().join(', ');
      recommendation =
        `Possible target only: ${names} names the ${stats.routes.has('type-reference') ? 'type' : 'table'} at runtime, and the source shows this value for it (a DEFAULT or an assignment), which does not close what it can be. ` +
        recommendation;
      replacementConfidence = 'Needs Validation';
    }
    if (possibleWriteOf.length > 0 || possibleReadOf.length > 0) {
      const which = [
        possibleWriteOf.length > 0 ? `a write through ${possibleWriteOf.join(', ')}` : '',
        possibleReadOf.length > 0 ? `a read through ${possibleReadOf.join(', ')}` : '',
      ].filter(Boolean).join(' and ');
      recommendation =
        `Possible, not established: ${which} — the name is given at runtime and the source shows this table as a value for it (a DEFAULT or an assignment), which does not close what it can be. The access type counts the established accesses only${possibleWriteOf.length > 0 ? ', and the risk is at least Medium while the write is possible' : ''}. ` +
        recommendation;
      replacementConfidence = 'Needs Validation';
    }

    const via = [...stats.routes].sort();
    entries.push({
      tableName,
      accessType,
      isCustom,
      // The third answer, carried instead of left to be re-derived. A reader
      // that only has `isCustom` has no way to tell a standard table from a
      // reserved-namespace one, and `recommendArchitecture` read the
      // difference away.
      isStandard,
      riskLevel,
      recommendation,
      occurrences: stats.reads + stats.writes + stats.references,
      readCount: splitPossible ? stats.knownReads : stats.reads,
      writeCount: splitPossible ? stats.knownWrites : stats.writes,
      lineNumbers: stats.lineNumbers,
      snippets: stats.snippets,
      replacementConfidence,
      ...(via.some((route) => route !== 'open-sql') ? { via } : {}),
      ...(possibleOnly ? { possibleTargetOf: [...stats.possibleTargetOf].sort() } : {}),
      ...(possibleWriteOf.length > 0 ? { possibleWriteOf } : {}),
      ...(possibleReadOf.length > 0 ? { possibleReadOf } : {}),
    });
  }

  // Sort: High risk first, then custom tables, then alphabetical
  entries.sort((a, b) => {
    const riskOrder = { High: 0, Medium: 1, Low: 2 };
    if (riskOrder[a.riskLevel] !== riskOrder[b.riskLevel]) return riskOrder[a.riskLevel] - riskOrder[b.riskLevel];
    if (a.isCustom !== b.isCustom) return a.isCustom ? -1 : 1;
    return a.tableName.localeCompare(b.tableName);
  });

  return entries;
}

/** What a dependency without a row access asks of a migration. */
function referenceRecommendation(tableName: string, routes: Set<DependencyRoute>, programs: Set<string>): string {
  if (routes.has('program-global')) {
    const program = [...programs].sort().join(', ') || 'another program';
    return `Global data object ${tableName} of program ${program}, reached through a dynamic ASSIGN — a dependency on SAP program internals, not a database access. SAP publishes no released path into another program's memory`;
  }
  if (routes.has('logical-database') && !routes.has('type-reference')) {
    return 'Logical database node bound by NODES — rows reach the program through the logical database, not through a statement in this source';
  }
  return 'Type reference only (TABLES, TYPE, INCLUDE STRUCTURE) — no database access. A successor is at structure level (a released structure or data element), not a CDS read view';
}

/**
 * Compute a complexity score (1-10) based on code structure.
 * Scale: 1 = trivial, 5 = moderate, 10 = highly complex
 */
export function computeComplexityScore(code: string): number {
  // Measured on what executes: comments and literal contents are blanked first,
  // so a comment line is no line of code and `'UPDATE'` in a message is no write.
  const masked = maskNonCode(code);
  const lines = masked.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const loc = lines.length;
  const upper = masked.toUpperCase();

  // Nesting depth approximation (IF/LOOP/DO/CASE/TRY blocks).
  //
  // The two sides have to read the same way round. The opener matched on a word
  // boundary, so `IF lv_x > 5. " check` counted; the closer had to be the whole
  // line, so `ENDIF. " done` did not — and the counter never came back down.
  // On the 1000-line starter example, with an inline comment on every line, the
  // deepest nesting then read 99 instead of 3 and the complexity score 10
  // instead of 9: a program scored more complex for being commented. Found by
  // the comment property in `tests/abap-metamorphic.spec.ts`, which adds an
  // inline comment to every line and asserts that nothing moves.
  let maxNesting = 0;
  let currentNesting = 0;
  for (const line of lines) {
    const trimmed = line.trim().toUpperCase();
    if (/^(IF|LOOP|DO|CASE|TRY|WHILE)\b/.test(trimmed)) currentNesting++;
    if (/^(ENDIF|ENDLOOP|ENDDO|ENDCASE|ENDTRY|ENDWHILE)\b/.test(trimmed)) currentNesting = Math.max(0, currentNesting - 1);
    maxNesting = Math.max(maxNesting, currentNesting);
  }

  // External API calls (CALL FUNCTION, HTTP, RFC)
  const externalCalls = (upper.match(/\bCALL\s+FUNCTION\b/g) || []).length +
    (upper.match(/\bCALL\s+METHOD\b/g) || []).length +
    (upper.match(/\bHTTP_CLIENT/g) || []).length;

  // DB write operations
  const dbWrites = (upper.match(/\b(INSERT|UPDATE|MODIFY|DELETE)\s+/g) || []).length;

  // Calculate raw score 0-100
  let raw = 0;
  raw += Math.min(30, (loc / 20)); // LOC: up to 30 points
  raw += Math.min(25, maxNesting * 5); // Nesting: up to 25 points
  raw += Math.min(20, externalCalls * 4); // External calls: up to 20 points
  raw += Math.min(25, dbWrites * 5); // DB writes: up to 25 points

  // Normalize to 1-10 scale
  const normalized = Math.max(1, Math.min(10, Math.round(raw / 10)));
  return normalized;
}

/**
 * Compute a business-criticality score (1-10) based on module heuristics and data sensitivity.
 * Scale: 1 = low impact (simple read-only utility), 5 = important, 10 = mission-critical
 */
export function computeCriticalityScore(code: string): number {
  // Same as the complexity score: a table or keyword named in a comment or a
  // literal is not one the program touches. The one literal that is code — the
  // name of a called function module — is read back in, as `calledFunctionModules`
  // reads it.
  const upper = [maskNonCode(code).toUpperCase(), ...calledFunctionModules(code)].join('\n');

  // Module heuristics — check if code touches critical SAP modules
  const criticalModules = ['FI', 'CO', 'MM', 'SD', 'HR', 'PP', 'PM', 'QM'];
  let moduleFactor = 0;
  for (const mod of criticalModules) {
    if (upper.includes(`_${mod}_`) || upper.includes(`${mod}_`) || upper.includes(`MODULE ${mod}`)) {
      moduleFactor += 1; // Each module match = +1
    }
  }
  moduleFactor = Math.min(3, moduleFactor); // Cap at 3

  // Financial table access (high criticality)
  const financialTables = ['BSEG', 'BKPF', 'ACDOCA', 'FAGLFLEXT', 'BSID', 'BSAD', 'BSIK', 'BSAK'];
  let financeFactor = 0;
  for (const t of financialTables) {
    if (upper.includes(t)) financeFactor += 1;
  }
  financeFactor = Math.min(3, financeFactor); // Cap at 3

  // Business-critical process detection (Sales, Delivery, Credit, Audit, Partner)
  const criticalProcessTables = ['VBAK', 'VBAP', 'LIKP', 'LIPS', 'KNA1', 'KNB1', 'EKKO', 'EKPO'];
  let processFactor = 0;
  for (const t of criticalProcessTables) {
    if (upper.includes(t)) processFactor += 1;
  }
  const criticalKeywords = ['CREDIT', 'DELIVERY', 'AUDIT', 'FULFILLMENT', 'INVOICE', 'BILLING', 'DUNNING'];
  for (const kw of criticalKeywords) {
    if (upper.includes(kw)) processFactor += 1;
  }
  processFactor = Math.min(3, processFactor); // Cap at 3

  // Write-intensity (MODIFY, INSERT, UPDATE, DELETE)
  const writes = (upper.match(/\b(INSERT|UPDATE|MODIFY|DELETE)\s+/g) || []).length;
  const writeFactor = Math.min(2, writes); // 0-2 points

  // Authority checks (indicates business-critical processes)
  const authChecks = (upper.match(/\bAUTHORITY-CHECK\b/g) || []).length;
  const authFactor = Math.min(2, authChecks); // 0-2 points

  // Sum: max possible = 3 + 3 + 3 + 2 + 2 = 13, clamped to 10
  const score = moduleFactor + financeFactor + processFactor + writeFactor + authFactor;
  
  // Minimum 1 (code exists), maximum 10
  return Math.max(1, Math.min(10, score));
}

/**
 * The function modules a source calls by name, upper-cased.
 *
 * A function module's name stands in a literal, and that literal is the call
 * target rather than prose — the same exception `table-dependencies.ts` makes
 * for the SQL text of an ADBC call. So this reader takes the comment-free form,
 * which still carries its literals, rather than the fully masked one: a
 * commented-out call is not a call, but `CALL FUNCTION 'MASTER_IDOC_DISTRIBUTE'`
 * is an IDoc call and not a sentence about one.
 */
function calledFunctionModules(code: string): string[] {
  const source = maskComments(code).toUpperCase();
  return [...source.matchAll(/\bCALL\s+FUNCTION\s+'([\w/]+)'/g)].map((m) => m[1]);
}

/**
 * Is this function module an RFC or IDoc one, by its name?
 *
 * `RFC_READ_TABLE` and `IDOC_INPUT_ORDERS` are the two families the routing
 * below has always meant. It could never see either: the pattern was
 * `/\b(CALL\s+FUNCTION\s+'RFC|IDOC|BAPI_)\b/`, and the closing `\b` sits after
 * `RFC` and after the underscore of `BAPI_`, where the next character of a real
 * module name is a word character and no boundary exists.
 * The only alternative that ever matched was the
 * bare word `IDOC`, and the place a bare `IDOC` actually occurs is a comment.
 *
 * **`BAPI_` is deliberately not repaired into a match.** A local BAPI call is
 * not remote communication, and this engine says so where it says anything:
 * `coverage.ts` assesses CALL FUNCTION with DESTINATION as an RFC, answers a
 * local call of a module SAP's files list with SAP's state, and records any
 * other local call as not assessed. Making every
 * program that calls a BAPI locally route to Integration Suite would be a new
 * claim about those programs, decided in a regex. It belongs on the roadmap with
 * an argument, not here.
 */
/**
 * A function module in a customer or partner namespace: `Z…`, `Y…` or a `/namespace/` one — not SAP's IDoc framework.
 * The reading of engines 3.0.13–3.0.17 only; from 3.0.18 a `/namespace/` is no one's by name (`READ_CLAIMS_FROM`).
 */
function isCustomerNamespace(name: string): boolean {
  return /^(?:[ZY]|\/)/i.test(name);
}

function isRfcOrIdocModule(name: string): boolean {
  return /^RFC_/.test(name) || /(?:^|_)IDOC(?:_|$)/.test(name);
}

/**
 * Determine target architecture recommendation based on code analysis.
 */
export function recommendArchitecture(
  code: string,
  codeInventory: CodeInventoryItem[],
  dataCoupling: DataCouplingEntry[],
  extensibilityRoute?: string,
  /** The engine the recommendation is made with; omitted, this one (`APP_VERSION`). See `GUIDELINE_CHECKS_FROM`. */
  engineVersion?: string | null,
): { architecture: 'rap' | 'cap' | 'integration' | 'event' | 'retire'; confidence: number; justification: string } {
  // The architecture is decided from what the program *executes*, so comments
  // and literal contents are blanked first. `IDOC` written in a comment — a
  // developer's note about the interface a report replaced — matched the raw
  // source and routed the whole analysis to Integration with 80 % confidence.
  const upper = maskNonCode(code).toUpperCase();

  // Scoring factors
  // A type reference is no write, and a possible target of an unresolved
  // dynamic name is not a table this program is known to touch (R26): neither
  // may decide the architecture.
  const known = dataCoupling.filter((d) => !d.possibleTargetOf?.length);
  //
  // Ownership has three answers (`extractDataCoupling` :219-231), and this read
  // `!d.isCustom` as "standard" — so `/ACME/T_ORDER`, a name that may belong to
  // SAP, to a partner or to the customer, counted as an SAP standard table.
  // `UPDATE /ACME/T_ORDER` therefore produced no custom-table write, skipped the
  // CAP branch, and came back as RAP "based on standard table access patterns".
  // Only what is explicitly standard counts as
  // standard now; an entry stored before 2.16 has no `isStandard` and keeps the
  // old reading, which is the only answer its data supports.
  const isWrite = (d: DataCouplingEntry) => d.accessType === 'Write' || d.accessType === 'Read/Write';
  const isStandardTable = (d: DataCouplingEntry) => d.isStandard ?? !d.isCustom;
  const customTableWrites = known.filter((d) => d.isCustom && isWrite(d)).length;
  const standardTableReads = known.filter((d) => isStandardTable(d) && d.accessType === 'Read').length;
  const standardTableWrites = known.filter((d) => isStandardTable(d) && isWrite(d)).length;
  // Neither custom nor standard: a write into an object whose owner the name
  // does not name. It may not decide an architecture, but it may not be
  // proposed for deletion either — the retirement branch below asks what the
  // code writes, and "nothing standard, nothing custom" is not "nothing".
  const unownedTableWrites = known.filter((d) => !d.isCustom && !isStandardTable(d) && isWrite(d)).length;
  // Both signals are about what the program *does*, so both are read from calls
  // and statements and not from a word that happens to occur.
  //
  // `\bIDOC\b` on the masked source and `\bPUBLISH\b` inside the event pattern
  // were two free-word scans, and masking comments only moved the false
  // positive one step: `DATA idoc TYPE string.` still returned an Integration
  // Suite recommendation at 80 % confidence and `DATA publish TYPE abap_bool.`
  // an Event Mesh one at 75 %, from a declaration that calls nothing and raises
  // nothing.
  // The IDoc families the routing has always
  // meant are the function modules, which `isRfcOrIdocModule` already names;
  // the word added nothing but the declarations.
  const calledModules = calledFunctionModules(code);
  const hasRfcIdoc = calledModules.some(isRfcOrIdocModule);
  const idocModules = [...new Set(calledModules.filter((name) => /(?:^|_)IDOC(?:_|$)/.test(name)))];
  const hasEventPattern = /\b(EVENT\s+RAISED|RAISE\s+EVENT)\b/i.test(upper);
  const loc = code.split(/\r?\n/).filter((l) => l.trim().length > 0).length;

  // If the existing route already suggests BTP or In-App, use it as a tiebreaker
  const existingRouteIsBTP = isSideBySideRoute(extensibilityRoute);

  // Decision logic
  // A write to a customer table does not force Side-by-Side: a RAP business
  // object on the customer table stays on-stack (developer extensibility), as
  // the data-coupling recommendation for the same write says. The deployment
  // route breaks the tie.
  if (customTableWrites > 0) {
    return {
      architecture: existingRouteIsBTP ? 'cap' : 'rap',
      confidence: 60,
      justification: `${customTableWrites} custom table write operation(s) detected. Custom persistence can stay on-stack as a RAP business object on the customer table or move Side-by-Side; `
        + (existingRouteIsBTP
          ? 'the project\'s deployment target is Side-by-Side.'
          : 'without a Side-by-Side deployment target, On-Stack RAP is the default.'),
    };
  }

  if (hasRfcIdoc && idocModules.length > 0 && guidelineChecksApply(engineVersion === undefined ? APP_VERSION : engineVersion)) {
    // From 3.0.12 (`GUIDELINE_CHECKS_FROM`). IDoc is classic technology that
    // may stay, not middleware to replace on sight.
    // DSAG ABAP guideline: clean-core/solution-approach.md § Level Concept
    // DSAG ABAP guideline: integration/index.md § Bestand alter Technologien
    // DSAG ABAP guideline: integration/index.md § Beispiel: Massendatentransferierung
    // The guideline is not consistent here: its level concept counts IDoc as
    // level B ("clean core"), while its own integration table and
    // what-is-clean-core.md say to avoid or successively replace RFC and IDoc.
    // Neither extreme is taken over. What is said is what SAP's own data
    // supports: the classification file lists the IDoc framework modules
    // (MASTER_IDOC_DISTRIBUTE, IDOC_INBOUND_SINGLE, …) as classicAPI, i.e.
    // level B for classic ABAP, and ABAP Cloud does not offer them.
    //
    // From 3.0.13 (`PRECISION_FIXES_FROM`) SAP's classification is said only of
    // SAP's modules: a module in a customer or partner namespace (`Z…`, `Y…`, `/…/`) is
    // not in SAP's file, and its level is that of what it calls (QA leftovers
    // of hotfix 2, roadmap 3.0.13).
    const engine = engineVersion === undefined ? APP_VERSION : engineVersion;
    const fixes = precisionFixesApply(engine);
    // From 3.0.18 (`READ_CLAIMS_FROM`) a `/namespace/` module is not called the
    // customer's or a partner's: a reserved namespace can be SAP's too (/AIF/ is
    // SAP_BASIS), and the name does not say whose it is (`isNamespacedObject`).
    // It is neither in SAP's framework sentence nor in the customer one; its
    // owner is said to be open.
    const readClaims = readClaimsApply(engine);
    const ownModules = !fixes ? [] : readClaims ? idocModules.filter(isCustomerObject) : idocModules.filter(isCustomerNamespace);
    const reservedModules = readClaims ? idocModules.filter(isNamespacedObject) : [];
    const sapModules = idocModules.filter((name) => !ownModules.includes(name) && !reservedModules.includes(name));
    const ownWords = readClaims ? 'the customer namespace' : 'a customer or partner namespace';
    const own = ownModules.length === 0
      ? ''
      : sapModules.length === 0 && reservedModules.length === 0
        ? `Function modules named for IDoc in ${ownWords} are called (${ownModules.join(', ')}). The name alone does not show that they use SAP's IDoc framework, and SAP's classification file covers SAP's IDoc framework modules, not these: their level is the level of what they call. `
        : `${ownModules.join(', ')} ${ownModules.length > 1 ? 'are' : 'is'} in ${ownWords}, which SAP's classification file does not cover: ${ownModules.length > 1 ? 'their' : 'its'} level is the level of what ${ownModules.length > 1 ? 'they call' : 'it calls'}. `;
    const many = reservedModules.length > 1;
    const reserved = reservedModules.length === 0
      ? ''
      : `${reservedModules.join(', ')} ${many ? 'are' : 'is'} in a reserved namespace, which can belong to SAP, to a partner or to the customer; the name does not say whose ${many ? 'they are' : 'it is'}, so whether SAP's classification file lists ${many ? 'them' : 'it'}, and at which level, is not established here. `;
    const sap = sapModules.length === 0
      ? ''
      : `IDoc function modules are called (${sapModules.join(', ')}). SAP's classification file lists the IDoc framework modules as classic APIs (clean core level B): the interface may stay while the program runs on-premise or in SAP Cloud ERP Private. `;
    // The framework's advice follows SAP's modules only: a customer module is
    // matched by its name, which does not make it part of the IDoc framework
    // (3.0.13 — unreleased, so changed in place).
    return {
      architecture: 'integration',
      confidence: 80,
      justification: sapModules.length === 0
        ? own + reserved + 'What replaces them on an ABAP Cloud target follows from what they call, not from their name.'
        : sap + own + reserved
          + 'It has to be replaced where the target is ABAP Cloud or SAP S/4HANA Cloud Public Edition, where custom code cannot call these modules: released APIs or business events, connected through SAP Integration Suite, take its place there. '
          + 'For EDI and other high-volume asynchronous document exchange an IDoc interface can remain the better fit than one API call per document; decide that with the owners of the integration.',
    };
  }

  if (hasRfcIdoc) {
    return {
      architecture: 'integration',
      confidence: 80,
      justification: 'RFC/IDoc integration patterns detected. SAP Integration Suite replaces legacy middleware with cloud integration flows.',
    };
  }

  if (hasEventPattern) {
    return {
      architecture: 'event',
      confidence: 75,
      justification: 'Event-driven patterns detected. SAP Event Mesh enables asynchronous, decoupled orchestration.',
    };
  }

  // Retirement is the one recommendation that says "this can go", so it may not
  // be reached by an argument that is empty. Two ways it was:
  //
  //   - **`every` on an empty array is true.** A snippet with no REPORT, no
  //     class and no FORM produces no inventory at all, and "no custom business
  //     logic" was then concluded from *having recognised nothing* rather than
  //     from having looked and found nothing.
  //   - **Nothing asked what the code writes.** `UPDATE vbak` on its own, well
  //     under thirty lines, came back as "Small, low-criticality code with no
  //     custom business logic. Candidate for retirement" — a destructive write
  // to an SAP standard table, proposed for deletion.
  // A custom-table write already returns above;
  //     a standard one fell through to here.
  if (
    loc < 30 &&
    codeInventory.length > 0 &&
    standardTableWrites === 0 &&
    // …and a reserved-namespace write is a write too (45a8a7cf4a0c).
    unownedTableWrites === 0 &&
    codeInventory.every((i) => i.criticality === 'Low')
  ) {
    return {
      architecture: 'retire',
      confidence: 65,
      justification: 'Small, low-criticality code with no custom business logic. Candidate for retirement if standard Fiori app covers the capability.',
    };
  }

  if (standardTableReads > 0 && !existingRouteIsBTP) {
    return {
      architecture: 'rap',
      confidence: Math.min(90, 60 + standardTableReads * 5),
      justification: `${standardTableReads} standard table read(s) detected with no custom writes. On-Stack RAP extensibility is the recommended path.`,
    };
  }

  // Default: follow existing route. Where the only write goes to a
  // reserved-namespace object, the default is still the route — but it may not
  // be explained by "standard table access patterns", because nobody has
  // established that the target is standard (45a8a7cf4a0c).
  return {
    architecture: existingRouteIsBTP ? 'cap' : 'rap',
    confidence: 60,
    justification: existingRouteIsBTP
      ? 'General analysis suggests Side-by-Side extensibility based on the project\'s deployment target.'
      : unownedTableWrites > 0
        ? `${unownedTableWrites} write(s) to a reserved-namespace object (/…/), whose owner the name alone does not `
          + 'establish — SAP, partner or customer. The route needs that ownership confirmed before it can be called '
          + 'On-Stack or Side-by-Side.'
        : 'General analysis suggests On-Stack RAP extensibility based on standard table access patterns.',
  };
}

/**
 * Infer SAP module from object name conventions.
 */
function inferModule(name: string): string {
  const upper = name.toUpperCase();
  if (upper.includes('FI_') || upper.includes('_FI') || upper.includes('BSEG') || upper.includes('BKPF')) return 'FI';
  if (upper.includes('SD_') || upper.includes('_SD') || upper.includes('VBAK') || upper.includes('VBAP')) return 'SD';
  if (upper.includes('MM_') || upper.includes('_MM') || upper.includes('EKKO') || upper.includes('MARA')) return 'MM';
  if (upper.includes('HR_') || upper.includes('_HR') || upper.includes('PA_')) return 'HR';
  if (upper.includes('PP_') || upper.includes('_PP') || upper.includes('AFKO')) return 'PP';
  if (upper.includes('CO_') || upper.includes('_CO') || upper.includes('AUFK')) return 'CO';
  if (upper.includes('PM_') || upper.includes('_PM')) return 'PM';
  if (upper.includes('QM_') || upper.includes('_QM')) return 'QM';
  return 'Custom';
}
