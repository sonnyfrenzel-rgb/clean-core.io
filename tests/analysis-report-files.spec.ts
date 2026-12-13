import { test, expect } from '@playwright/test';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import { XMLValidator } from 'fast-xml-parser';
import { blocksDocxParts, blocksHtml, blocksMarkdown, type DocBlock } from '../lib/requirements-export';
import {
  HANDOVER_REPORT_NAME,
  WORKBOOK_MAX_WIDTH,
  columnLetters,
  handoverDocx,
  handoverDocxFrame,
  handoverDocxParts,
  handoverWorkbook,
  workbookColumns,
  type HandoverExcel,
} from '../lib/analysis-handover-files';
import type { HandoverTable } from '../lib/analysis-handover';

/**
 * The files of the analysis report v2 (owner, 13.12.2026), read back the way Word and Excel read them: the `.docx`
 * unzipped — running head, foot with PAGE/NUMPAGES fields, the cover's own head, the TOC field, named styles a company
 * template restyles, header rows that repeat — and the `.xlsx` loaded with exceljs — styled, frozen, filtered header,
 * widths from the content. The blocks are written here, so the spec holds the generator, not the report's model.
 * Server-free: `npx playwright test -c playwright.serverfree.config.ts analysis-report-files`.
 */

const FRAME_INPUT = { program: 'Z_MM_PO_APPROVAL', title: 'Emergency purchase approval', runId: 'run_8f3c2a91', createdOn: '2026-12-13' };

const WIDE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><rect width="900" height="300" fill="#fff"/></svg>';

/** One block of every kind the report uses: cover, contents, chapters with tables, cards, callouts, a wide figure. */
function reportBlocks(): DocBlock[] {
  return [
    {
      k: 'titlepage',
      eyebrow: HANDOVER_REPORT_NAME,
      title: 'Emergency purchase approval',
      subtitle: 'What the program does, what it touches in SAP and how far it is from clean core.',
      rows: [['Source', 'Z_MM_PO_APPROVAL.abap · 552 lines'], ['Signed run', 'run_8f3c2a91']],
      note: 'This document restates the signed run and is not signed itself.',
    },
    { k: 'stats', items: [{ value: '11 steps', label: 'a process reconstructed from the code' }, { value: '2 blockers', label: 'open questions' }] },
    { k: 'pagebreak' },
    { k: 'toc', items: [{ level: 1, text: '1 · Executive summary' }, { level: 1, text: '4 · Findings — and what replaces them' }] },
    { k: 'pagebreak' },
    { k: 'h', level: 2, text: '1 · Executive summary', id: 'ho-summary' },
    { k: 'p', text: 'Far from clean core: one direct write and a batch input carry most of the distance.' },
    { k: 'callout', label: 'Decision', text: 'Open — keep, rebuild, move to standard or retire.', tone: 'warn' },
    { k: 'pagebreak' },
    { k: 'h', level: 2, text: '4 · Findings — and what replaces them', id: 'ho-findings' },
    { k: 'h', level: 3, text: 'Direct write to SAP standard table EBAN' },
    { k: 'facts', title: 'Critical · line 240', items: [['Step', '5 · Compare the price'], ['Level', 'D · writes · orientation'], ['Successor', 'I_PurchaseRequisitionItemAPI01']] },
    { k: 'callout', label: 'Engine recommends', text: 'Replace with a released SAP API or a RAP action.', tone: 'bad' },
    { k: 'h', level: 4, text: 'All findings by severity' },
    { k: 'table', head: ['Severity', 'Finding', 'Object', 'Lines'], rows: Array.from({ length: 40 }, (_, i) => ['High', `Finding ${i + 1}`, 'EBAN', String(240 + i)]), muted: [3] },
    { k: 'figure', caption: 'Figure 1', parts: [{ caption: 'Figure 1 · the process', svg: WIDE_SVG }] },
    { k: 'h', level: 2, text: 'About this document' },
    { k: 'ul', items: ['Levels A–D are orientation.'] },
  ];
}

const frame = () => handoverDocxFrame(FRAME_INPUT);

test.describe('the Word report (server-free)', () => {
  test('the frame: head with program name, id, "Analysis report" and run id; foot with the restatement and Page n of m', () => {
    const f = frame();
    expect(f.head).toEqual(['Emergency purchase approval', 'Z_MM_PO_APPROVAL', 'Analysis report']);
    expect(f.foot).toBe('Restates signed run run_8f3c2a91 · not signed · created 2026-12-13');
    // No business title: the program id alone, never twice.
    expect(handoverDocxFrame({ ...FRAME_INPUT, title: null }).head).toEqual(['Z_MM_PO_APPROVAL', 'Analysis report']);
    expect(handoverDocxFrame({ ...FRAME_INPUT, title: 'Z_MM_PO_APPROVAL' }).head).toEqual(['Z_MM_PO_APPROVAL', 'Analysis report']);

    const parts = handoverDocxParts(reportBlocks(), [], f);
    const head = parts['word/header1.xml'];
    expect(head).toContain('<w:pStyle w:val="Header"/>');
    expect(head).toContain('Emergency purchase approval');
    expect(head).toContain(' · Z_MM_PO_APPROVAL');
    expect(head).toContain(' · Analysis report');
    expect(head).toContain('run_8f3c2a91');
    expect(head).toContain('<w:ptab w:relativeTo="margin" w:alignment="right"');
    const foot = parts['word/footer1.xml'];
    expect(foot).toContain('Restates signed run run_8f3c2a91 · not signed · created 2026-12-13');
    expect(foot).toContain('>Page </w:t>');
    expect(foot).toContain('<w:instrText xml:space="preserve"> PAGE </w:instrText>');
    expect(foot).toContain('<w:instrText xml:space="preserve"> NUMPAGES </w:instrText>');
    // The cover has its own head: the mark and the run it restates; its foot is empty.
    expect(parts['word/header2.xml']).toContain('<w:pStyle w:val="CoverMark"/>');
    expect(parts['word/header2.xml']).toContain('Clean-Core');
    expect(parts['word/header2.xml']).toContain('Restates signed run run_8f3c2a91');
    expect(parts['word/footer2.xml']).not.toContain('<w:t');
    expect(parts['word/settings.xml']).toContain('<w:updateFields w:val="true"/>');
  });

  test('every section names the running head and foot; only the first (the cover) has a page of its own', () => {
    const xml = handoverDocxParts(reportBlocks(), [], frame())['word/document.xml'];
    const sections = xml.match(/<w:sectPr>.*?<\/w:sectPr>/g) ?? [];
    // Portrait (cover … text), landscape (the wide figure), portrait (the rest).
    expect(sections.length).toBe(3);
    expect(sections[1]).toContain('w:orient="landscape"');
    for (const s of sections) {
      expect(s).toContain('<w:headerReference w:type="default" r:id="rIdHdrDefault"/>');
      expect(s).toContain('<w:footerReference w:type="default" r:id="rIdFtrDefault"/>');
    }
    expect(sections[0]).toContain('<w:titlePg/>');
    expect(sections[0]).toContain('<w:headerReference w:type="first" r:id="rIdHdrFirst"/>');
    expect(sections.slice(1).join('')).not.toContain('titlePg');
  });

  test('contents as a TOC field after the cover, the model\'s entries as its result; the cover in named styles', () => {
    const xml = handoverDocxParts(reportBlocks(), [], frame())['word/document.xml'];
    expect(xml).toContain('<w:docPartGallery w:val="Table of Contents"/>');
    expect(xml).toContain('<w:instrText xml:space="preserve"> TOC \\o "1-1" \\h \\z \\u </w:instrText>');
    expect(xml).toContain('<w:fldChar w:fldCharType="begin" w:dirty="true"/>');
    expect(xml).toContain('<w:pStyle w:val="TOCHeading"/>');
    expect(xml.indexOf('TOC \\o')).toBeGreaterThan(xml.indexOf('<w:pStyle w:val="Title"/>'));
    // After the cover, before the first chapter.
    expect(xml.indexOf('TOC \\o')).toBeLessThan(xml.indexOf('<w:pStyle w:val="Heading1"/>'));
    const fieldEnds = (xml.match(/w:fldCharType="end"/g) ?? []).length;
    const fieldBegins = (xml.match(/w:fldCharType="begin"/g) ?? []).length;
    expect(fieldBegins).toBe(fieldEnds);
    for (const style of ['CoverEyebrow', 'Title', 'Subtitle', 'CoverNote', 'Heading1', 'Heading2', 'Heading3', 'CalloutBad', 'CalloutWarn', 'FactsKey', 'StatValue']) {
      expect(xml, style).toContain(`<w:pStyle w:val="${style}"/>`);
    }
    expect(xml).toContain('<w:rStyle w:val="CalloutLabel"/>');
    expect(xml).toContain('<w:tblStyle w:val="FactsTable"/>');
    expect(xml).toContain('<w:tblStyle w:val="StatsTable"/>');
  });

  test('tables: the header row repeats on every page and takes its look from the table style', () => {
    const xml = handoverDocxParts(reportBlocks(), [], frame())['word/document.xml'];
    const grid = xml.slice(xml.indexOf('<w:tblStyle w:val="Grid"/>'));
    expect(grid).toContain('<w:tblHeader/>');
    expect(grid).toMatch(/<w:tblLook w:val="[0-9A-F]{4}" w:firstRow="1"/);
    expect(grid).toContain('<w:tblGrid>');
    // No direct fill on the framed header row: "Table Grid"'s first row owns it.
    const headRow = grid.slice(0, grid.indexOf('</w:tr>'));
    expect(headRow).not.toContain('w:fill=');
  });

  test('styles: Word\'s own names, so a customer template restyles them', () => {
    const styles = handoverDocxParts(reportBlocks(), [], frame())['word/styles.xml'];
    for (const name of ['Title', 'Subtitle', 'heading 1', 'heading 2', 'heading 3', 'heading 4', 'header', 'footer', 'TOC Heading', 'toc 1', 'toc 2', 'Table Grid', 'Callout', 'Callout Label', 'Facts Table', 'Stats Table', 'Cover Mark']) {
      expect(styles, name).toContain(`<w:name w:val="${name}"/>`);
    }
    expect(styles).toContain('<w:tblStylePr w:type="firstRow">');
    expect(styles).toMatch(/w:styleId="Heading1"><w:name w:val="heading 1"\/>.*?<w:outlineLvl w:val="0"\/>/);
  });

  test('the package: every part well-formed, every relationship the document names exists, every part typed', () => {
    const parts = handoverDocxParts(reportBlocks(), ['Generated with AI assistance (test)'], frame());
    for (const [name, xml] of Object.entries(parts)) {
      if (!name.endsWith('.xml') && !name.endsWith('.rels') && !name.endsWith('.svg')) continue;
      expect(XMLValidator.validate(xml), name).toBe(true);
    }
    const rels = parts['word/_rels/document.xml.rels'];
    const ids = new Set([...rels.matchAll(/Id="([^"]+)"/g)].map((m) => m[1]));
    for (const part of ['word/document.xml', 'word/header1.xml', 'word/footer1.xml']) {
      for (const m of parts[part].matchAll(/r:(?:id|embed)="([^"]+)"/g)) expect(ids, `${part} ${m[1]}`).toContain(m[1]);
    }
    for (const target of ['header1.xml', 'header2.xml', 'footer1.xml', 'footer2.xml', 'settings.xml']) {
      expect(rels).toContain(`Target="${target}"`);
      expect(parts['[Content_Types].xml']).toContain(`PartName="/word/${target}"`);
    }
    expect(parts['docProps/core.xml']).toContain('Generated with AI assistance (test)');
  });

  test('the zipped file carries the same parts (JSZip)', async () => {
    const blob = await handoverDocx(reportBlocks(), [], frame());
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    for (const name of ['word/document.xml', 'word/header1.xml', 'word/footer1.xml', 'word/header2.xml', 'word/footer2.xml', 'word/settings.xml', 'word/styles.xml', 'word/media/figure1-part1.svg']) {
      expect(zip.file(name), name).not.toBeNull();
    }
    expect(await zip.file('word/footer1.xml')!.async('string')).toContain(' NUMPAGES ');
  });

  test('without a frame the document stays as every other caller had it', () => {
    const parts = blocksDocxParts(reportBlocks());
    expect(parts['word/header1.xml']).toBeUndefined();
    expect(parts['word/settings.xml']).toBeUndefined();
    const xml = parts['word/document.xml'];
    expect(xml).not.toContain('headerReference');
    expect(xml).not.toContain('titlePg');
    expect(xml).not.toContain(' TOC ');
    expect(xml).toContain('<w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">Contents</w:t>');
    // The header row keeps its direct fill there.
    expect(xml).toContain('<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>');
    expect(xml).toContain('<w:tblStyle w:val="Grid"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tr>');
    // Its tables carry no tblLook, so Table Grid carries no first-row format a reader could apply to a title page's first row.
    expect(parts['word/styles.xml']).not.toContain('<w:tblStylePr w:type="firstRow">');
    expect(parts['word/styles.xml']).toContain('<w:name w:val="Table Grid"/>');
  });

  test('the new blocks in Markdown and HTML: callout, facts, stats, the eyebrow — escaped', () => {
    const blocks: DocBlock[] = [
      { k: 'titlepage', eyebrow: 'Analysis report', title: 'T', subtitle: 'S', rows: [], note: 'N' },
      { k: 'callout', label: 'Engine recommends', text: 'Use <I_Supplier>', tone: 'good' },
      { k: 'facts', title: 'Card', items: [['Step', '5 · <b>']] },
      { k: 'stats', items: [{ value: '11 steps', label: 'reconstructed' }] },
    ];
    const md = blocksMarkdown(blocks);
    expect(md).toContain('ANALYSIS REPORT');
    expect(md).toContain('> **Engine recommends** — Use <I_Supplier>');
    expect(md).toContain('- Step: 5 · <b>');
    expect(md).toContain('**11 steps** reconstructed');
    const html = blocksHtml(blocks);
    expect(html).toContain('Use &lt;I_Supplier&gt;');
    expect(html).toContain('5 · &lt;b&gt;');
    expect(html).toContain('class="callout"');
    expect(html).toContain('border-left:3px solid #15803D');
    expect(html).not.toContain('<I_Supplier>');
  });
});

/* ------------------------------------------------------------ the workbook */

function findingsTable(): HandoverTable {
  return {
    name: 'Findings',
    slug: 'findings',
    head: ['Severity', 'Finding', 'Object', 'Lines', 'Places', 'Recommendation'],
    rows: [
      ['Critical', 'Direct write to SAP standard table', 'EBAN', '240', '1', 'Replace with a released SAP API or a RAP action; no direct writes to SAP tables. '.repeat(2).trim()],
      ['High', '=HYPERLINK("http://x")', 'ME21N', '515, 516', '12', 'Replace the batch input with a released API.'],
    ],
  };
}

async function loaded(tables: HandoverTable[]) {
  const buffer = await handoverWorkbook(ExcelJS as unknown as HandoverExcel, tables);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as ArrayBuffer);
  return wb;
}

test.describe('the workbook (server-free)', () => {
  test('column shape: widths from the content, capped; long text wraps; whole-number columns are counts', () => {
    const shape = workbookColumns(findingsTable());
    expect(shape[0].width).toBe(10);
    expect(shape[1].width).toBe('Direct write to SAP standard table'.length + 2);
    expect(shape[5].width).toBe(WORKBOOK_MAX_WIDTH);
    expect(shape[5].wrap).toBe(true);
    expect(shape[1].wrap).toBe(false);
    expect(shape[4].numeric).toBe(true);
    expect(shape[3].numeric).toBe(false);
    expect(columnLetters(1)).toBe('A');
    expect(columnLetters(26)).toBe('Z');
    expect(columnLetters(28)).toBe('AB');
  });

  test('a styled header row, frozen, with an auto filter; one sheet per table; formula-safe; the recommendation column kept', async () => {
    const rules: HandoverTable = { name: 'Business rules', slug: 'business-rules', head: ['Rule', 'What the code decides'], rows: [['BR-001', 'Approve above 5000']] };
    const wb = await loaded([findingsTable(), rules]);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Findings', 'Business rules']);
    const ws = wb.getWorksheet('Findings')!;
    expect(ws.getRow(1).getCell(6).value).toBe('Recommendation');
    expect(String(ws.getRow(2).getCell(6).value)).toContain('released SAP API');

    const view = ws.views[0] as { state?: string; ySplit?: number };
    expect(view.state).toBe('frozen');
    expect(view.ySplit).toBe(1);
    expect(JSON.stringify(ws.autoFilter)).toContain('A1:F3');

    const head = ws.getRow(1).getCell(1);
    expect(head.font?.bold).toBe(true);
    expect((head.fill as { fgColor?: { argb?: string } }).fgColor?.argb).toBe('FF0F172A');

    expect(ws.getColumn(6).width).toBe(WORKBOOK_MAX_WIDTH);
    expect(ws.getRow(2).getCell(6).alignment?.wrapText).toBe(true);
    // Places is a count: a number, formatted as one; Lines with a list stays text.
    expect(ws.getRow(3).getCell(5).value).toBe(12);
    expect(ws.getRow(3).getCell(5).numFmt).toBe('0');
    expect(ws.getRow(3).getCell(4).value).toBe('515, 516');
    // A cell a spreadsheet would run as a formula is written as text.
    expect(String(ws.getRow(3).getCell(2).value).startsWith("'=")).toBe(true);

    const second = wb.getWorksheet('Business rules')!;
    expect((second.views[0] as { state?: string }).state).toBe('frozen');
    expect(JSON.stringify(second.autoFilter)).toContain('A1:B2');
  });

  test('a digit string with a leading zero stays text, and so does its column — the literal 0005 keeps its zeros', async () => {
    const values: HandoverTable = { name: 'Business rules', slug: 'business-rules', head: ['Rule', 'Value', 'Places'], rows: [['BR-001', '0005', '3'], ['BR-002', '10', '0']] };
    const shape = workbookColumns(values);
    expect(shape[1].numeric).toBe(false);
    expect(shape[2].numeric).toBe(true);
    const ws = (await loaded([values])).getWorksheet('Business rules')!;
    expect(ws.getRow(2).getCell(2).value).toBe('0005');
    expect(ws.getRow(3).getCell(2).value).toBe('10');
    expect(ws.getRow(2).getCell(3).value).toBe(3);
    expect(ws.getRow(3).getCell(3).value).toBe(0);
  });

  test('the level column says it is orientation, and its header is set apart', async () => {
    const objects: HandoverTable = { name: 'SAP objects', slug: 'sap-objects', head: ['SAP object', 'Level A–D (orientation, not signed)'], rows: [['EBAN', 'D']] };
    const ws = (await loaded([objects])).getWorksheet('SAP objects')!;
    expect(ws.getRow(1).getCell(2).value).toBe('Level A–D (orientation, not signed)');
    expect((ws.getRow(1).getCell(2).fill as { fgColor?: { argb?: string } }).fgColor?.argb).toBe('FF475569');
  });
});
