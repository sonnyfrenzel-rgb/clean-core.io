/**
 * Analyze opens complete (owner, 14.12.2026): after the replay the opening stays until the Business view behind it
 * has its map, its business names and its plain wording, and says which piece of work is still running instead of
 * standing still. Server-free: the pure part in `lib/analyze-opening.ts` and the wiring in the source.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PAGE_STEADY_MS,
  PAGE_WAIT_MS,
  pageComplete,
  pageWaitAnnouncement,
  pageWorkItems,
  type PageReadiness,
} from '@/lib/analyze-opening';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

const START: PageReadiness = { narrative: 'working', sign: 'working', map: 'working', names: null, wording: null };

test.describe('the work the opening waits for', () => {
  test('lists each piece in the order it happens, leaving out what does not apply', () => {
    expect(pageWorkItems(START).map((w) => w.key)).toEqual(['narrative', 'sign', 'map']);
    const all: PageReadiness = { narrative: 'done', sign: 'done', map: 'done', names: 'working', wording: 'working' };
    expect(pageWorkItems(all).map((w) => w.key)).toEqual(['narrative', 'sign', 'map', 'names', 'wording']);
    expect(pageWorkItems(null)).toEqual([]);
  });

  test('model work carries the AI mark, the engine work does not', () => {
    const items = pageWorkItems({ narrative: 'done', sign: 'done', map: 'done', names: 'done', wording: 'done' });
    expect(Object.fromEntries(items.map((w) => [w.key, w.ai]))).toEqual({ narrative: true, sign: false, map: false, names: true, wording: true });
  });

  test('complete only when nothing is working; no report is complete', () => {
    expect(pageComplete(START)).toBe(false);
    expect(pageComplete({ narrative: 'done', sign: 'done', map: 'done', names: 'working', wording: null })).toBe(false);
    expect(pageComplete({ narrative: null, sign: null, map: 'done', names: null, wording: 'done' })).toBe(true);
    expect(pageComplete(null)).toBe(true);
  });

  test('the live line names the work running now, with why', () => {
    const items = pageWorkItems({ narrative: 'done', sign: 'done', map: 'done', names: 'working', wording: 'working' });
    expect(pageWaitAnnouncement(items)).toBe('Naming the steps in business words — so the map reads without ABAP.');
    expect(pageWaitAnnouncement([])).toBe('Opening the analysis.');
  });

  test('the bound covers the narrative and the names ceilings', () => {
    expect(PAGE_WAIT_MS).toBeGreaterThanOrEqual(90_000 + 45_000);
    expect(PAGE_STEADY_MS).toBeGreaterThan(0);
  });
});

test.describe('the wiring', () => {
  test('the opening waits for the page and shows why, instead of a timed hand-over', () => {
    const s = read('components/analyze/AnalyzeOpening.tsx');
    expect(s).not.toContain('SIGN_WAIT_MS');
    expect(s).toContain('PAGE_WAIT_MS');
    expect(s).toContain('data-analyze-opening-preparing');
    expect(s).toMatch(/if \(steadyRef\.current\) finish\('auto'\)/);
    // QA fc981a5a6303: no promise the bound can break — past PAGE_WAIT_MS it opens as it stands.
    expect(s).toContain("'Opens by itself.'");
    expect(s).not.toContain('once the page is ready');
    // QA 558246760786: one bound from the moment the opening appears, not from when its facts are read.
    expect(s).toMatch(/const timer = window\.setTimeout\(\(\) => finish\('auto'\), PAGE_WAIT_MS\);\s*return \(\) => window\.clearTimeout\(timer\);\s*\}, \[\]\);/);
    // QA e82b8ef8239a: the panel promises no completeness the bound can break.
    expect(s).not.toContain('nothing loads after you arrive');
    // Owner, 24.12.2026 (ADR-149): no time is promised on the screen — the bound stays in the code only.
    // QA 6aaf3c6138c4: no duration at all in a string the screen shows — seconds included (comments are not shown).
    const shown = s.replace(/\/\*[^]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    expect(shown).not.toMatch(/\bin \d+ ?s\b|\d+ ?(?:s|sec|seconds?|min|minutes?)\b(?!-)|at most \d|minutes from now/i);
    expect(s).toContain('data-analyze-opening-work-count');
  });

  test('the Business view reports the map, the names and the wording up to the page', () => {
    expect(read('components/workspace/WorkspaceProcess.tsx')).toContain('onMapReadiness');
    const biz = read('components/analyze/AnalyzeBusiness.tsx');
    expect(biz).toContain('onMapReadiness={setMapReadiness}');
    expect(biz).toContain('wording: signed ? around.wording : null');
    const page = read('app/(app)/project/[projectId]/analyze/page.tsx');
    expect(page).toContain('onReadiness={setPageReadiness}');
    expect(page).toContain('readiness={readiness}');
    expect(read('hooks/useAroundTheMap.ts')).toMatch(/wording:\s*\n/);
  });
});
