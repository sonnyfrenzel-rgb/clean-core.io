/**
 * The pages of the analysis report (mockup v2, owner 13.12.2026): the document cut into A4 sheets for the live preview
 * and the PDF, with page numbers, contents and cross-references computed for the chosen edition.
 *
 * The cover is one page; every chapter starts on a new page and flows over as many as it needs. A block that does not
 * fit on what is left of a page moves to the next; a table, the step table, the to-do rows and the finding cards are
 * split between rows — a table's head repeats on the next page — and a heading never ends a page alone.
 *
 * Heights come from the caller: the page measures every block rendered at A4 width and hands the heights in; without
 * a measurement {@link estimateHeight} estimates from the text, so the module is pure and testable without a browser.
 * Word lays out its own pages from the same blocks: its cross-references read "chapter 5", the preview's "page 6".
 */
import type { HandoverDocument, ReportBlock } from '@/lib/analysis-handover';
import { reportBlocks } from '@/lib/analysis-handover';

/** A4 at 96 dpi, and the sheet's margins — the preview, the print and the estimate share them. */
export const A4 = Object.freeze({ width: 794, height: 1123, padX: 64, padTop: 40, padBottom: 32, head: 46, foot: 44 });
/** The height a page's content may take. */
export const PAGE_CONTENT_HEIGHT = A4.height - A4.padTop - A4.padBottom - A4.head - A4.foot;
/** The width of a page's content. */
export const PAGE_CONTENT_WIDTH = A4.width - 2 * A4.padX;
/** The gap the page puts between two blocks. */
export const BLOCK_GAP = 10;
/** The gap between the two columns of a pair (see {@link pairAt}). */
export const PAIR_GAP = 24;
/** The width of one column of a pair — the galley measures a paired block at this width. */
export const PAIR_COLUMN_WIDTH = (PAGE_CONTENT_WIDTH - PAIR_GAP) / 2;

/**
 * Two short sections that stand side by side, as in the mockup's executive summary: "Where the SAP objects stand"
 * (a sub-heading and the levels) beside "The route the rules propose" (a sub-heading and the route). True when the
 * four blocks from `i` are that pair; the page draws them in two columns and the paginator keeps them together.
 */
export function pairAt(blocks: readonly ReportBlock[], i: number): boolean {
  return blocks[i]?.k === 'sub' && blocks[i + 1]?.k === 'levels' && blocks[i + 2]?.k === 'sub' && blocks[i + 3]?.k === 'route';
}

/** True when block `i` is drawn in a column of a pair, so it is measured at the column's width. */
export const inPair = (blocks: readonly ReportBlock[], i: number): boolean => [0, 1, 2, 3].some((d) => i - d >= 0 && pairAt(blocks, i - d));

/** A block's height: one number, or for a block split between rows its head and each row. */
export type BlockHeight = number | { head: number; rows: number[] };

export interface ReportPage {
  /** `cover`, or the chapter's key. */
  chapter: string;
  /** The chapter's first page. */
  first: boolean;
  /** The page's title for the thumbnails and the page list. */
  title: string;
  blocks: ReportBlock[];
}

/** The blocks that can be split between their rows, and what their rows are. */
export function rowsOf(b: ReportBlock): readonly unknown[] | null {
  switch (b.k) {
    case 'table':
      return b.rows;
    case 'steps':
      return b.rows;
    case 'todo':
      return b.rows;
    case 'cards':
      // Two cards side by side: a row is a pair.
      return Array.from({ length: Math.ceil(b.items.length / 2) }, (_, i) => b.items.slice(i * 2, i * 2 + 2));
    default:
      return null;
  }
}

/** The block with only rows `from` to `to` (exclusive). */
export function sliceRows(b: ReportBlock, from: number, to: number): ReportBlock {
  switch (b.k) {
    case 'table':
      return { ...b, rows: b.rows.slice(from, to) };
    case 'steps':
      // The note under the table goes with its last rows.
      return { ...b, rows: b.rows.slice(from, to), note: to >= b.rows.length ? b.note : '' };
    case 'todo':
      return { ...b, rows: b.rows.slice(from, to) };
    case 'cards':
      return { ...b, items: b.items.slice(from * 2, to * 2) };
    default:
      return b;
  }
}

const isHeading = (b: ReportBlock) => (b.k === 'h' && b.level >= 3) || b.k === 'sub';

/* ------------------------------------------------------------------ the estimate */

const CHARS_PER_LINE = 92;
const LINE = 19;

const textLines = (text: string, chars = CHARS_PER_LINE) => Math.max(1, Math.ceil(String(text).length / chars));

/** A table row's height from its longest cell over its share of the width. */
function rowEstimate(cells: readonly string[], cols: number): number {
  const chars = Math.max(10, Math.floor((CHARS_PER_LINE * 1.05) / Math.max(1, cols)));
  return Math.max(...cells.map((c) => textLines(c, chars))) * 17 + 12;
}

/** A height estimated from the text, for a block not measured (yet). */
export function estimateHeight(b: ReportBlock): BlockHeight {
  switch (b.k) {
    case 'h':
      return b.level <= 2 ? 50 : 34;
    case 'sub':
      // One line of 13 px with its chip, and the 8 px above it.
      return 30;
    case 'mark':
    case 'pagebreak':
      return 0;
    case 'lead':
      return textLines(b.text, 74) * 23 + 8;
    case 'p':
      return b.strong ? textLines(b.text, 70) * 23 + 6 : textLines(b.text) * LINE + 6;
    case 'note':
      return textLines(b.text, 86) * 18 + 22;
    case 'rich':
      return textLines(b.text) * LINE + 6;
    case 'table':
      return { head: b.head.some((h) => h.trim()) ? 32 : 2, rows: b.rows.map((r) => rowEstimate(r, b.head.length)) };
    case 'kv':
      return b.items.length * 22;
    case 'ul':
    case 'ol':
      return b.items.reduce((n, t) => n + textLines(t, 86) * LINE + 4, 0);
    case 'code':
      return b.items.reduce((n, i) => n + (String(i.quote).split('\n').length + 1) * 15 + 12, 0);
    case 'toc':
      return b.items.length * 26 + 30;
    case 'titlepage':
      return 600;
    case 'figure':
      return b.parts.length * 330 + 30;
    case 'links':
      return b.items.length * 22;
    case 'figures':
      return 110;
    case 'waterfall':
      // A row is a label and its place over two short lines; the note is set small across the page.
      return (b.rows.length + 2) * 28 + textLines(b.note, 110) * 15 + 6;
    case 'levels':
      // Drawn in a column of a pair: the bar, the legend over two lines, the sentence.
      return 64 + textLines(b.sentence, 52) * 17;
    case 'route':
      return 46 + textLines(b.sentence, 52) * 17;
    case 'decision': {
      // Two columns in a box: the question and its blockers beside the next step; the taller one sets the height.
      const left = 28 + textLines(b.question, 48) * 20 + b.blockers.reduce((n, x) => n + textLines(`${x.text} ${x.owner}`, 58) * 17 + 4, 0) + (b.more ? 21 : 0);
      const right = 20 + textLines(b.next, 30) * 17 + (b.nextDetail ? 4 + textLines(b.nextDetail, 36) * 14 : 0);
      return Math.max(left, right) + 26;
    }
    case 'steps':
      return { head: 34, rows: b.rows.map((r) => Math.max(textLines(r.name, 24), textLines(r.words, 34), Math.ceil(r.rules.length / 2)) * 19 + 16) };
    case 'cards':
      return { head: 0, rows: (rowsOf(b) ?? []).map(() => 300) };
    case 'status':
      return 120;
    case 'todo':
      return { head: 0, rows: b.rows.map((r) => textLines(r.text, 72) * 19 + 18) };
    case 'nextbox':
      return 60 + textLines(b.text, 80) * 19;
    case 'legend':
      return b.items.length * 30 + 8;
    case 'marks':
      return b.items.length * 34 + 8;
    default:
      return 40;
  }
}

/* ------------------------------------------------------------------ the pages */

export interface PaginateOptions {
  /** A block's height; the estimate where the caller has none. */
  heightOf?: (b: ReportBlock) => BlockHeight | undefined;
  budget?: number;
}

const sum = (h: BlockHeight) => (typeof h === 'number' ? h : h.head + h.rows.reduce((n, r) => n + r, 0));

/**
 * The document's pages: the cover first, then every chapter from a new page. Pure; the same input gives the same
 * pages.
 */
export function paginateReport(doc: HandoverDocument, opts: PaginateOptions = {}): ReportPage[] {
  const budget = opts.budget ?? PAGE_CONTENT_HEIGHT;
  const height = (b: ReportBlock): BlockHeight => opts.heightOf?.(b) ?? estimateHeight(b);
  const pages: ReportPage[] = [{ chapter: 'cover', first: true, title: 'Cover', blocks: [] }];
  for (const c of doc.chapters) {
    // The page number stands beside the title in the thumbnails; a sheet the chapter runs over to says so.
    const title = c.title;
    const blocks = reportBlocks(c);
    let page: ReportPage = { chapter: c.key, first: true, title, blocks: [] };
    let used = 0;
    // Whether the page holds a block that takes room: a block drawn as nothing (a provenance mark, a page break)
    // stands in no gap on the sheet, so it is given none here either.
    let drawn = false;
    const newPage = () => {
      pages.push(page);
      page = { chapter: c.key, first: false, title: `${title} (cont.)`, blocks: [] };
      used = 0;
      drawn = false;
    };
    const gapFor = (h: BlockHeight) => (drawn && sum(h) > 0 ? BLOCK_GAP : 0);
    for (let i = 0; i < blocks.length; i += 1) {
      const b = blocks[i];
      if (pairAt(blocks, i)) {
        // The pair is one unit: the taller of its two columns, never split.
        const column = (a: ReportBlock, z: ReportBlock) => sum(height(a)) + BLOCK_GAP + sum(height(z));
        const ph = Math.max(column(blocks[i], blocks[i + 1]), column(blocks[i + 2], blocks[i + 3]));
        if (used + gapFor(ph) + ph > budget && page.blocks.length) newPage();
        used += gapFor(ph) + ph;
        drawn = true;
        page.blocks.push(blocks[i], blocks[i + 1], blocks[i + 2], blocks[i + 3]);
        i += 3;
        continue;
      }
      const h = height(b);
      const total = sum(h) + gapFor(h);
      // A heading keeps with the first part of what follows it.
      if (isHeading(b) && page.blocks.length) {
        const next = blocks[i + 1];
        const nh = next ? height(next) : 0;
        const firstPart = typeof nh === 'number' ? Math.min(nh, budget / 3) : nh.head + (nh.rows[0] ?? 0);
        if (used + total + BLOCK_GAP + firstPart > budget) newPage();
      }
      if (used + total <= budget || (!page.blocks.length && typeof h === 'number')) {
        page.blocks.push(b);
        used += total;
        drawn = drawn || sum(h) > 0;
        continue;
      }
      if (typeof h === 'number') {
        // Does not fit and cannot be split: the next page.
        newPage();
        page.blocks.push(b);
        used = h;
        drawn = h > 0;
        continue;
      }
      // Split between rows; the head repeats on every page the block runs over.
      const rows = rowsOf(b) ?? [];
      let from = 0;
      while (from < rows.length) {
        const room = budget - used - (drawn ? BLOCK_GAP : 0) - h.head;
        let to = from;
        let taken = 0;
        while (to < rows.length && taken + h.rows[to] <= room) {
          taken += h.rows[to];
          to += 1;
        }
        if (to === from) {
          if (page.blocks.length) {
            newPage();
            continue;
          }
          // One row taller than a page: it takes the page alone.
          to = from + 1;
          taken = h.rows[from];
        }
        used += h.head + taken + (drawn ? BLOCK_GAP : 0);
        drawn = true;
        page.blocks.push(sliceRows(b, from, to));
        from = to;
        if (from < rows.length) newPage();
      }
    }
    pages.push(page);
  }
  return pages;
}

/** The page each chapter starts on: `cover` is 1. */
export function pageNumbers(pages: readonly ReportPage[]): Record<string, number> {
  const out: Record<string, number> = {};
  pages.forEach((p, i) => {
    if (p.first && out[p.chapter] === undefined) out[p.chapter] = i + 1;
  });
  return out;
}

export const samePageNumbers = (a: Readonly<Record<string, number>> | null, b: Readonly<Record<string, number>> | null): boolean => {
  if (!a || !b) return a === b;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

/**
 * Column widths of a report table, in per cent — fixed from the head, so a table split over two pages keeps its
 * columns and a measured row keeps its height. Narrow for numbers, marks and lines; the rest share what is left.
 */
export function columnWidths(head: readonly string[]): number[] {
  const narrow = /^(#|lines?|from line|count|step|steps|points|ways|severity|state|level a–d|level|blocks a re-design|blocks the decision|who answers|who|use|value in code|rule|decision point|mark|named by)$/i;
  const tiny = /^(#|count|ways|points)$/i;
  if (head.every((h) => !h.trim())) return head.length === 2 ? [28, 72] : head.map(() => 100 / head.length);
  const base: number[] = head.map((h) => (tiny.test(h.trim()) ? 7 : narrow.test(h.trim()) ? 13 : 0));
  const fixed = base.reduce((n, w) => n + w, 0);
  const wide = base.filter((w) => w === 0).length;
  const share = wide ? Math.max(14, (100 - fixed) / wide) : 0;
  const widths = base.map((w) => (w === 0 ? share : w));
  const total = widths.reduce((n, w) => n + w, 0);
  return widths.map((w) => (w * 100) / total);
}
