import {
  NFR_CATEGORIES,
  NFR_CATEGORY_LABEL,
  NFR_OWNER_LABEL,
  NFR_SIGNAL_LABEL,
  type NfrCategory,
  type NfrCategoryStatus,
  type NfrQuestion,
  type NfrSet,
  type NonFunctionalRequirement,
} from '@/lib/non-functional-requirements';
import { parseRich, richHtml, richMarkdown, type RichInline } from '@/lib/rich-text';
import { SHORT_ID } from '@/lib/export-style';
import {
  BASIS_LABEL,
  PRIORITY_LABEL,
  anchorList,
  type FunctionalRequirement,
  type RequirementSet,
} from '@/lib/functional-requirements';
import {
  AI_ORIGIN_MARKDOWN_CLOSE,
  aiOriginDocxAlias,
  aiOriginDocxTag,
  aiOriginHtmlAttributes,
  aiOriginMarkdownOpen,
  withAiMarkingHtml,
  withAiMarkings,
  type AiAuthorship,
} from '@/lib/ai-marking';

/**
 * The functional requirements as a requirement specification — Markdown for
 * "Copy as text" and the `.md` download, HTML for the clipboard's rich half,
 * and a `.docx` for Word. One document structure, four spellings, so a copy
 * never says less than the download:
 *
 *   1. title, source, digest and the provenance note;
 *   2. an overview table of every requirement (ID, priority, statement, step, lines);
 *   3. the requirements per process step, each with statement, rationale,
 *      priority and its reason, line anchors, SAP objects, acceptance criteria
 *      and provenance;
 *   4. what the business has to confirm;
 *   5. the traceability matrix, step → requirements → SAP objects.
 *
 * Where a model proposed the wording, the proposal is the statement and the
 * engine's sentence stands beneath it, marked; nothing in the export hides
 * which is which. Pure except for `requirementsDocx`, which loads JSZip.
 */

export interface RequirementsExportMeta {
  projectName: string;
  fileName: string;
  /** ISO date, `2026-10-03`. Handed in: this module reads no clock. */
  date: string;
  /** Requirement id → the model's proposed sentence, when one was accepted. */
  wording?: Readonly<Record<string, string>> | null;
  /**
   * Roadmap 3.0.17 (AI Act Art. 50(2)): the statement of the model that worded sentences of this document
   * (`lib/ai-marking.ts`), carried in the Word file's core properties. Absent: the engine's wording alone.
   */
  aiStatement?: string | null;
  /**
   * 3.0.21 (T08): who wrote the proposed wording, so each such sentence is marked where it stands — the
   * cc:origin comment pair in Markdown, `data-origin` in HTML, a tagged content control in Word. Absent or null:
   * the wording is model-written all the same and is marked with provider and model "not recorded".
   */
  ai?: DocBlockAi | null;
}

/** Who wrote a model-written element whose writer the caller did not hand in: model-written, and marked so. */
const UNRECORDED_ELEMENT_AI: DocBlockAi = { provider: null, modelId: null };

export const PROVENANCE_NOTE =
  'Every requirement below is reconstructed by the Clean-Core.io engine from the ABAP source; the line anchors (L…) point at that source. Priorities follow from what the code does (a hard-coded rule or a change of data is Must). Nothing here is confirmed by the business. Where a sentence is marked as AI-generated, a language model reworded it and the server checked it against the anchors; the engine wording is kept beside it.';

const statementOf = (r: FunctionalRequirement, meta: RequirementsExportMeta) => meta.wording?.[r.id] ?? r.statement;
const isProposed = (r: FunctionalRequirement, meta: RequirementsExportMeta) => Boolean(meta.wording?.[r.id]);
/** Who wrote a requirement's statement: the wording model when it proposed the sentence, else nobody (the engine). */
const wordingAi = (r: FunctionalRequirement, meta: RequirementsExportMeta): DocBlockAi | null => (isProposed(r, meta) ? (meta.ai ?? UNRECORDED_ELEMENT_AI) : null);

/** Markdown: `text` wrapped in the cc:origin comment pair when a model wrote it — inline, for a table cell or a list item. */
const mdInline = (text: string, ai: DocBlockAi | null): string => (ai ? `${aiOriginMarkdownOpen(ai)}${text}${AI_ORIGIN_MARKDOWN_CLOSE}` : text);

function objectText(r: FunctionalRequirement): string {
  if (!r.objects.length) return 'none named at these lines';
  return r.objects
    .map((o) => `${o.name} (${o.custom ? 'customer object' : o.level ? `level ${o.level}` : 'level not graded'}, ${o.use})`)
    .join('; ');
}

function stepLabel(set: RequirementSet, id: string | null): string {
  if (!id) return 'Program-wide';
  const s = set.steps.find((x) => x.id === id);
  return s ? `${s.number}. ${s.label}` : 'Program-wide';
}

const mdCell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** One requirement as plain text — the per-requirement "Copy". */
export function requirementText(set: RequirementSet, r: FunctionalRequirement, meta: Pick<RequirementsExportMeta, 'wording'> = {}): string {
  const m = meta as RequirementsExportMeta;
  const lines = [
    `${r.id} · ${PRIORITY_LABEL[r.priority]} · ${stepLabel(set, r.stepId)}`,
    statementOf(r, m),
  ];
  if (isProposed(r, m)) lines.push(`Engine wording: ${r.statement}`);
  lines.push(
    `Rationale: ${r.rationale}`,
    `Priority: ${PRIORITY_LABEL[r.priority]} — ${r.priorityReason}`,
    `Lines: ${anchorList(r.anchors)}`,
    `SAP objects: ${objectText(r)}`,
    'Acceptance criteria:',
    ...r.acceptance.map((c, i) => `  ${i + 1}. Given ${c.given}, when ${c.when}, then ${c.then}.`),
    `Provenance: reconstructed from the code by the engine${isProposed(r, m) ? '; wording: AI-generated, checked against the anchors' : ''}.`,
  );
  return lines.join('\n');
}

export function requirementsMarkdown(set: RequirementSet, meta: RequirementsExportMeta): string {
  const out: string[] = [];
  out.push(`# Functional requirements — ${meta.projectName}`, '');
  out.push(`Source: \`${meta.fileName}\` · SHA-256 \`${set.sourceSha256.slice(0, 16)}…\` · ${set.lineCount} lines · ${meta.date}`, '');
  out.push(`> ${PROVENANCE_NOTE}`, '');
  out.push(`${set.counts.total} requirements: ${set.counts.must} Must, ${set.counts.should} Should, ${set.counts.could} Could. ${set.counts.open} questions for the business.`, '');

  out.push('## 1. Overview', '');
  out.push('| ID | Priority | Requirement | Process step | Lines |', '|---|---|---|---|---|');
  for (const r of set.requirements) {
    out.push(`| ${r.id} | ${PRIORITY_LABEL[r.priority]} | ${mdInline(`${mdCell(statementOf(r, meta))}${isProposed(r, meta) ? ' *(AI-generated)*' : ''}`, wordingAi(r, meta))} | ${mdCell(stepLabel(set, r.stepId))} | ${anchorList(r.anchors)} |`);
  }
  out.push('');

  out.push('## 2. Requirements by process step', '');
  const groups: Array<{ title: string; items: FunctionalRequirement[] }> = [];
  const wide = set.requirements.filter((r) => !r.stepId);
  if (wide.length) groups.push({ title: 'Program-wide', items: wide });
  for (const s of set.steps) {
    const items = set.requirements.filter((r) => r.stepId === s.id);
    if (items.length) groups.push({ title: `${s.number}. ${s.label} (${s.routine}${s.anchor ? `, ${anchorList([s.anchor])}` : ''})`, items });
  }
  groups.forEach((g, gi) => {
    out.push(`### 2.${gi + 1} ${g.title}`, '');
    for (const r of g.items) {
      out.push(`#### ${r.id} — ${PRIORITY_LABEL[r.priority]} · ${BASIS_LABEL[r.basis.kind]}`, '');
      const who = wordingAi(r, meta);
      out.push(...(who ? [aiOriginMarkdownOpen(who), `**${statementOf(r, meta)}**`, '', AI_ORIGIN_MARKDOWN_CLOSE] : [`**${statementOf(r, meta)}**`]), '');
      if (isProposed(r, meta)) out.push(`AI-generated. Engine wording: ${r.statement}`, '');
      out.push(`- Rationale: ${r.rationale}`);
      out.push(`- Priority: ${PRIORITY_LABEL[r.priority]} — ${r.priorityReason}`);
      out.push(`- Lines: ${anchorList(r.anchors)}`);
      out.push(`- SAP objects: ${objectText(r)}`);
      out.push('- Acceptance criteria:');
      r.acceptance.forEach((c, i) => out.push(`  ${i + 1}. Given ${c.given}, when ${c.when}, then ${c.then}.`));
      out.push(`- Provenance: reconstructed from the code${isProposed(r, meta) ? '; wording proposed by a model' : ''}.`, '');
      out.push('```abap', ...r.anchors.slice(0, 3).map((a) => `* ${anchorList([a])}\n${a.quote}`), '```', '');
    }
  });

  out.push('## 3. To be confirmed by the business', '');
  out.push('The code cannot answer these. They are not requirements found in the code.', '');
  out.push('| ID | Question | Why the code cannot answer it | Lines |', '|---|---|---|---|');
  for (const o of set.open) out.push(`| ${o.id} | ${mdCell(o.question)} | ${mdCell(o.why)} | ${o.anchors.length ? anchorList(o.anchors) : 'not in the code'} |`);
  out.push('');

  out.push('## 4. Traceability', '');
  out.push('| Process step | Requirements | SAP objects |', '|---|---|---|');
  for (const s of set.steps) {
    if (!s.requirementIds.length && !s.objects.length) continue;
    out.push(`| ${mdCell(`${s.number}. ${s.label}`)} | ${s.requirementIds.join(', ') || '0'} | ${s.objects.map((o) => `${o.name}${o.custom ? '' : o.level ? ` (${o.level})` : ''}`).join(', ') || 'none'} |`);
  }
  out.push('');
  return out.join('\n');
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * One HTML table cell; a model-written one carries `data-origin` — on the cell when the model wrote all of it, on
 * a `<span>` around its part when the cell opens with the engine's or the account's text (`from`).
 */
function htmlCell(td: string, text: string, cell: DocCellAi | null): string {
  if (!cell && SHORT_ID.test(text)) return `<td ${td}><span style="white-space:nowrap">${esc(text)}</span></td>`;
  if (!cell) return `<td ${td}>${esc(text)}</td>`;
  if (!splitSpan(text, cell)[0]) return `<td ${td}${aiOriginHtmlAttributes(cell.ai)}>${esc(text)}</td>`;
  return `<td ${td}>${htmlSpan(text, cell)}</td>`;
}

/** HTML text with its model-written part inside a `<span data-origin="ai" …>`; escaped. */
function htmlSpan(text: string, span: DocSpanAi | null | undefined): string {
  if (!span) return esc(text);
  const [before, model] = splitSpan(text, span);
  return `${esc(before)}<span${aiOriginHtmlAttributes(span.ai)}>${esc(model)}</span>`;
}

/** Markdown: one table cell, its model-written part inside the cc:origin comment pair. */
function mdTableCell(text: string, cell: DocCellAi | null): string {
  if (!cell) return mdCell(text);
  const [before, model] = splitSpan(text, cell);
  return `${mdCell(before)}${mdInline(mdCell(model), cell.ai)}`;
}

/** The overview table's model-written cells: the Requirement column of each requirement a model worded. */
function overviewCellAi(set: RequirementSet, meta: RequirementsExportMeta, col = 2): Array<DocCellAi | null> {
  return set.requirements.map((r) => {
    const ai = wordingAi(r, meta);
    return ai ? { col, ai } : null;
  });
}

/** The same document as HTML — the rich half of "Copy as text", so a paste into Word or Confluence keeps headings and tables. */
export function requirementsHtml(set: RequirementSet, meta: RequirementsExportMeta): string {
  const td = 'style="border:1px solid #cbd5e1;padding:4px 6px;vertical-align:top"';
  const th = 'style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;background:#f1f5f9"';
  const table = (head: string[], rows: string[][], cellAi: ReadonlyArray<DocCellAi | null> = []) =>
    `<table style="border-collapse:collapse"><thead><tr>${head.map((h) => `<th ${th}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
      .map((r, ri) => `<tr>${r.map((c, ci) => htmlCell(td, c, cellAi[ri]?.col === ci ? cellAi[ri] : null)).join('')}</tr>`)
      .join('')}</tbody></table>`;
  const parts: string[] = [];
  parts.push(`<h1>Functional requirements — ${esc(meta.projectName)}</h1>`);
  parts.push(`<p>Source: ${esc(meta.fileName)} · SHA-256 ${esc(set.sourceSha256.slice(0, 16))}… · ${set.lineCount} lines · ${esc(meta.date)}</p>`);
  parts.push(`<p><em>${esc(PROVENANCE_NOTE)}</em></p>`);
  parts.push('<h2>1. Overview</h2>');
  parts.push(table(['ID', 'Priority', 'Requirement', 'Process step', 'Lines'], set.requirements.map((r) => [
    r.id, PRIORITY_LABEL[r.priority], `${statementOf(r, meta)}${isProposed(r, meta) ? ' (AI-generated)' : ''}`, stepLabel(set, r.stepId), anchorList(r.anchors),
  ]), overviewCellAi(set, meta)));
  parts.push('<h2>2. Requirements</h2>');
  for (const r of set.requirements) {
    parts.push(`<h3>${esc(r.id)} — ${PRIORITY_LABEL[r.priority]} · ${esc(stepLabel(set, r.stepId))}</h3>`);
    parts.push(`<p${aiOriginHtmlAttributes(wordingAi(r, meta))}><strong>${esc(statementOf(r, meta))}</strong></p>`);
    if (isProposed(r, meta)) parts.push(`<p>AI-generated. Engine wording: ${esc(r.statement)}</p>`);
    parts.push(`<ul><li>Rationale: ${esc(r.rationale)}</li><li>Priority: ${PRIORITY_LABEL[r.priority]} — ${esc(r.priorityReason)}</li><li>Lines: ${esc(anchorList(r.anchors))}</li><li>SAP objects: ${esc(objectText(r))}</li></ul>`);
    parts.push(`<ol>${r.acceptance.map((c) => `<li>Given ${esc(c.given)}, when ${esc(c.when)}, then ${esc(c.then)}.</li>`).join('')}</ol>`);
  }
  parts.push('<h2>3. To be confirmed by the business</h2>');
  parts.push(table(['ID', 'Question', 'Why the code cannot answer it', 'Lines'], set.open.map((o) => [o.id, o.question, o.why, o.anchors.length ? anchorList(o.anchors) : 'not in the code'])));
  parts.push('<h2>4. Traceability</h2>');
  parts.push(table(['Process step', 'Requirements', 'SAP objects'], set.steps
    .filter((s) => s.requirementIds.length || s.objects.length)
    .map((s) => [`${s.number}. ${s.label}`, s.requirementIds.join(', ') || '0', s.objects.map((o) => `${o.name}${o.custom ? '' : o.level ? ` (${o.level})` : ''}`).join(', ') || 'none'])));
  return parts.join('\n');
}

/* ---------------------------------------------------------------- docx */

const x = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xAttr = (t: string) => x(t).replace(/"/g, '&quot;');

/**
 * 3.0.21 (T08, the legal review of 05.11.2026): a model-written element of a Word file is a content control —
 * `w:sdt` with the origin in its tag (`cc:origin=ai;ai_provider=…;ai_model=…`, `aiOriginDocxTag`) and in words in
 * its title (`AI-generated (Google Gemini …)`), locked against deletion while its text stays editable
 * (`sdtLocked`). The repository has no docx library — every Word file is WordprocessingML written here and zipped
 * with JSZip — and a content control is the one element of the format that is meant to carry a machine-readable
 * label on a span of content and that Word keeps, tag and all, when the text inside it is edited, copied within
 * the document or saved again. Bookmarks lose their name on a copy and comments are a reviewer's tool; custom
 * XML would need a part of its own and a binding. Deterministic content is never wrapped.
 */
function sdtProperties(ai: DocBlockAi): string {
  return `<w:sdtPr><w:alias w:val="${xAttr(aiOriginDocxAlias(ai))}"/><w:tag w:val="${xAttr(aiOriginDocxTag(ai))}"/><w:lock w:val="sdtLocked"/></w:sdtPr>`;
}

/** Block level: paragraphs or a table, inside the body. */
function blockSdt(ai: DocBlockAi | null | undefined, content: string): string {
  return ai ? `<w:sdt>${sdtProperties(ai)}<w:sdtContent>${content}</w:sdtContent></w:sdt>` : content;
}

/** Run level: runs inside one paragraph — a table cell, or the model's part of one. */
function runSdt(ai: DocBlockAi | null | undefined, runs: string): string {
  return ai ? `<w:sdt>${sdtProperties(ai)}<w:sdtContent>${runs}</w:sdtContent></w:sdt>` : runs;
}

function run(text: string, opts: { bold?: boolean; mono?: boolean; italic?: boolean } = {}): string {
  const props = [
    opts.bold ? '<w:b/>' : '',
    opts.italic ? '<w:i/>' : '',
    opts.mono ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/>' : '',
  ].join('');
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${x(text)}</w:t></w:r>`;
}

function para(content: string, style?: string): string {
  return `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${content}</w:p>`;
}

/**
 * `styled` (a framed document, `DocxFrame`): the header row's look comes from the table style's first-row formatting
 * (`tblLook`), not from direct formatting, so a company template that restyles "Table Grid" restyles it too.
 */
function docxTable(head: string[], rows: string[][], muted: readonly number[] = [], cellAi: ReadonlyArray<DocCellAi | null> = [], ai?: DocBlockAi | null, styled = false): string {
  const text = (t: string, header: boolean, grey: boolean) => {
    const runs = grey && !header ? mutedRun(t) : run(t, { bold: header && !styled });
    // An identifier keeps its plain hyphen in Word: a non-breaking one would make "TBD-01" unfindable by the reader's
    // own search (and by every copy of the text); HTML keeps it on one line with `white-space: nowrap` instead.
    return runs;
  };
  const cell = (t: string, header: boolean, grey: boolean, model: DocCellAi | null = null) => {
    let runs = text(t, header, grey);
    if (model) {
      const [before, written] = splitSpan(t, model);
      runs = before ? text(before, header, grey) + runSdt(model.ai, text(written, header, grey)) : runSdt(model.ai, runs);
    }
    // A header cell's paragraph keeps with the next row: a table never starts with its header alone at a page's foot.
    return `<w:tc><w:tcPr>${header && !styled ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : ''}</w:tcPr>${header ? `<w:p><w:pPr><w:keepNext/></w:pPr>${runs}</w:p>` : para(runs)}</w:tc>`;
  };
  // A header row of empty cells (a key–value table) is left out.
  const hasHead = head.some((h) => h.trim());
  const headRow = hasHead
    ? [`<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${head.map((h, i) => cell(h, true, muted.includes(i))).join('')}</w:tr>`]
    : [];
  const columns = Math.max(head.length, ...rows.map((r) => r.length), 1);
  const look = styled ? tblLook({ firstRow: hasHead }) : '';
  const grid = styled ? tblGrid(columns) : '';
  const table = `<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/><w:tblW w:w="5000" w:type="pct"/>${look}</w:tblPr>${grid}${[
    ...headRow,
    ...rows.map((r, ri) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => cell(c, false, muted.includes(i), cellAi[ri]?.col === i ? cellAi[ri] : null)).join('')}</w:tr>`),
  ].join('')}</w:tbl>`;
  // A table a model wrote whole is one content control; the empty paragraph after it stays outside.
  return `${blockSdt(ai, table)}${para('')}`;
}

/** A two-column table of facts — the title page — without a header row. */
function docxKeyTable(rows: Array<[string, string]>): string {
  const cell = (t: string, key: boolean) =>
    `<w:tc><w:tcPr>${key ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/><w:tcW w:w="1400" w:type="pct"/>' : ''}</w:tcPr>${para(run(t, { bold: key }))}</w:tc>`;
  return `<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr>${rows
    .map(([k, v]) => `<w:tr>${cell(k, true)}${cell(v, false)}</w:tr>`)
    .join('')}</w:tbl>${para('')}`;
}

/** Small grey text — the source column of names and lines. */
function mutedRun(text: string): string {
  return `<w:r><w:rPr><w:color w:val="4B5563"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">${x(text)}</w:t></w:r>`;
}

/** A run in a character style of `word/styles.xml`; line breaks kept. */
function styledRun(text: string, style: string): string {
  return text
    .split('\n')
    .map((l, i) => `${i ? '<w:r><w:br/></w:r>' : ''}<w:r><w:rPr><w:rStyle w:val="${style}"/></w:rPr><w:t xml:space="preserve">${x(l)}</w:t></w:r>`)
    .join('');
}

/** Plain runs with the text's line breaks kept. */
const linesRuns = (text: string): string => text.split('\n').map((l, i) => (i ? '<w:r><w:br/></w:r>' : '') + run(l)).join('');

/**
 * Which conditional formats of the table style apply — the ISO attributes and Word 2007's hex `w:val` both, so every
 * reader that knows one of them reads the same.
 */
function tblLook(o: { firstRow?: boolean; firstColumn?: boolean }): string {
  const val = (o.firstRow ? 0x20 : 0) | (o.firstColumn ? 0x80 : 0) | 0x400 | 0x200;
  return `<w:tblLook w:val="${val.toString(16).toUpperCase().padStart(4, '0')}" w:firstRow="${o.firstRow ? 1 : 0}" w:lastRow="0" w:firstColumn="${o.firstColumn ? 1 : 0}" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/>`;
}

/** The portrait text width in twips (170 mm). */
const TEXT_WIDTH_TWIPS = 9638;

/** The table grid the schema asks for: equal columns across the text width (Word refits them to the content). */
function tblGrid(columns: number, shares?: readonly number[]): string {
  const widths = shares ?? Array.from({ length: columns }, () => 1 / columns);
  return `<w:tblGrid>${widths.map((s) => `<w:gridCol w:w="${Math.round(TEXT_WIDTH_TWIPS * s)}"/>`).join('')}</w:tblGrid>`;
}

/** A key–value box: a two-column table in the style `Facts Table`, the keys in the paragraph style `Facts Key`. */
function docxFacts(items: ReadonlyArray<readonly [string, string]>, title?: string): string {
  const cell = (t: string, key: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${key ? 1500 : 3500}" w:type="pct"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="${key ? 'FactsKey' : 'FactsValue'}"/></w:pPr>${linesRuns(t)}</w:p></w:tc>`;
  const head = title ? `<w:p><w:pPr><w:pStyle w:val="FactsTitle"/><w:keepNext/></w:pPr>${run(title)}</w:p>` : '';
  if (!items.length) return head;
  return `${head}<w:tbl><w:tblPr><w:tblStyle w:val="FactsTable"/><w:tblW w:w="5000" w:type="pct"/>${tblLook({ firstColumn: true })}</w:tblPr>${tblGrid(2, [0.3, 0.7])}${items
    .map(([k, v]) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(k, true)}${cell(v, false)}</w:tr>`)
    .join('')}</w:tbl>${para('')}`;
}

/** A row of key figures: one table row in the style `Stats Table`, each cell a value and its label. */
function docxStats(items: ReadonlyArray<{ value: string; label: string }>): string {
  if (!items.length) return '';
  const share = 1 / items.length;
  return `<w:tbl><w:tblPr><w:tblStyle w:val="StatsTable"/><w:tblW w:w="5000" w:type="pct"/>${tblLook({})}</w:tblPr>${tblGrid(items.length)}<w:tr><w:trPr><w:cantSplit/></w:trPr>${items
    .map((s) => `<w:tc><w:tcPr><w:tcW w:w="${Math.round(5000 * share)}" w:type="pct"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="StatValue"/></w:pPr>${run(s.value)}</w:p><w:p><w:pPr><w:pStyle w:val="StatLabel"/></w:pPr>${run(s.label)}</w:p></w:tc>`)
    .join('')}</w:tr></w:tbl>${para('')}`;
}

const CALLOUT_STYLE: Readonly<Record<DocCalloutTone, string>> = { neutral: 'Callout', good: 'CalloutGood', warn: 'CalloutWarn', bad: 'CalloutBad' };

/** A callout: one paragraph in a `Callout…` style, its label in the character style `Callout Label` on a line of its own. */
function docxCallout(b: Extract<DocBlock, { k: 'callout' }>): string {
  const label = b.label ? `${styledRun(b.label, 'CalloutLabel')}<w:r><w:br/></w:r>` : '';
  return blockSdt(b.ai, `<w:p><w:pPr><w:pStyle w:val="${CALLOUT_STYLE[b.tone ?? 'neutral']}"/></w:pPr>${label}${linesRuns(b.text)}</w:p>`);
}

function documentXml(set: RequirementSet, meta: RequirementsExportMeta): string {
  const b: string[] = [];
  b.push(para(run(`Functional requirements — ${meta.projectName}`), 'Title'));
  b.push(para(run(`Source: ${meta.fileName} · SHA-256 ${set.sourceSha256.slice(0, 16)}… · ${set.lineCount} lines · ${meta.date}`)));
  b.push(para(run(PROVENANCE_NOTE, { italic: true })));
  b.push(para(run('1. Overview'), 'Heading1'));
  b.push(docxTable(['ID', 'Priority', 'Requirement', 'Process step', 'Lines'], set.requirements.map((r) => [
    r.id, PRIORITY_LABEL[r.priority], `${statementOf(r, meta)}${isProposed(r, meta) ? ' (AI-generated)' : ''}`, stepLabel(set, r.stepId), anchorList(r.anchors),
  ]), [], overviewCellAi(set, meta)));
  b.push(para(run('2. Requirements by process step'), 'Heading1'));
  const groups: Array<{ title: string; items: FunctionalRequirement[] }> = [];
  const wide = set.requirements.filter((r) => !r.stepId);
  if (wide.length) groups.push({ title: 'Program-wide', items: wide });
  for (const s of set.steps) {
    const items = set.requirements.filter((r) => r.stepId === s.id);
    if (items.length) groups.push({ title: `${s.number}. ${s.label} (${s.routine})`, items });
  }
  for (const g of groups) {
    b.push(para(run(g.title), 'Heading2'));
    for (const r of g.items) {
      b.push(para(run(`${r.id} — ${PRIORITY_LABEL[r.priority]} · ${BASIS_LABEL[r.basis.kind]}`), 'Heading3'));
      b.push(blockSdt(wordingAi(r, meta), para(run(statementOf(r, meta), { bold: true }))));
      if (isProposed(r, meta)) b.push(para(run(`AI-generated. Engine wording: ${r.statement}`, { italic: true })));
      b.push(para(run('Rationale: ', { bold: true }) + run(r.rationale)));
      b.push(para(run('Priority: ', { bold: true }) + run(`${PRIORITY_LABEL[r.priority]} — ${r.priorityReason}`)));
      b.push(para(run('Lines: ', { bold: true }) + run(anchorList(r.anchors), { mono: true })));
      b.push(para(run('SAP objects: ', { bold: true }) + run(objectText(r))));
      b.push(para(run('Acceptance criteria', { bold: true })));
      r.acceptance.forEach((c, i) => b.push(para(run(`${i + 1}. Given ${c.given}, when ${c.when}, then ${c.then}.`))));
      for (const a of r.anchors.slice(0, 3)) {
        b.push(para(run(`${anchorList([a])}  `, { mono: true }) + a.quote.split('\n').map((l, i) => (i ? '<w:r><w:br/></w:r>' : '') + run(l, { mono: true })).join('')));
      }
    }
  }
  b.push(para(run('3. To be confirmed by the business'), 'Heading1'));
  b.push(para(run('The code cannot answer these. They are not requirements found in the code.')));
  b.push(docxTable(['ID', 'Question', 'Why the code cannot answer it', 'Lines'], set.open.map((o) => [o.id, o.question, o.why, o.anchors.length ? anchorList(o.anchors) : 'not in the code'])));
  b.push(para(run('4. Traceability'), 'Heading1'));
  b.push(docxTable(['Process step', 'Requirements', 'SAP objects'], set.steps
    .filter((s) => s.requirementIds.length || s.objects.length)
    .map((s) => [`${s.number}. ${s.label}`, s.requirementIds.join(', ') || '0', s.objects.map((o) => `${o.name}${o.custom ? '' : o.level ? ` (${o.level})` : ''}`).join(', ') || 'none'])));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${b.join('')}${SECTION_PORTRAIT}</w:body></w:document>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="21"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="160"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style><w:style w:type="table" w:styleId="Grid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/></w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;

/** The file set of the `.docx`, as text — exported so a spec can read what Word will. */
export function requirementsDocxParts(set: RequirementSet, meta: RequirementsExportMeta): Record<string, string> {
  const parts = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'word/styles.xml': STYLES,
    'word/document.xml': documentXml(set, meta),
  };
  return meta.aiStatement ? withCoreProperties(parts, [meta.aiStatement]) : parts;
}

export async function requirementsDocx(set: RequirementSet, meta: RequirementsExportMeta): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const [name, content] of Object.entries(requirementsDocxParts(set, meta))) zip.file(name, content);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

export function requirementsFileName(projectName: string, ext: 'md' | 'docx'): string {
  const base = projectName.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'project';
  return `${base}_functional_requirements.${ext}`;
}

/* ======================================================================
 * Non-functional requirements, and the one specification of both
 * (owner 03.10.2026: copyable for a requirement specification).
 *
 * One block list, three spellings — Markdown, HTML, WordprocessingML — so the
 * clipboard, the `.md` and the `.docx` cannot drift apart. The functional
 * exports above keep their own builders; the specification reads the same
 * functional set into blocks of its own.
 * ==================================================================== */

/**
 * Who wrote a block a model wrote (3.0.21, acceptance test T08): Markdown puts `<!-- cc:origin … -->` before it and
 * `<!-- /cc:origin -->` after it, HTML carries `data-origin`/`data-ai-provider`/`data-ai-model` on its element, Word
 * wraps it in a content control tagged with the origin (`lib/ai-marking.ts`; the statements stay in the core
 * properties too). Absent on everything the engine wrote.
 */
export type DocBlockAi = Pick<AiAuthorship, 'provider' | 'modelId'>;

/**
 * One model-written cell of a table row: its column, who wrote it, and — for a cell that opens with the engine's or
 * the account's text and then prints a model's (an answer, then the model's proposal) — the character from which on
 * the text is the model's. Every spelling marks only that part.
 */
export interface DocSpanAi {
  /** Index into the text where the model's part begins; 0 or absent: the whole text. */
  from?: number;
  ai: DocBlockAi;
}

export interface DocCellAi extends DocSpanAi {
  col: number;
}

/** The text split at a span's start: the part before (the engine's) and the model's part. */
function splitSpan(text: string, span: DocSpanAi): [string, string] {
  const from = Math.max(0, Math.min(text.length, span.from ?? 0));
  return [text.slice(0, from), text.slice(from)];
}

/** The edge of a callout: neutral (grey), good (green), warn (amber), bad (red). */
export type DocCalloutTone = 'neutral' | 'good' | 'warn' | 'bad';

/** The edge colour of each callout tone, as hex — HTML's left border and Word's `Callout…` styles. */
const CALLOUT_EDGE: Readonly<Record<DocCalloutTone, string>> = { neutral: '94A3B8', good: '15803D', warn: 'B45309', bad: 'B91C1C' };

export type DocBlock =
  /**
   * `id`: an anchor a link in the same document points at (`#pd-rules`); in Word a bookmark (`pd_rules`).
   * `span`: the part of the heading a model wrote (a step's business name after its number).
   */
  | { k: 'h'; level: 1 | 2 | 3 | 4 | 5; text: string; id?: string; span?: DocSpanAi }
  /**
   * Links into the same document (owner 11.10.2026: clickable entry questions).
   * `href` is an in-page anchor; `plain` is the section in words, printed after
   * the link in Word so a printed page still says where it leads; `tail`
   * follows the link in every spelling.
   */
  | { k: 'links'; items: Array<{ text: string; href: string; plain: string; tail?: string }> }
  | { k: 'p'; text: string; strong?: boolean; em?: boolean; ai?: DocBlockAi }
  | { k: 'note'; text: string }
  /** `muted`: columns printed small and grey (a source column of names and lines). */
  /** `ai`: a model wrote the whole table; `cellAi`: per row, the one cell a model wrote (aligned with `rows`). */
  | { k: 'table'; head: string[]; rows: string[][]; muted?: number[]; ai?: DocBlockAi; cellAi?: ReadonlyArray<DocCellAi | null> }
  | { k: 'kv'; items: Array<[string, string]> }
  | { k: 'ol'; items: string[] }
  | { k: 'code'; items: Array<{ label: string; quote: string }> }
  /** Text in the restricted format of `lib/rich-text.ts` — parsed, never passed through. */
  | { k: 'rich'; text: string }
  /**
   * The title page of a specification: title, one line under it, a table of facts. `eyebrow`: a short line above the
   * title ("Analysis report"), printed in every spelling where given.
   */
  | { k: 'titlepage'; title: string; subtitle: string; rows: Array<[string, string]>; note: string; eyebrow?: string }
  /**
   * A boxed text that stands apart from the running text — the engine's recommendation under a finding, a caveat.
   * `label` is the box's small heading ("Engine recommends"); `tone` colours its edge. Word: paragraph styles
   * `Callout`, `CalloutGood`, `CalloutWarn`, `CalloutBad` (a company template restyles them by name).
   */
  | { k: 'callout'; text: string; label?: string; tone?: DocCalloutTone; ai?: DocBlockAi }
  /**
   * A key–value box — the facts of one finding (step, level, successor), of a source. `title` stands above it.
   * Word: a two-column table in the table style `Facts Table`, no header row.
   */
  | { k: 'facts'; items: Array<[string, string]>; title?: string }
  /** A row of key figures — "11 steps · 12 rules · 2 blockers". Word: a one-row table in the table style `Stats Table`. */
  | { k: 'stats'; items: Array<{ value: string; label: string }> }
  /** A table of contents, written out (no field to update in Word). */
  | { k: 'toc'; items: Array<{ level: 1 | 2; text: string }> }
  /** `ai`: per item, who wrote it when a model did — aligned with `items`, null for the engine's. */
  | { k: 'ul'; items: string[]; ai?: ReadonlyArray<DocBlockAi | null> }
  /** A new page in Word and in print; nothing in Markdown. */
  | { k: 'pagebreak' }
  /**
   * A figure (ADR-127 (3): Figure 1 of the process description, Analyze's map): one SVG per part, each with its
   * caption — our own escaped markup (`lib/process-figure.ts`), never a model's or a source's text unescaped. Word
   * embeds every part as a picture, HTML inlines it, Markdown names it in a line.
   */
  | { k: 'figure'; caption: string; parts: Array<{ caption: string; svg: string }> };

/** An anchor id our own code writes: letters, digits and hyphens only — never a value from a model or a source. */
const SAFE_ID = /^[a-z][a-z0-9-]{0,60}$/;

/** Link text in Markdown: no bracket that would close the link. */
const mdLinkText = (t: string) => t.replace(/[[\]]/g, '');

export function blocksMarkdown(blocks: DocBlock[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.k === 'h') {
      if (b.id && SAFE_ID.test(b.id)) out.push(`<a id="${b.id}"></a>`, '');
      const [before, model] = b.span ? splitSpan(b.text, b.span) : [b.text, ''];
      out.push(`${'#'.repeat(b.level)} ${b.span && model ? `${before}${mdInline(model, b.span.ai)}` : b.text}`, '');
    } else if (b.k === 'links') {
      b.items.forEach((l) => out.push(`- ${SAFE_ID.test(l.href) ? `[${mdLinkText(l.text)}](#${l.href})` : l.text}${l.tail ? ` — ${l.tail}` : ''}`));
      out.push('');
    } else if (b.k === 'p') {
      const text = b.strong ? `**${b.text}**` : b.em ? `*${b.text}*` : b.text;
      out.push(...(b.ai ? [aiOriginMarkdownOpen(b.ai), text, '', AI_ORIGIN_MARKDOWN_CLOSE] : [text]), '');
    }
    else if (b.k === 'note') out.push(`> ${b.text}`, '');
    else if (b.k === 'table') {
      if (b.ai) out.push(aiOriginMarkdownOpen(b.ai));
      out.push(`| ${b.head.map(mdCell).join(' | ')} |`, `|${b.head.map(() => '---').join('|')}|`);
      b.rows.forEach((r, ri) => {
        const cell = b.cellAi?.[ri] ?? null;
        out.push(`| ${r.map((c, ci) => mdTableCell(c, cell?.col === ci ? cell : null)).join(' | ')} |`);
      });
      if (b.ai) out.push('', AI_ORIGIN_MARKDOWN_CLOSE);
      out.push('');
    } else if (b.k === 'kv') {
      for (const [k, v] of b.items) out.push(`- ${k}: ${v}`);
      out.push('');
    } else if (b.k === 'ol') {
      b.items.forEach((t, i) => out.push(`${i + 1}. ${t}`));
      out.push('');
    } else if (b.k === 'ul') {
      b.items.forEach((t, i) => {
        const who = b.ai?.[i];
        out.push(who ? `- ${aiOriginMarkdownOpen(who)}${t}${AI_ORIGIN_MARKDOWN_CLOSE}` : `- ${t}`);
      });
      out.push('');
    } else if (b.k === 'code' && b.items.length) {
      out.push('```abap', ...b.items.map((a) => `* ${a.label}\n${a.quote}`), '```', '');
    } else if (b.k === 'rich') {
      const md = richMarkdown(b.text);
      if (md) out.push(md, '');
    } else if (b.k === 'callout') {
      const body = `> ${b.label ? `**${b.label}** — ` : ''}${b.text.replace(/\n/g, ' ')}`;
      out.push(...(b.ai ? [aiOriginMarkdownOpen(b.ai), body, '', AI_ORIGIN_MARKDOWN_CLOSE] : [body]), '');
    } else if (b.k === 'facts') {
      if (b.title) out.push(`**${b.title}**`, '');
      for (const [k, v] of b.items) out.push(`- ${k}: ${v}`);
      out.push('');
    } else if (b.k === 'stats') {
      out.push(b.items.map((s) => `**${s.value}** ${s.label}`).join(' · '), '');
    } else if (b.k === 'titlepage') {
      if (b.eyebrow) out.push(b.eyebrow.toUpperCase(), '');
      out.push(`# ${b.title}`, '', `*${b.subtitle}*`, '', '| | |', '|---|---|');
      for (const [k, v] of b.rows) out.push(`| ${mdCell(k)} | ${mdCell(v)} |`);
      out.push('', `> ${b.note}`, '');
    } else if (b.k === 'toc') {
      out.push('## Contents', '');
      for (const item of b.items) out.push(`${item.level === 2 ? '  ' : ''}- ${item.text}`);
      out.push('');
    } else if (b.k === 'pagebreak') {
      out.push('---', '');
    } else if (b.k === 'figure') {
      // A text file carries no picture: it names the figure and where it is drawn.
      out.push(`*${b.caption}: the process map, drawn in the Word, Confluence and PDF files and in Analyze.*`, '');
    }
  }
  return out.join('\n');
}

export function blocksHtml(blocks: DocBlock[]): string {
  const td = 'style="border:1px solid #cbd5e1;padding:4px 6px;vertical-align:top"';
  const th = 'style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;background:#f1f5f9"';
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.k === 'h') parts.push(`<h${b.level}${b.id && SAFE_ID.test(b.id) ? ` id="${b.id}"` : ''}>${htmlSpan(b.text, b.span)}</h${b.level}>`);
    else if (b.k === 'links') parts.push(`<ul>${b.items.map((l) => `<li>${SAFE_ID.test(l.href) ? `<a href="#${l.href}">${esc(l.text)}</a>` : esc(l.text)}${l.tail ? ` — ${esc(l.tail)}` : ''}</li>`).join('')}</ul>`);
    else if (b.k === 'p') parts.push(`<p${aiOriginHtmlAttributes(b.ai ?? null)}>${b.strong ? `<strong>${esc(b.text)}</strong>` : b.em ? `<em>${esc(b.text)}</em>` : esc(b.text)}</p>`);
    else if (b.k === 'note') parts.push(`<p><em>${esc(b.text)}</em></p>`);
    else if (b.k === 'table') {
      parts.push(`<table${aiOriginHtmlAttributes(b.ai ?? null)} style="border-collapse:collapse"><thead><tr>${b.head.map((h) => `<th ${th}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows
        .map((r, ri) => {
          const cell = b.cellAi?.[ri] ?? null;
          return `<tr>${r.map((c, ci) => htmlCell(td, c, cell?.col === ci ? cell : null)).join('')}</tr>`;
        })
        .join('')}</tbody></table>`);
    } else if (b.k === 'kv') parts.push(`<ul>${b.items.map(([k, v]) => `<li>${esc(k)}: ${esc(v)}</li>`).join('')}</ul>`);
    else if (b.k === 'ol') parts.push(`<ol>${b.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`);
    else if (b.k === 'ul') parts.push(`<ul>${b.items.map((t, i) => `<li${aiOriginHtmlAttributes(b.ai?.[i] ?? null)}>${esc(t)}</li>`).join('')}</ul>`);
    else if (b.k === 'code' && b.items.length) {
      parts.push(`<pre style="font-family:Consolas,monospace;font-size:12px;background:#f8fafc;padding:6px">${b.items.map((a) => `${esc(a.label)}  ${esc(a.quote)}`).join('\n')}</pre>`);
    } else if (b.k === 'rich') parts.push(richHtml(b.text));
    else if (b.k === 'callout') {
      const edge = CALLOUT_EDGE[b.tone ?? 'neutral'];
      parts.push(`<aside${aiOriginHtmlAttributes(b.ai ?? null)} class="callout" style="border-left:3px solid #${edge};background:#f8fafc;padding:6px 10px;margin:8px 0">${b.label ? `<p style="margin:0;font-size:11px;letter-spacing:.06em;text-transform:uppercase;font-weight:600">${esc(b.label)}</p>` : ''}<p style="margin:0">${esc(b.text)}</p></aside>`);
    } else if (b.k === 'facts') {
      parts.push(`${b.title ? `<p><strong>${esc(b.title)}</strong></p>` : ''}<table class="facts" style="border-collapse:collapse"><tbody>${b.items
        .map(([k, v]) => `<tr><th ${th}>${esc(k)}</th><td ${td}>${esc(v)}</td></tr>`)
        .join('')}</tbody></table>`);
    } else if (b.k === 'stats') {
      parts.push(`<ul class="stats" style="list-style:none;padding:0;display:flex;gap:24px">${b.items.map((s) => `<li><strong style="font-size:1.4em">${esc(s.value)}</strong><br>${esc(s.label)}</li>`).join('')}</ul>`);
    } else if (b.k === 'titlepage') {
      parts.push(`<section class="title-page">${b.eyebrow ? `<p class="eyebrow" style="letter-spacing:.12em;text-transform:uppercase;font-weight:600">${esc(b.eyebrow)}</p>` : ''}<h1>${esc(b.title)}</h1><p><em>${esc(b.subtitle)}</em></p><table style="border-collapse:collapse"><tbody>${b.rows
        .map(([k, v]) => `<tr><th ${th}>${esc(k)}</th><td ${td}>${esc(v)}</td></tr>`)
        .join('')}</tbody></table><p><em>${esc(b.note)}</em></p></section>`);
    } else if (b.k === 'toc') {
      parts.push(`<nav aria-label="Contents"><h2>Contents</h2><ul>${b.items.map((i) => `<li${i.level === 2 ? ' style="margin-left:16px"' : ''}>${esc(i.text)}</li>`).join('')}</ul></nav>`);
    } else if (b.k === 'pagebreak') parts.push('<hr style="page-break-after:always;break-after:page;border:0">');
    else if (b.k === 'figure') {
      parts.push(b.parts.map((p) => `<figure style="margin:12px 0">${p.svg}<figcaption><em>${esc(p.caption)}</em></figcaption></figure>`).join(''));
    }
  }
  return parts.join('\n');
}

function inlineRuns(nodes: readonly RichInline[], opts: { bold?: boolean; italic?: boolean } = {}): string {
  return nodes
    .map((n) => {
      if (n.t === 'text') return n.v.split('\n').map((l, i) => (i ? '<w:r><w:br/></w:r>' : '') + run(l, opts)).join('');
      if (n.t === 'code') return run(n.v, { ...opts, mono: true });
      if (n.t === 'b') return inlineRuns(n.c, { ...opts, bold: true });
      if (n.t === 'i') return inlineRuns(n.c, { ...opts, italic: true });
      // Word gets the target in brackets: a hyperlink needs a relationship part, and the text is what matters.
      return inlineRuns(n.c, opts) + run(` (${n.href})`, opts);
    })
    .join('');
}

/** Text in the restricted format as WordprocessingML paragraphs — every text node escaped by `run`. */
export function richDocx(text: string): string {
  return parseRich(text)
    .map((blk) =>
      blk.t === 'p'
        ? para(inlineRuns(blk.c))
        : blk.items
            .map((item, i) => `<w:p><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr>${run(blk.t === 'ul' ? '• ' : `${i + 1}. `)}${inlineRuns(item)}</w:p>`)
            .join(''),
    )
    .join('');
}

const HEADING_STYLE: Record<1 | 2 | 3 | 4 | 5, string> = { 1: 'Title', 2: 'Heading1', 3: 'Heading2', 4: 'Heading3', 5: 'Heading4' };

/**
 * A heading's anchor as a Word bookmark name: letters, digits and underscores,
 * a letter first, at most 40 characters — `pd-data` → `pd_data`. Null when the
 * id is not one our code writes or does not fit.
 */
export function docxBookmarkName(id: string | undefined): string | null {
  if (!id || !SAFE_ID.test(id)) return null;
  const name = id.replace(/-/g, '_');
  return /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name) ? name : null;
}

/** An internal hyperlink to a bookmark of the same document — no relationship part needed. */
function internalLink(bookmark: string, text: string): string {
  return `<w:hyperlink w:anchor="${bookmark}" w:history="1"><w:r><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${x(text)}</w:t></w:r></w:hyperlink>`;
}

/** Every picture a document embeds: its part name in the package, its SVG, its caption and drawn size. */
export function docxFigureMedia(blocks: readonly DocBlock[]): Array<{ name: string; svg: string; caption: string; width: number; height: number }> {
  const out: Array<{ name: string; svg: string; caption: string; width: number; height: number }> = [];
  let figure = 0;
  for (const b of blocks) {
    if (b.k !== 'figure') continue;
    figure += 1;
    b.parts.forEach((p, i) => {
      const width = Number(/\swidth="(\d+(?:\.\d+)?)"/.exec(p.svg)?.[1] ?? 642);
      const height = Number(/\sheight="(\d+(?:\.\d+)?)"/.exec(p.svg)?.[1] ?? 400);
      out.push({ name: `figure${figure}-part${i + 1}`, svg: p.svg, caption: p.caption, width, height });
    });
  }
  return out;
}

/**
 * The page geometry of the Word file, in twentieths of a point: A4 upright with 2 cm margins for the text, and A4 on
 * its side with 1.27 cm margins for a figure wider than the upright text width (`lib/process-figure.ts`, `figurePage`)
 * — the same text areas the figure was laid out for, so a part is never shrunk or cut by Word.
 */
const SECTION_PORTRAIT = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>';
const SECTION_LANDSCAPE = '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr>';
/** The text width of each, in CSS px (96 dpi): 170 mm and 271.6 mm. */
export const DOCX_TEXT_WIDTH_PX = { portrait: 642, landscape: 1026 } as const;

/** A picture of the document, inline in its own centred paragraph; `png` says a raster stands beside the SVG. */
function docxPicture(id: number, media: { name: string; caption: string; width: number; height: number }, png: boolean, pageWidth: number = DOCX_TEXT_WIDTH_PX.portrait): string {
  // The text width of the page it stands on at most; 9525 EMU to the CSS pixel.
  const scale = Math.min(1, pageWidth / media.width);
  const cx = Math.round(media.width * scale * 9525);
  const cy = Math.round(media.height * scale * 9525);
  const svgRel = `rId${media.name}s`;
  const main = png ? `rId${media.name}p` : svgRel;
  // Kept with its caption: a picture never stands at the foot of a page with its caption on the next.
  return `<w:p><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${xAttr(media.name)}" descr="${xAttr(media.caption)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${xAttr(media.name)}" descr="${xAttr(media.caption)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${main}"><a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${svgRel}"/></a:ext></a:extLst></a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function blocksDocument(blocks: DocBlock[], rasters: ReadonlySet<string> = new Set(), frame: DocxFrame | null = null): string {
  const b: string[] = [];
  const framed = frame !== null;
  let sections = 0;
  // In a framed document the first section carries the cover's own head and foot (`titlePg`); every section names
  // the running head and foot, so a landscape figure section has them too.
  const section = (orient: 'portrait' | 'landscape') => {
    const plain = orient === 'portrait' ? SECTION_PORTRAIT : SECTION_LANDSCAPE;
    const first = sections++ === 0;
    if (!framed) return plain;
    const refs = `<w:headerReference w:type="default" r:id="${FRAME_REL.header}"/><w:footerReference w:type="default" r:id="${FRAME_REL.footer}"/>${
      first ? `<w:headerReference w:type="first" r:id="${FRAME_REL.headerFirst}"/><w:footerReference w:type="first" r:id="${FRAME_REL.footerFirst}"/>` : ''
    }`;
    return plain.replace('<w:sectPr>', `<w:sectPr>${refs}`).replace('</w:sectPr>', `${first ? '<w:titlePg/>' : ''}</w:sectPr>`);
  };
  const media = docxFigureMedia(blocks);
  let mediaAt = 0;
  // The headings that carry an anchor become bookmarks; a link is written only to one of them.
  const bookmarks = new Set<string>();
  for (const block of blocks) {
    const name = block.k === 'h' ? docxBookmarkName(block.id) : null;
    if (name) bookmarks.add(name);
  }
  const placed = new Set<string>();
  let bookmarkId = 0;
  for (const [at, block] of blocks.entries()) {
    if (block.k === 'h') {
      const name = docxBookmarkName(block.id);
      const [before, model] = block.span ? splitSpan(block.text, block.span) : [block.text, ''];
      const runs = block.span && model ? `${before ? run(before) : ''}${runSdt(block.span.ai, run(model))}` : run(block.text);
      if (name && !placed.has(name)) {
        placed.add(name);
        const id = bookmarkId++;
        b.push(para(`<w:bookmarkStart w:id="${id}" w:name="${name}"/>${runs}<w:bookmarkEnd w:id="${id}"/>`, HEADING_STYLE[block.level]));
      } else b.push(para(runs, HEADING_STYLE[block.level]));
    }
    else if (block.k === 'p') {
      const runs = run(block.text, { bold: block.strong, italic: block.em });
      // The line that introduces a table stays on the page of the table.
      b.push(blockSdt(block.ai, blocks[at + 1]?.k === 'table' ? `<w:p><w:pPr><w:keepNext/></w:pPr>${runs}</w:p>` : para(runs)));
    }
    else if (block.k === 'note') b.push(para(run(block.text, { italic: true })));
    else if (block.k === 'table') b.push(docxTable(block.head, block.rows, block.muted, block.cellAi ?? [], block.ai, framed));
    else if (block.k === 'callout') b.push(docxCallout(block));
    else if (block.k === 'facts') b.push(docxFacts(block.items, block.title));
    else if (block.k === 'stats') b.push(docxStats(block.items));
    else if (block.k === 'kv') for (const [k, v] of block.items) b.push(para(run(`${k}: `, { bold: true }) + run(v, { mono: k === 'Lines' })));
    else if (block.k === 'ol') block.items.forEach((t, i) => b.push(para(run(`${i + 1}. ${t}`))));
    // The bullet is the document's; the item's text is the model's when it wrote it.
    else if (block.k === 'ul') block.items.forEach((t, i) => b.push(para(block.ai?.[i] ? run('•  ') + runSdt(block.ai[i], run(t)) : run(`•  ${t}`))));
    // An internal hyperlink to the heading's bookmark, and the section in words for print;
    // without a bookmark to lead to, the words alone.
    else if (block.k === 'links') {
      block.items.forEach((l) => {
        const target = docxBookmarkName(l.href);
        const tail = `${l.tail ? ` — ${l.tail}` : ''}`;
        b.push(para(target && bookmarks.has(target)
          ? run('•  ') + internalLink(target, l.text) + run(` → ${l.plain}${tail}`)
          : run(`•  ${l.text} → ${l.plain}${tail}`)));
      });
    }
    else if (block.k === 'pagebreak') b.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    else if (block.k === 'figure') {
      // A figure wider than the upright text width stands in a section of its own on landscape pages: the paragraph
      // before it closes the upright section, the one after it closes the landscape one.
      const own = media.slice(mediaAt, mediaAt + block.parts.length);
      const landscape = own.some((m) => m.width > DOCX_TEXT_WIDTH_PX.portrait + 0.5);
      if (landscape) b.push(`<w:p><w:pPr>${section('portrait')}</w:pPr></w:p>`);
      for (const part of block.parts) {
        const m = media[mediaAt];
        mediaAt += 1;
        b.push(docxPicture(mediaAt, m, rasters.has(m.name), landscape ? DOCX_TEXT_WIDTH_PX.landscape : DOCX_TEXT_WIDTH_PX.portrait));
        b.push(`<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run(part.caption, { italic: true })}</w:p>`);
      }
      if (landscape) b.push(`<w:p><w:pPr>${section('landscape')}</w:pPr></w:p>`);
    }
    else if (block.k === 'code') {
      for (const a of block.items) {
        b.push(para(run(`${a.label}  `, { mono: true }) + a.quote.split('\n').map((l, i) => (i ? '<w:r><w:br/></w:r>' : '') + run(l, { mono: true })).join('')));
      }
    } else if (block.k === 'rich') b.push(richDocx(block.text));
    else if (block.k === 'titlepage') {
      if (framed) {
        // Named styles only, so a company template restyles the cover; the mark stands in the cover's own head.
        if (block.eyebrow) b.push(para(run(block.eyebrow), 'CoverEyebrow'));
        b.push(para(run(block.title), 'Title'));
        b.push(para(run(block.subtitle), 'Subtitle'));
        b.push(docxFacts(block.rows));
        b.push(para(run(block.note), 'CoverNote'));
      } else {
        if (block.eyebrow) b.push(para(run(block.eyebrow, { bold: true })));
        b.push(para(run(block.title), 'Title'));
        b.push(para(run(block.subtitle, { italic: true })));
        b.push(docxKeyTable(block.rows));
        b.push(para(run(block.note, { italic: true })));
      }
    } else if (block.k === 'toc') {
      if (framed) b.push(docxTocField(block.items));
      else {
        b.push(para(run('Contents'), 'Heading1'));
        for (const item of block.items) b.push(`<w:p><w:pPr><w:ind w:left="${item.level === 2 ? 440 : 0}"/></w:pPr>${run(item.text)}</w:p>`);
      }
    }
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${b.join('')}${section('portrait')}</w:body></w:document>`;
}

/* ------------------------------------------------ the frame of a report */

/**
 * The frame of a Word report (the analysis report, owner 13.12.2026): a running head on every page after the cover,
 * a foot with the page as "Page n of m" (PAGE and NUMPAGES fields), the cover's own head with the mark, and the
 * contents as a TOC field. Every word of it is handed in — this module reads no clock and knows no run.
 */
export interface DocxFrame {
  /** The running head's left half: its parts joined by " · ", the first in bold — program name, program id, "Analysis report". */
  head: readonly string[];
  /** The running head's right half — the run id. */
  headRight: string;
  /** The foot's left half — "Restates signed run … · not signed · created …"; "Page n of m" stands right. */
  foot: string;
  /** The mark on the cover's head, left (paragraph style `Cover Mark`) — "Clean-Core.io". */
  mark: string;
  /** The cover's head, right — "Restates signed run …". */
  coverRight: string;
}

const FRAME_REL = { header: 'rIdHdrDefault', footer: 'rIdFtrDefault', headerFirst: 'rIdHdrFirst', footerFirst: 'rIdFtrFirst', settings: 'rIdSettings' } as const;

/** A tab to the right margin, wherever that is on the page (upright or on its side). */
const RIGHT_TAB = '<w:r><w:ptab w:relativeTo="margin" w:alignment="right" w:leader="none"/></w:r>';

/** A field (PAGE, NUMPAGES): begin, instruction, separate, a cached result Word replaces, end. */
function docxField(instruction: string, cached: string): string {
  return `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instruction} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${x(cached)}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
}

/**
 * The contents as a TOC field over the heading styles (`\o`), its entries hyperlinks (`\h`), inside the content control
 * Word gives its own tables of contents. The entries the model listed stand in it as the field's result until Word
 * updates it (`updateFields` in the settings) — so a reader that never updates fields still shows the contents.
 */
function docxTocField(items: ReadonlyArray<{ level: 1 | 2; text: string }>): string {
  const depth = items.some((i) => i.level === 2) ? 2 : 1;
  const begin = `<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-${depth}" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
  const entries = items.length
    ? items.map((item, i) => `<w:p><w:pPr><w:pStyle w:val="TOC${item.level}"/></w:pPr>${i === 0 ? begin : ''}${run(item.text)}</w:p>`)
    : [`<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>${begin}</w:p>`];
  const end = '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
  return `<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent><w:p><w:pPr><w:pStyle w:val="TOCHeading"/></w:pPr>${run('Contents')}</w:p>${entries.join('')}${end}</w:sdtContent></w:sdt>`;
}

const PART_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const xmlPart = (tag: 'hdr' | 'ftr' | 'settings', body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${tag} ${PART_NS}>${body}</w:${tag}>`;

/** The mark as runs: the part after its last dot ("io") in the brand green, the rest as the style says. */
function markRuns(mark: string): string {
  const dot = mark.lastIndexOf('.');
  if (dot <= 0) return run(mark);
  return `${run(mark.slice(0, dot))}<w:r><w:rPr><w:color w:val="15803D"/></w:rPr><w:t xml:space="preserve">${x(mark.slice(dot))}</w:t></w:r>`;
}

/** The header, footer and settings parts of a framed document, by package path. */
function framePartsOf(frame: DocxFrame): Record<string, string> {
  const head = frame.head.filter((h) => h.trim() !== '').map((h, i) => (i ? run(` · ${h}`) : run(h, { bold: true }))).join('');
  const small = (t: string) => `<w:r><w:rPr><w:b w:val="0"/><w:color w:val="4B5563"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
  return {
    'word/header1.xml': xmlPart('hdr', `<w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr>${head}${RIGHT_TAB}${run(frame.headRight, { mono: true })}</w:p>`),
    'word/footer1.xml': xmlPart('ftr', `<w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr>${run(frame.foot)}${RIGHT_TAB}${run('Page ')}${docxField('PAGE', '1')}${run(' of ')}${docxField('NUMPAGES', '1')}</w:p>`),
    'word/header2.xml': xmlPart('hdr', `<w:p><w:pPr><w:pStyle w:val="CoverMark"/></w:pPr>${markRuns(frame.mark)}${RIGHT_TAB}${small(frame.coverRight)}</w:p>`),
    'word/footer2.xml': xmlPart('ftr', '<w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr></w:p>'),
    // Fields (contents, NUMPAGES) are brought up to date when the file is opened.
    'word/settings.xml': xmlPart('settings', '<w:updateFields w:val="true"/>'),
  };
}

/** The frame's parts added to a package: the parts themselves, their content types and their relationships. */
function withFrame(parts: Record<string, string>, frame: DocxFrame): Record<string, string> {
  const ct = (name: string, type: string) => `<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`;
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  return {
    ...parts,
    ...framePartsOf(frame),
    '[Content_Types].xml': parts['[Content_Types].xml'].replace(
      '</Types>',
      `${ct('header1.xml', 'header')}${ct('header2.xml', 'header')}${ct('footer1.xml', 'footer')}${ct('footer2.xml', 'footer')}${ct('settings.xml', 'settings')}</Types>`,
    ),
    'word/_rels/document.xml.rels': parts['word/_rels/document.xml.rels'].replace(
      '</Relationships>',
      `${rel(FRAME_REL.header, 'header', 'header1.xml')}${rel(FRAME_REL.headerFirst, 'header', 'header2.xml')}${rel(FRAME_REL.footer, 'footer', 'footer1.xml')}${rel(FRAME_REL.footerFirst, 'footer', 'footer2.xml')}${rel(FRAME_REL.settings, 'settings', 'settings.xml')}</Relationships>`,
    ),
  };
}

const STYLES_WITH_H4 = STYLES.replace(
  '</w:styles>',
  '<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="40"/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:sz w:val="21"/></w:rPr></w:style></w:styles>',
);

/**
 * The styles of the block documents beyond the headings — every one named, so a customer's template (`.dotx`,
 * "Automatically update document styles") restyles them by name: Word's own Subtitle, header, footer, TOC Heading,
 * toc 1–2 and Table Grid's first row; and the document's own Cover Mark, Cover Eyebrow, Cover Note, Callout (four
 * tones), Callout Label, Facts Table/Title/Key/Value, Stats Table, Stat Value and Stat Label.
 */
const pStyle = (id: string, name: string, pPr: string, rPr: string, extra = '') =>
  `<w:style w:type="paragraph" w:styleId="${id}"${extra}><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}</w:style>`;
const calloutStyle = (id: string, name: string, edge: string) =>
  pStyle(id, name, `<w:keepLines/><w:pBdr><w:left w:val="single" w:sz="18" w:space="6" w:color="${edge}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/><w:spacing w:before="80" w:after="160"/><w:ind w:left="170" w:right="113"/>`, '');
const RIGHT_TAB_STOP = `<w:tabs><w:tab w:val="right" w:pos="${TEXT_WIDTH_TWIPS}"/></w:tabs>`;
const BLOCK_STYLES = [
  pStyle('Subtitle', 'Subtitle', '<w:spacing w:after="240"/>', '<w:color w:val="374151"/><w:sz w:val="24"/>'),
  pStyle('Header', 'header', `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="E5E7EB"/></w:pBdr>${RIGHT_TAB_STOP}<w:spacing w:after="0"/>`, '<w:color w:val="4B5563"/><w:sz w:val="16"/>'),
  pStyle('Footer', 'footer', `<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="E5E7EB"/></w:pBdr>${RIGHT_TAB_STOP}<w:spacing w:after="0"/>`, '<w:color w:val="4B5563"/><w:sz w:val="16"/>'),
  pStyle('TOCHeading', 'TOC Heading', '<w:keepNext/><w:spacing w:before="240" w:after="120"/>', '<w:b/><w:sz w:val="30"/>'),
  pStyle('TOC1', 'toc 1', `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TEXT_WIDTH_TWIPS}"/></w:tabs><w:spacing w:after="60"/>`, ''),
  pStyle('TOC2', 'toc 2', `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TEXT_WIDTH_TWIPS}"/></w:tabs><w:spacing w:after="40"/><w:ind w:left="220"/>`, ''),
  pStyle('CoverMark', 'Cover Mark', `${RIGHT_TAB_STOP}<w:spacing w:after="0"/>`, '<w:b/><w:color w:val="0F172A"/><w:sz w:val="26"/>'),
  pStyle('CoverEyebrow', 'Cover Eyebrow', '<w:spacing w:before="1200" w:after="80"/>', '<w:b/><w:caps/><w:color w:val="15803D"/><w:spacing w:val="20"/><w:sz w:val="20"/>'),
  pStyle('CoverNote', 'Cover Note', '<w:spacing w:before="160"/>', '<w:color w:val="374151"/><w:sz w:val="18"/>'),
  calloutStyle('Callout', 'Callout', CALLOUT_EDGE.neutral),
  calloutStyle('CalloutGood', 'Callout Good', CALLOUT_EDGE.good),
  calloutStyle('CalloutWarn', 'Callout Warn', CALLOUT_EDGE.warn),
  calloutStyle('CalloutBad', 'Callout Bad', CALLOUT_EDGE.bad),
  '<w:style w:type="character" w:styleId="CalloutLabel"><w:name w:val="Callout Label"/><w:rPr><w:b/><w:caps/><w:color w:val="4B5563"/><w:spacing w:val="10"/><w:sz w:val="16"/></w:rPr></w:style>',
  pStyle('FactsTitle', 'Facts Title', '<w:keepNext/><w:spacing w:before="120" w:after="60"/>', '<w:b/>'),
  pStyle('FactsKey', 'Facts Key', '<w:spacing w:after="0"/>', '<w:color w:val="4B5563"/>'),
  pStyle('FactsValue', 'Facts Value', '<w:spacing w:after="0"/>', ''),
  pStyle('StatValue', 'Stat Value', '<w:keepNext/><w:spacing w:before="80" w:after="0"/>', '<w:b/><w:sz w:val="36"/>'),
  pStyle('StatLabel', 'Stat Label', '<w:spacing w:after="80"/>', '<w:color w:val="4B5563"/><w:sz w:val="18"/>'),
  '<w:style w:type="table" w:styleId="FactsTable"><w:name w:val="Facts Table"/><w:tblPr><w:tblBorders><w:insideH w:val="single" w:sz="4" w:color="E5E7EB"/></w:tblBorders><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>',
  '<w:style w:type="table" w:styleId="StatsTable"><w:name w:val="Stats Table"/><w:tblPr><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="240" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tcPr><w:tcBorders><w:top w:val="single" w:sz="18" w:color="0F172A"/></w:tcBorders></w:tcPr></w:style>',
].join('');

/** Table Grid's first row: bold on a light fill — a framed document's header rows take their look from here. */
const GRID_FIRST_ROW = '<w:tblStylePr w:type="firstRow"><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/></w:rPr><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr></w:tblStylePr>';

const STYLES_BLOCKS = STYLES_WITH_H4.replace('</w:styles>', `${BLOCK_STYLES}</w:styles>`);
/** A framed document's styles: Table Grid with its first-row format. Without a frame no table takes it. */
const STYLES_BLOCKS_FRAMED = STYLES_BLOCKS.replace('</w:tblPr></w:style>', `</w:tblPr>${GRID_FIRST_ROW}</w:style>`);

const PACKAGE_PARTS: Record<string, string> = {
  '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
  '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
};

/**
 * Roadmap 3.0.17 (AI Act Art. 50(2)): a document with model-written text carries the statement in its core
 * properties (`docProps/core.xml`, `dc:description`) — the metadata a Word file has where a source has a comment.
 * A document with the text of several models names every one, joined by `; ` in the same field. Without one the
 * parts are exactly the ones before.
 */
export interface DocxMeta {
  /** The AI marking statement (`lib/ai-marking.ts`), or absent for a document with the engine's text alone. */
  aiStatement?: string | null;
  /** Several statements, for a document that carries the text of several models; every one is written. */
  aiStatements?: readonly string[] | null;
  /**
   * The frame of a report (`DocxFrame`): running head, foot with page fields, the cover's own head, the contents as a
   * TOC field and header rows styled by the table style. Absent: the document exactly as before.
   */
  frame?: DocxFrame | null;
}

/** Every statement a `DocxMeta` names, once each, in order. */
function docxStatementsOf(meta: DocxMeta): string[] {
  const all = [...(meta.aiStatements ?? []), ...(meta.aiStatement ? [meta.aiStatement] : [])].filter((s) => s.trim() !== '');
  return [...new Set(all)];
}

function withCoreProperties(parts: Record<string, string>, statements: readonly string[]): Record<string, string> {
  const description = statements.join('; ');
  return {
    ...parts,
    '[Content_Types].xml': parts['[Content_Types].xml'].replace(
      '</Types>',
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    ),
    '_rels/.rels': parts['_rels/.rels'].replace(
      '</Relationships>',
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
    ),
    'docProps/core.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description>${x(description)}</dc:description></cp:coreProperties>`,
  };
}

/**
 * The text parts of the `.docx`. A document with a figure carries each part as `word/media/<name>.svg` with its
 * relationship; `rasters` names the parts a PNG stands beside (`word/media/<name>.png`, drawn by `blocksDocx` in the
 * browser) — Word draws the SVG, an older reader the PNG. Without a figure the parts are exactly the ones before.
 */
export function blocksDocxParts(blocks: DocBlock[], meta: DocxMeta = {}, rasters: ReadonlySet<string> = new Set()): Record<string, string> {
  const frame = meta.frame ?? null;
  let parts: Record<string, string> = { ...PACKAGE_PARTS, 'word/styles.xml': frame ? STYLES_BLOCKS_FRAMED : STYLES_BLOCKS, 'word/document.xml': blocksDocument(blocks, rasters, frame) };
  if (frame) parts = withFrame(parts, frame);
  const media = docxFigureMedia(blocks);
  if (media.length) {
    parts['[Content_Types].xml'] = parts['[Content_Types].xml'].replace(
      '<Default Extension="xml" ContentType="application/xml"/>',
      `<Default Extension="xml" ContentType="application/xml"/><Default Extension="svg" ContentType="image/svg+xml"/>${rasters.size ? '<Default Extension="png" ContentType="image/png"/>' : ''}`,
    );
    const rels = media
      .map((m) => `<Relationship Id="rId${m.name}s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}.svg"/>${rasters.has(m.name) ? `<Relationship Id="rId${m.name}p" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}.png"/>` : ''}`)
      .join('');
    parts['word/_rels/document.xml.rels'] = parts['word/_rels/document.xml.rels'].replace('</Relationships>', `${rels}</Relationships>`);
    for (const m of media) parts[`word/media/${m.name}.svg`] = m.svg;
  }
  const statements = docxStatementsOf(meta);
  return statements.length ? withCoreProperties(parts, statements) : parts;
}

/** A PNG of an SVG at twice its size, drawn by the browser; null where there is no browser or drawing fails. */
async function rasterOf(svg: string, width: number, height: number): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('The figure could not be drawn.'));
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * 2);
    canvas.height = Math.round(height * 2);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export async function blocksDocx(blocks: DocBlock[], meta: DocxMeta = {}): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const rasters = new Map<string, Uint8Array>();
  for (const m of docxFigureMedia(blocks)) {
    const png = await rasterOf(m.svg, m.width, m.height);
    if (png) rasters.set(m.name, png);
  }
  for (const [name, content] of Object.entries(blocksDocxParts(blocks, meta, new Set(rasters.keys())))) zip.file(name, content);
  for (const [name, png] of rasters) zip.file(`word/media/${name}.png`, png);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* ---------------------------------------------------- non-functional */

export const NFR_PROVENANCE_NOTE =
  'Every non-functional requirement below is read by the Clean-Core.io engine from the ABAP source; the line anchors (L…) point at that source, and only code an entry point reaches counts. The questions to be decided are what the code cannot answer — service levels, volumes, retention periods, roles, the cutover date. They are not requirements found in the code, and no value is assumed for them. AI-generated proposals, where listed, are marked and were not checked against the code.';

/** The design model's text for one category, with what it names of this program. */
export interface NfrProposalExport {
  text: string;
  /** Tables, objects or question IDs of this program the text names; empty = generic. */
  references: string[];
}

export interface NfrExportMeta {
  projectName: string;
  fileName: string;
  /** ISO date, handed in: this module reads no clock. */
  date: string;
  proposals?: Partial<Record<NfrCategory, NfrProposalExport>> | null;
  /**
   * Roadmap 3.0.17: the AI marking statement of the model that wrote the proposals. Every export that prints one
   * carries it — the Markdown header comment, the HTML comment and `<meta name="ai-generated">`, the Word file's
   * core properties; an export without a printed proposal carries nothing.
   */
  aiStatement?: string | null;
  /**
   * 3.0.21 (T08): who wrote the proposals, so each printed proposal is marked where it stands. Absent or null: the
   * design model's call is not recorded per project, and the mark says "not-recorded".
   */
  proposalsAi?: DocBlockAi | null;
}

export const NFR_STATUS_WORD: Readonly<Record<NfrCategoryStatus, string>> = {
  grounded: 'Grounded in the code',
  decision: 'Needs a decision',
  none: 'Nothing found in the code',
};

function nfrAcceptance(r: NonFunctionalRequirement): string[] {
  return r.acceptance.map((c) => `Given ${c.given}, when ${c.when}, then ${c.then}.`);
}

const ownerPhrase = (qn: NfrQuestion) => (qn.owner === 'business' ? 'the business' : 'IT operations');

/** One non-functional requirement as plain text — the per-row "Copy". */
export function nfrText(r: NonFunctionalRequirement): string {
  return [
    `${r.id} · ${PRIORITY_LABEL[r.priority]} · ${NFR_CATEGORY_LABEL[r.category]}`,
    r.statement,
    `Rationale: ${r.rationale}`,
    `Priority: ${PRIORITY_LABEL[r.priority]} — ${r.priorityReason}`,
    `Lines: ${anchorList(r.anchors)}`,
    `Read from: ${NFR_SIGNAL_LABEL[r.signal]}${r.objects.length ? ` (${r.objects.join(', ')})` : ''}`,
    ...(r.acceptance.length ? ['Acceptance criteria:', ...nfrAcceptance(r).map((t, i) => `  ${i + 1}. ${t}`)] : ['Acceptance criteria: none the code makes testable.']),
    'Provenance: reconstructed from the code by the engine.',
  ].join('\n');
}

/** One question as plain text — the per-question "Copy". */
export function nfrQuestionText(qn: NfrQuestion): string {
  return [
    `${qn.id} · To be decided by ${ownerPhrase(qn)} · ${NFR_CATEGORY_LABEL[qn.category]}`,
    qn.question,
    `Evidence: ${qn.evidence}`,
    `Lines: ${qn.anchors.length ? anchorList(qn.anchors) : 'not in the code'}`,
    'Provenance: not determined — the code cannot answer it.',
  ].join('\n');
}

function nfrRequirementBlocks(set: NfrSet, level: 3 | 4, prefix: string): DocBlock[] {
  const out: DocBlock[] = [];
  NFR_CATEGORIES.forEach((category, i) => {
    const summary = set.categories.find((c) => c.category === category)!;
    const items = set.requirements.filter((r) => r.category === category);
    out.push({ k: 'h', level, text: `${prefix}${i + 1} ${NFR_CATEGORY_LABEL[category]}` });
    if (!items.length) {
      out.push({
        k: 'p',
        em: true,
        text: summary.questions
          ? `Nothing found in the code. ${summary.questions} question${summary.questions === 1 ? '' : 's'} to be decided: ${set.questions.filter((x) => x.category === category).map((x) => x.id).join(', ')}.`
          : 'Nothing found in the code.',
      });
    }
    for (const r of items) {
      out.push({ k: 'h', level: (level + 1) as 4 | 5, text: `${r.id} — ${PRIORITY_LABEL[r.priority]} · ${NFR_SIGNAL_LABEL[r.signal]}` });
      out.push({ k: 'p', text: r.statement, strong: true });
      out.push({
        k: 'kv',
        items: [
          ['Rationale', r.rationale],
          ['Priority', `${PRIORITY_LABEL[r.priority]} — ${r.priorityReason}`],
          ['Lines', anchorList(r.anchors)],
          ['Objects', r.objects.length ? r.objects.join(', ') : 'none named'],
          ['Provenance', 'reconstructed from the code'],
        ],
      });
      if (r.acceptance.length) {
        out.push({ k: 'p', text: 'Acceptance criteria', strong: true });
        out.push({ k: 'ol', items: nfrAcceptance(r) });
      }
      out.push({ k: 'code', items: r.anchors.slice(0, 3).map((a) => ({ label: anchorList([a]), quote: a.quote })) });
    }
    if (summary.unreached.length) {
      out.push({
        k: 'p',
        em: true,
        text: `Not counted — in routines no entry point reaches: ${summary.unreached.slice(0, 6).map((u) => `${u.what} in ${u.routine} (L${u.line})`).join('; ')}${summary.unreached.length > 6 ? `; ${summary.unreached.length - 6} more` : ''}.`,
      });
    }
  });
  return out;
}

function nfrOverviewTable(set: NfrSet): DocBlock {
  return {
    k: 'table',
    head: ['Category', 'Grounded in the code', 'To be decided', 'Status'],
    rows: set.categories.map((c) => [c.label, String(c.grounded), String(c.questions), NFR_STATUS_WORD[c.status]]),
  };
}

function nfrListTable(set: NfrSet): DocBlock {
  return {
    k: 'table',
    head: ['ID', 'Category', 'Priority', 'Requirement', 'Lines'],
    rows: set.requirements.map((r) => [r.id, NFR_CATEGORY_LABEL[r.category], PRIORITY_LABEL[r.priority], r.statement, anchorList(r.anchors)]),
  };
}

function questionRows(questions: readonly NfrQuestion[]): string[][] {
  return questions.map((qn) => [qn.id, NFR_CATEGORY_LABEL[qn.category], NFR_OWNER_LABEL[qn.owner], qn.question, qn.evidence, qn.anchors.length ? anchorList(qn.anchors) : 'not in the code']);
}

function proposalEntries(meta: Pick<NfrExportMeta, 'proposals'>): Array<[NfrCategory, NfrProposalExport]> {
  const entries: Array<[NfrCategory, NfrProposalExport]> = [];
  for (const c of NFR_CATEGORIES) {
    const p = meta.proposals?.[c];
    if (p && p.text.trim()) entries.push([c, p]);
  }
  return entries;
}

/** True when the export prints an AI-generated draft's text: one that names something of this program (`proposalBlocks`). */
function printsNfrProposal(meta: Pick<NfrExportMeta, 'proposals'>): boolean {
  return proposalEntries(meta).some(([, p]) => p.references.length > 0);
}

/**
 * Roadmap 3.0.17 (AI Act Art. 50(2)): the statement an NFR or specification export carries — the one handed in,
 * and only when the output actually holds model text. Markdown, HTML and Word read it from here alike.
 */
function nfrAiStatements(meta: { aiStatement?: string | null }, modelText: boolean): string[] {
  return modelText && meta.aiStatement ? [meta.aiStatement] : [];
}

/** Markdown has no file name here: the comment syntax is the one of any `.md` file. */
const markedMarkdown = (markdown: string, statements: readonly string[]) => withAiMarkings('export.md', markdown, statements);

function proposalBlocks(meta: NfrExportMeta, level: 2 | 3, title: string): DocBlock[] {
  const entries = proposalEntries(meta);
  if (!entries.length) return [];
  const specific = entries.filter(([, p]) => p.references.length);
  const generic = entries.length - specific.length;
  const out: DocBlock[] = [{ k: 'h', level, text: title }];
  out.push({ k: 'p', em: true, text: 'Written by the design model with the solution design. Proposals, not requirements: not checked against the code.' });
  // The proposal is the model's; the category and the names it was found to name are the engine's.
  const who = meta.proposalsAi ?? UNRECORDED_ELEMENT_AI;
  if (specific.length) {
    out.push({
      k: 'table',
      head: ['Category', 'AI-generated proposal', 'Names'],
      rows: specific.map(([c, p]) => [NFR_CATEGORY_LABEL[c], p.text.trim(), p.references.join(', ')]),
      cellAi: specific.map(() => ({ col: 1, ai: who })),
    });
  }
  if (generic) out.push({ k: 'p', text: `${generic} further proposal${generic === 1 ? '' : 's'} named nothing from this program and ${generic === 1 ? 'is' : 'are'} left out.` });
  return out;
}

function nfrBlocks(set: NfrSet, meta: NfrExportMeta): DocBlock[] {
  return [
    { k: 'h', level: 1, text: `Non-functional requirements — ${meta.projectName}` },
    { k: 'p', text: `Source: ${meta.fileName} · SHA-256 ${set.sourceSha256.slice(0, 16)}… · ${set.lineCount} lines · ${meta.date}` },
    { k: 'note', text: NFR_PROVENANCE_NOTE },
    {
      k: 'p',
      text: `${set.counts.total} requirements grounded in the code (${set.counts.must} Must, ${set.counts.should} Should, ${set.counts.could} Could) in ${set.counts.categoriesGrounded} of ${NFR_CATEGORIES.length} categories. ${set.counts.questions} questions to be decided by the business or IT operations.`,
    },
    { k: 'h', level: 2, text: '1. Overview by category' },
    nfrOverviewTable(set),
    { k: 'h', level: 2, text: '2. Requirements' },
    nfrListTable(set),
    ...nfrRequirementBlocks(set, 3, '2.'),
    { k: 'h', level: 2, text: '3. To be decided by the business / IT operations' },
    { k: 'p', text: 'The code cannot answer these. They are questions, not requirements found in the code.' },
    { k: 'table', head: ['ID', 'Category', 'Owner', 'Question', 'Evidence', 'Lines'], rows: questionRows(set.questions) },
    ...proposalBlocks(meta, 2, '4. AI-generated proposals'),
  ];
}

const nfrStatements = (meta: NfrExportMeta) => nfrAiStatements(meta, printsNfrProposal(meta));

export const nfrMarkdown = (set: NfrSet, meta: NfrExportMeta): string => markedMarkdown(blocksMarkdown(nfrBlocks(set, meta)), nfrStatements(meta));
export const nfrHtml = (set: NfrSet, meta: NfrExportMeta): string => withAiMarkingHtml(blocksHtml(nfrBlocks(set, meta)), nfrStatements(meta));
export const nfrDocxParts = (set: NfrSet, meta: NfrExportMeta): Record<string, string> => blocksDocxParts(nfrBlocks(set, meta), { aiStatements: nfrStatements(meta) });
export const nfrDocx = (set: NfrSet, meta: NfrExportMeta): Promise<Blob> => blocksDocx(nfrBlocks(set, meta), { aiStatements: nfrStatements(meta) });

/* ---------------------------------------------- the one specification */

/**
 * Functional open topics the non-functional questions ask more precisely —
 * left out of the specification so the reader is not asked twice.
 */
export const FR_TOPICS_COVERED_BY_NFR: ReadonlySet<string> = new Set(['authorization', 'retention', 'volume']);

function frBlocks(set: RequirementSet, meta: RequirementsExportMeta): DocBlock[] {
  const out: DocBlock[] = [];
  out.push({ k: 'h', level: 3, text: 'A.1 Overview' });
  out.push({
    k: 'table',
    head: ['ID', 'Priority', 'Requirement', 'Process step', 'Lines'],
    rows: set.requirements.map((r) => [r.id, PRIORITY_LABEL[r.priority], `${statementOf(r, meta)}${isProposed(r, meta) ? ' (AI-generated)' : ''}`, stepLabel(set, r.stepId), anchorList(r.anchors)]),
    cellAi: overviewCellAi(set, meta),
  });
  out.push({ k: 'h', level: 3, text: 'A.2 Requirements by process step' });
  const groups: Array<{ title: string; items: FunctionalRequirement[] }> = [];
  const wide = set.requirements.filter((r) => !r.stepId);
  if (wide.length) groups.push({ title: 'Program-wide', items: wide });
  for (const s of set.steps) {
    const items = set.requirements.filter((r) => r.stepId === s.id);
    if (items.length) groups.push({ title: `${s.number}. ${s.label} (${s.routine}${s.anchor ? `, ${anchorList([s.anchor])}` : ''})`, items });
  }
  groups.forEach((g, gi) => {
    out.push({ k: 'h', level: 4, text: `A.2.${gi + 1} ${g.title}` });
    for (const r of g.items) {
      out.push({ k: 'h', level: 5, text: `${r.id} — ${PRIORITY_LABEL[r.priority]} · ${BASIS_LABEL[r.basis.kind]}` });
      const who = wordingAi(r, meta);
      out.push({ k: 'p', text: statementOf(r, meta), strong: true, ...(who ? { ai: who } : {}) });
      if (isProposed(r, meta)) out.push({ k: 'p', em: true, text: `AI-generated. Engine wording: ${r.statement}` });
      out.push({
        k: 'kv',
        items: [
          ['Rationale', r.rationale],
          ['Priority', `${PRIORITY_LABEL[r.priority]} — ${r.priorityReason}`],
          ['Lines', anchorList(r.anchors)],
          ['SAP objects', objectText(r)],
          ['Provenance', `reconstructed from the code${isProposed(r, meta) ? '; wording proposed by a model' : ''}`],
        ],
      });
      out.push({ k: 'p', text: 'Acceptance criteria', strong: true });
      out.push({ k: 'ol', items: r.acceptance.map((c) => `Given ${c.given}, when ${c.when}, then ${c.then}.`) });
      out.push({ k: 'code', items: r.anchors.slice(0, 3).map((a) => ({ label: anchorList([a]), quote: a.quote })) });
    }
  });
  out.push({ k: 'h', level: 3, text: 'A.3 Traceability' });
  out.push({
    k: 'table',
    head: ['Process step', 'Requirements', 'SAP objects'],
    rows: set.steps
      .filter((s) => s.requirementIds.length || s.objects.length)
      .map((s) => [`${s.number}. ${s.label}`, s.requirementIds.join(', ') || '0', s.objects.map((o) => `${o.name}${o.custom ? '' : o.level ? ` (${o.level})` : ''}`).join(', ') || 'none']),
  });
  return out;
}

export type SpecificationMeta = RequirementsExportMeta & Pick<NfrExportMeta, 'proposals' | 'proposalsAi'>;

function specificationBlocks(fr: RequirementSet, nfr: NfrSet, meta: SpecificationMeta): DocBlock[] {
  const frOpen = fr.open.filter((o) => !FR_TOPICS_COVERED_BY_NFR.has(o.topic));
  return [
    { k: 'h', level: 1, text: `Requirements specification — ${meta.projectName}` },
    { k: 'p', text: `Source: ${meta.fileName} · SHA-256 ${fr.sourceSha256.slice(0, 16)}… · ${fr.lineCount} lines · ${meta.date}` },
    { k: 'note', text: PROVENANCE_NOTE },
    { k: 'note', text: NFR_PROVENANCE_NOTE },
    { k: 'p', text: `${fr.counts.total} functional and ${nfr.counts.total} non-functional requirements read from the code; ${frOpen.length + nfr.counts.questions} questions to be decided.` },
    { k: 'h', level: 2, text: 'A. Functional requirements' },
    ...frBlocks(fr, meta),
    { k: 'h', level: 2, text: 'B. Non-functional requirements' },
    { k: 'h', level: 3, text: 'B.1 Overview by category' },
    nfrOverviewTable(nfr),
    { k: 'h', level: 3, text: 'B.2 Requirements' },
    nfrListTable(nfr),
    ...nfrRequirementBlocks(nfr, 4, 'B.2.'),
    { k: 'h', level: 2, text: 'C. To be decided by the business / IT operations' },
    { k: 'p', text: 'The code cannot answer these. They are questions, not requirements found in the code.' },
    {
      k: 'table',
      head: ['ID', 'Area', 'Owner', 'Question', 'Evidence', 'Lines'],
      rows: [
        ...frOpen.map((o) => [o.id, 'Functional', 'Business', o.question, o.why, o.anchors.length ? anchorList(o.anchors) : 'not in the code']),
        ...questionRows(nfr.questions),
      ],
    },
    ...proposalBlocks(meta, 2, 'D. AI-generated proposals for the non-functional requirements'),
  ];
}

/** The specification prints model text when it prints an NFR proposal or a model's wording of a functional requirement. */
const specificationStatements = (fr: RequirementSet, meta: SpecificationMeta) =>
  nfrAiStatements(meta, printsNfrProposal(meta) || fr.requirements.some((r) => isProposed(r, meta)));

export const specificationMarkdown = (fr: RequirementSet, nfr: NfrSet, meta: SpecificationMeta): string => markedMarkdown(blocksMarkdown(specificationBlocks(fr, nfr, meta)), specificationStatements(fr, meta));
export const specificationHtml = (fr: RequirementSet, nfr: NfrSet, meta: SpecificationMeta): string => withAiMarkingHtml(blocksHtml(specificationBlocks(fr, nfr, meta)), specificationStatements(fr, meta));
export const specificationDocxParts = (fr: RequirementSet, nfr: NfrSet, meta: SpecificationMeta): Record<string, string> => blocksDocxParts(specificationBlocks(fr, nfr, meta), { aiStatements: specificationStatements(fr, meta) });
export const specificationDocx = (fr: RequirementSet, nfr: NfrSet, meta: SpecificationMeta): Promise<Blob> => blocksDocx(specificationBlocks(fr, nfr, meta), { aiStatements: specificationStatements(fr, meta) });

export function exportFileName(projectName: string, kind: 'non-functional' | 'specification', ext: 'md' | 'docx'): string {
  const base = projectName.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'project';
  return `${base}_${kind === 'non-functional' ? 'non_functional_requirements' : 'requirements_specification'}.${ext}`;
}
