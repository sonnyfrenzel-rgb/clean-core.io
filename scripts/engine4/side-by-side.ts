/**
 * Today's product map and engine 4's, side by side, as pictures for a person to look at (`docs/design/engine4-go-live.md`,
 * "Contracts to decide for 3.6.0"). For each shipped starter example named: the business-level BPMN of the Business
 * view (`buildBpmnExport`, plain names, `READING_WRAP`) drawn by
 *
 *   - `today`         engine 3.5.1 (today's skeleton builder),
 *   - `e4-adapter`    engine 3.6.0 with no contract (`Engine4Contracts` all off: planes, today's labels only),
 *   - `e4-contracts`  engine 3.6.0 with the contract set `ENGINE4_CONTRACTS`,
 *
 * rendered with bpmn-js in a headless Chromium (no server: `page.setContent`), top level only, at 100 %. Writes
 * `<program>__<variant>.png`, the `.bpmn` beside it, and `counts.json` (elements per variant, top level and all levels).
 *
 *   npx tsx scripts/engine4/side-by-side.ts <out-dir> [PROGRAM …]
 *
 * Reads only `public/starter-examples/`. Inert: nothing here is wired into the product.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { chromium } from '@playwright/test';
import { buildProcessSkeleton } from '../../lib/abap/process-skeleton';
import type { Engine4Contracts } from '../../lib/abap/engine4-process';
import { buildBpmnExport, businessLevelOf, READING_WRAP } from '../../lib/bpmn/export';
import { buildExportModel } from '../../lib/bpmn/model';

const ROOT = join(__dirname, '..', '..');
const STARTERS = join(ROOT, 'public', 'starter-examples');
const NONE: Engine4Contracts = { entries: false, technicalFold: false, catchOnStep: false, checkFlow: false, lanes: false, readable: false, flagDecisions: false };

const VARIANTS: Array<{ name: string; engine: string; contracts?: Partial<Engine4Contracts> }> = [
  { name: 'today', engine: '3.5.1' },
  { name: 'e4-adapter', engine: '3.6.0', contracts: NONE },
  { name: 'e4-contracts', engine: '3.6.0' },
];

const ACTIVITY = /^(task|serviceTask|userTask|sendTask|receiveTask|scriptTask|manualTask|businessRuleTask|subProcess|callActivity)$/;

export interface MapCounts { activities: number; gateways: number; ends: number; boundaries: number; starts: number; levels: number }

function counts(nodes: Array<{ tag: string }>, levels: number): MapCounts {
  return {
    activities: nodes.filter((n) => ACTIVITY.test(n.tag)).length,
    gateways: nodes.filter((n) => /Gateway$/.test(n.tag)).length,
    ends: nodes.filter((n) => n.tag === 'endEvent').length,
    boundaries: nodes.filter((n) => n.tag === 'boundaryEvent').length,
    starts: nodes.filter((n) => n.tag === 'startEvent').length,
    levels,
  };
}

async function main(): Promise<void> {
  const out = process.argv[2];
  if (!out) throw new Error('usage: side-by-side.ts <out-dir> [PROGRAM …]');
  const wanted = process.argv.slice(3);
  mkdirSync(out, { recursive: true });
  const files = readdirSync(STARTERS).filter((f) => /\.(abap|txt)$/.test(f) && (!wanted.length || wanted.includes(f.replace(/\.(abap|txt)$/, ''))));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const viewer = readFileSync(join(ROOT, 'node_modules', 'bpmn-js', 'dist', 'bpmn-viewer.production.min.js'), 'utf8');
  const css = ['diagram-js.css', 'bpmn-js.css'].map((f) => readFileSync(join(ROOT, 'node_modules', 'bpmn-js', 'dist', 'assets', f), 'utf8')).join('\n');
  const all: Record<string, Record<string, { top: MapCounts; all: MapCounts }>> = {};
  for (const file of files) {
    const program = file.replace(/\.(abap|txt)$/, '');
    const source = readFileSync(join(STARTERS, file), 'utf8').replace(/\r\n/g, '\n');
    all[program] = {};
    for (const v of VARIANTS) {
      const skeleton = buildProcessSkeleton(source, { engineVersion: v.engine, ...(v.contracts ? { engine4Contracts: v.contracts } : {}) });
      const options = { processName: program, sourceFileName: file, source, names: 'plain' as const, wrap: READING_WRAP, exporterVersion: v.engine };
      const xml = buildBpmnExport(skeleton, options).xml;
      const model = buildExportModel(skeleton, businessLevelOf(skeleton, source, v.engine));
      all[program][v.name] = {
        top: counts(model.root.nodes, 1),
        all: counts(model.containers.flatMap((c) => c.nodes), model.containers.length),
      };
      writeFileSync(join(out, `${program}__${v.name}.bpmn`), xml);
      await page.setContent(`<!doctype html><html><head><style>${css}
        html,body{margin:0;background:#fff;font-family:Arial,sans-serif} #c{width:100%;height:100%;position:absolute;inset:0}
        .djs-palette,.bjs-breadcrumbs,.bjs-powered-by{display:none!important}</style></head><body><div id="c"></div></body></html>`);
      await page.addScriptTag({ content: viewer });
      const box = await page.evaluate(async (x: string) => {
        const w = window as unknown as { BpmnJS: new (o: { container: string }) => { importXML(x: string): Promise<unknown>; get(n: string): { viewbox(): { inner: { x: number; y: number; width: number; height: number } }; zoom(z: number, at?: unknown): void; viewbox(b: object): void } }; __viewer: unknown };
        const v = new w.BpmnJS({ container: '#c' });
        await v.importXML(x);
        w.__viewer = v;
        const inner = v.get('canvas').viewbox().inner;
        return { x: inner.x, y: inner.y, width: inner.width, height: inner.height };
      }, xml);
      const margin = 30;
      const width = Math.min(Math.ceil(box.width + 2 * margin), 9000);
      const height = Math.min(Math.ceil(box.height + 2 * margin), 9000);
      await page.setViewportSize({ width, height });
      await page.evaluate((b: { x: number; y: number; w: number; h: number }) => {
        const v = (window as unknown as { __viewer: { get(n: string): { viewbox(b: object): void } } }).__viewer;
        v.get('canvas').viewbox({ x: b.x, y: b.y, width: b.w, height: b.h });
      }, { x: box.x - margin, y: box.y - margin, w: width, h: height });
      await page.screenshot({ path: join(out, `${program}__${v.name}.png`), fullPage: false });
      // Every level below the top one (a routine's or a loop's plane), each at 100 %, gathered on one sheet.
      const planes: Array<{ name: string; png: string }> = [];
      const roots = await page.evaluate(() => {
        const v = (window as unknown as { __viewer: { get(n: string): { getRootElements(): Array<{ id: string; businessObject?: { name?: string; $type?: string } }> } } }).__viewer;
        return v.get('canvas').getRootElements().map((r) => ({ id: r.id, name: r.businessObject?.name ?? r.id, type: r.businessObject?.$type ?? '' }));
      });
      for (const r of roots.filter((x) => x.type === 'bpmn:SubProcess')) {
        await page.setViewportSize({ width: 1600, height: 1000 });
        const b = await page.evaluate((id: string) => {
          const v = (window as unknown as { __viewer: { get(n: string): { setRootElement(r: unknown): void; findRoot(id: string): unknown; viewbox(): { inner: { x: number; y: number; width: number; height: number } }; viewbox(b: object): void } } }).__viewer;
          const canvas = v.get('canvas');
          canvas.setRootElement(canvas.findRoot(id));
          (canvas as unknown as { zoom(z: string): void }).zoom('fit-viewport');
          const i = canvas.viewbox().inner;
          return { x: i.x, y: i.y, width: i.width, height: i.height };
        }, r.id);
        const w = Math.min(Math.ceil(b.width + 2 * margin), 4000);
        const h = Math.min(Math.ceil(b.height + 2 * margin), 4000);
        await page.setViewportSize({ width: w, height: h });
        await page.evaluate((x: { id: string; x: number; y: number; w: number; h: number }) => {
          const v = (window as unknown as { __viewer: { get(n: string): { viewbox(b: object): void } } }).__viewer;
          v.get('canvas').viewbox({ x: x.x, y: x.y, width: x.w, height: x.h });
        }, { id: r.id, x: b.x - margin, y: b.y - margin, w, h });
        planes.push({ name: r.name, png: (await page.screenshot()).toString('base64') });
      }
      if (planes.length) {
        const sheet = await browser.newPage({ viewport: { width: 3300, height: 1000 } });
        await sheet.setContent(`<!doctype html><html><body style="margin:0;padding:16px;background:#fff;font-family:Arial,sans-serif;display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;width:3260px">${planes.map((p) => `<figure style="margin:0;border:1px solid #ccc;padding:8px"><figcaption style="font-size:20px;font-weight:bold;margin-bottom:6px">${p.name.replace(/[<&]/g, ' ')}</figcaption><img src="data:image/png;base64,${p.png}" style="max-width:1600px"></figure>`).join('')}</body></html>`);
        await sheet.screenshot({ path: join(out, `${program}__${v.name}__levels.png`), fullPage: true });
        await sheet.close();
      }
      console.log(program, v.name, JSON.stringify(all[program][v.name]), `${width}x${height}`, `${planes.length} levels`);
    }
  }
  writeFileSync(join(out, 'counts.json'), JSON.stringify(all, null, 1));
  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
