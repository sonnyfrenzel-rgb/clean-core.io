import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { PRODUCT_GEMINI_MODEL, NAMING_GEMINI_MODEL } from '../lib/constants';
import { modelServable, resolveRequestedModel } from '../lib/gemini-model-choice';
import { ALLOWED_MODELS, EVALUATION_ONLY_MODELS } from '../lib/gemini-register';

/**
 * One place decides which model the product calls.
 *
 * It did not, until 23.09.2026: `'gemini-3-flash-preview'` was written out at
 * twelve call sites across `app/`, `components/`, `hooks/` and `lib/`, so the
 * default parameter in `lib/gemini.ts` was the default of nothing — every caller
 * passed the string. A model change meant editing twelve files and hoping none
 * was missed, which is how a product ends up half on one model and half on
 * another without anyone deciding it.
 *
 * That it was a *preview* model made it worse than untidy. `app/api/gemini/route.ts`
 * said so itself ("PREVIEW = opt-in canary (may change or retire)"), the 3-flash
 * line never reached GA, and Google shipped 3.5, 3.6, 3.7 and 3.8 flash as GA
 * while it stayed a canary. Sonny, 23.09.2026: `gemini-3.8-flash`.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p), 'utf8');

/** Every reviewable source file, excluding the two places a model name belongs. */
function sourceFiles(): string[] {
  const out: string[] = [];
  const skip = new Set(['node_modules', '.next', '.git', 'docs', 'scratch', 'tmp', 'dist', 'tests']);
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.resolve(ROOT, dir), { withFileTypes: true })) {
      if (entry.name.startsWith('.') || skip.has(entry.name)) continue;
      const rel = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
    }
  };
  for (const top of ['app', 'components', 'hooks', 'lib']) walk(top);
  return out;
}

/**
 * "Not preview" is not "GA": an `-exp-` or `-latest` id passes the first and is
 * not the second. The register labels every entry `// GA —` or `// PREVIEW —`,
 * so a model counts as GA when its register line says so and its id carries no
 * pre-release marker (QA slice review of 953575fcc9bf, 3b4139bffe8b /
 * 78cf32f47a20).
 */
const isRegisteredGa = (model: string): boolean => {
  const route = read('lib/gemini-register.ts');
  const escaped = model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`'${escaped}',\\s*// GA\\b`).test(route) && !/preview|exp|latest/i.test(model);
};

test('the model the product calls is named in exactly one place', () => {
  // `lib/constants.ts` holds the choice; `app/api/gemini/route.ts` holds the
  // register of what may be called at all. Everywhere else reads the constant.
  const allowed = new Set(['lib/constants.ts', 'lib/gemini-register.ts', 'app/api/gemini/route.ts']);
  const offenders = sourceFiles().filter((file) => !allowed.has(file) && /['"`]gemini-[0-9]/.test(read(file)));
  expect(offenders, `these files name a Gemini model instead of importing PRODUCT_GEMINI_MODEL:\n${offenders.join('\n')}`).toEqual([]);

  // The fixture is not vacuous: there really are call sites, and they really
  // reach the constant.
  const callers = sourceFiles().filter((f) => /PRODUCT_GEMINI_MODEL/.test(read(f)));
  expect(callers.length, 'nothing imports the constant — the sweep above would pass on an empty repository').toBeGreaterThan(5);
});

test('the product model is a GA model, and the register agrees with it', () => {
  // The whole point of the move: not a newer model, a model that cannot be
  // withdrawn under the product.
  expect(PRODUCT_GEMINI_MODEL, 'the product default is a preview model again').not.toMatch(/preview/i);
  expect(isRegisteredGa(PRODUCT_GEMINI_MODEL), 'the product default is not a model the register marks GA').toBe(true);
  // The check is not vacuous: the register's preview entry and an unlisted id fail it.
  expect(isRegisteredGa('gemini-3-flash-preview')).toBe(false);
  expect(isRegisteredGa('gemini-exp-1206')).toBe(false);

  const route = read('lib/gemini-register.ts');
  const register = route.slice(route.indexOf('const ALLOWED_MODELS'), route.indexOf('])', route.indexOf('const ALLOWED_MODELS')));
  expect(register, 'the product default is not in the server-side register, so every call would be refused').toContain(PRODUCT_GEMINI_MODEL);
});

test('the naming stage has its own model, a GA one, in the register, and only it uses it (17.3)', () => {
  expect(NAMING_GEMINI_MODEL, 'the naming model is a preview model').not.toMatch(/preview/i);
  expect(isRegisteredGa(NAMING_GEMINI_MODEL), 'the naming model is not a model the register marks GA').toBe(true);
  const route = read('lib/gemini-register.ts');
  const register = route.slice(route.indexOf('const ALLOWED_MODELS'), route.indexOf('])', route.indexOf('const ALLOWED_MODELS')));
  expect(register, 'the naming model is not in the server-side register, so every naming call would be refused').toContain(NAMING_GEMINI_MODEL);
  // The exception is one stage wide: the naming client, and nothing else.
  const users = sourceFiles().filter((f) => f !== 'lib/constants.ts' && /NAMING_GEMINI_MODEL/.test(read(f)) && !f.startsWith('tests/'));
  // lib/gemini-register.ts names it to report which model the naming stage runs on (stageModelsForKey); it calls nothing.
  expect(users.sort()).toEqual(['lib/gemini-register.ts', 'lib/process-naming-client.ts']);
});

test('the deploy-time escape hatch cannot run an unreviewed model', async () => {
  const route = read('app/api/gemini/route.ts');
  // `GEMINI_MODEL` exists for one case: Google withdraws a model and the product
  // stops until a deploy lands. It must not become a way around the register —
  // the check and the fallback are what make it safe, so both are pinned.
  expect(route).toMatch(/const override = process\.env\.GEMINI_MODEL\?\.trim\(\);/);
  expect(route).toMatch(/if \(override && ALLOWED_MODELS\.has\(override\)\) return override;/);
  expect(route).toMatch(/return PRODUCT_GEMINI_MODEL;/);
  // And the product default goes through it rather than around it — named or
  // omitted, since every product caller names the constant.
  expect(route).toMatch(/const model = resolveRequestedModel\(requestedModel, productModel\(\)\);/);
  expect(route).not.toMatch(/model = productModel\(\),/);
});

test("a request for the product default runs on the deployment's product model", () => {
  const replacement = 'gemini-3.6-flash';
  expect(replacement).not.toBe(PRODUCT_GEMINI_MODEL);
  // What every product stage sends, and what an older caller omits.
  expect(resolveRequestedModel(PRODUCT_GEMINI_MODEL, replacement)).toBe(replacement);
  expect(resolveRequestedModel(undefined, replacement)).toBe(replacement);
  // Without an override the deployment's model is the constant itself.
  expect(resolveRequestedModel(PRODUCT_GEMINI_MODEL, PRODUCT_GEMINI_MODEL)).toBe(PRODUCT_GEMINI_MODEL);
  // A deliberate other choice keeps it; the register still decides after this.
  expect(resolveRequestedModel(NAMING_GEMINI_MODEL, replacement)).toBe(NAMING_GEMINI_MODEL);
  expect(resolveRequestedModel('not-a-model', replacement)).toBe('not-a-model');
});

/**
 * Roadmap 17.1 — every entry of the register has been called, and answered.
 *
 * `gemini-2.5-pro` stood in the register as "GA — stable fallback" while the
 * production key got HTTP 404, "no longer available to new users", for it. The
 * escape hatch `GEMINI_MODEL` accepted the name, so the one thing the register
 * is for — a model that can be switched to without a deploy when Google
 * withdraws the default — pointed at a door that was walled up.
 *
 * The check that would have caught it is a real `generateContent` call, and it
 * is deliberately *not* in this file. The suite runs on every push, in
 * environments with no Gemini key and sometimes no network, and a spec that
 * reaches the provider would go red for the environment instead of for the
 * register. `ListModels` is no substitute either: it still lists
 * `gemini-2.5-pro` for the key that cannot call it.
 *
 * So the call lives in `scripts/check-gemini-register.mjs`, which writes what
 * came back, and what this test holds is the register and that record together:
 * a model may be in the register only if it has been called and answered. The
 * test needs no key and no network, costs nothing, and goes red for exactly one
 * reason — somebody added a model without probing it, or the probe found a dead
 * one. Re-running the script is the whole remedy.
 *
 * What it cannot do is notice that a model died *after* the last probe; nothing
 * offline can. That is a recurring network call, and it belongs where the other
 * recurring checks already are — `.github/workflows/qa-weekly-health.yml` — as
 * `node scripts/check-gemini-register.mjs`, which exits 1 on a dead entry and 2
 * when there is no key. Wiring it in is not part of this step.
 */
test('a model under evaluation is served only as the deployment\'s product model, never on a client\'s request', () => {
  const register = new Set(['gemini-3.8-flash', 'gemini-4-hydrogen']);
  const evaluation = new Set(['gemini-4-hydrogen']);
  // A client naming it is refused while the deployment runs the product default …
  expect(modelServable('gemini-4-hydrogen', 'gemini-3.8-flash', register, evaluation)).toBe(false);
  // … and served once GEMINI_MODEL makes it the deployment's model.
  expect(modelServable('gemini-4-hydrogen', 'gemini-4-hydrogen', register, evaluation)).toBe(true);
  expect(modelServable('gemini-3.8-flash', 'gemini-4-hydrogen', register, evaluation)).toBe(true);
  expect(modelServable('gemini-2.5-flash', 'gemini-3.8-flash', register, evaluation)).toBe(false);
  // The route decides with this function, over its own register and evaluation list.
  const route = read('app/api/gemini/route.ts');
  expect(read('lib/gemini-register.ts')).toContain("export const EVALUATION_ONLY_MODELS = new Set(['gemini-4-hydrogen', 'gemini-helium']);");
  expect(route).toContain("import { ALLOWED_MODELS, EVALUATION_ONLY_MODELS } from '@/lib/gemini-register';");
  expect(route).toContain('if (!modelServable(model, productModel(), ALLOWED_MODELS, EVALUATION_ONLY_MODELS)) {');
});

// QA 886b3839edd8 (v3.7.1): the same decision over the real register, for Helium. The route resolves the client's
// model first (`resolveRequestedModel`, route.ts:425) and checks it before any stage routing (route.ts:529); a
// request naming `gemini-helium` keeps that name and is refused, while a request for the product default resolves to
// the deployment's model and passes — the stage's Helium is chosen only after, server-side, by `planModelCall`.
test('a client naming gemini-helium is refused over the real register; the product default passes', () => {
  const deployment = PRODUCT_GEMINI_MODEL;
  const asked = resolveRequestedModel('gemini-helium', deployment);
  expect(asked).toBe('gemini-helium');
  expect(ALLOWED_MODELS.has('gemini-helium')).toBe(true);
  expect(EVALUATION_ONLY_MODELS.has('gemini-helium')).toBe(true);
  expect(modelServable(asked, deployment, ALLOWED_MODELS, EVALUATION_ONLY_MODELS)).toBe(false);
  for (const requested of [undefined, PRODUCT_GEMINI_MODEL]) {
    const resolved = resolveRequestedModel(requested, deployment);
    expect(modelServable(resolved, deployment, ALLOWED_MODELS, EVALUATION_ONLY_MODELS)).toBe(true);
  }
});

test('the register probe records a 200 without a named model as not answered', async () => {
  const { probe } = await import('../scripts/check-gemini-register.mjs');
  const answer = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
  expect((await probe('gemini-3.8-flash', 'k', answer({}))).answered).toBe(false);
  expect((await probe('gemini-3.5-flash', 'k', answer({ modelVersion: 'gemini-3.6-flash' }))).answered).toBe(false);
  expect(await probe('gemini-3.8-flash', 'k', answer({ modelVersion: 'gemini-3.8-flash' }))).toEqual({ httpStatus: 200, answered: true, servedBy: 'gemini-3.8-flash' });
});

test('the register probe counts an answer only from the model that was asked', async () => {
  const { servedVerdict } = await import('../scripts/check-gemini-register.mjs');
  expect(servedVerdict('gemini-3.8-flash', { modelVersion: 'gemini-3.8-flash' })).toEqual({ answered: true, servedBy: 'gemini-3.8-flash' });
  expect(servedVerdict('gemini-3.5-flash', { modelVersion: 'gemini-3.6-flash' }).answered).toBe(false);
  expect(servedVerdict('gemini-3.8-flash', {}).answered).toBe(false);
  expect(servedVerdict('gemini-3.8-flash', { modelVersion: 'gemini-3.8-flash-001' }).answered).toBe(true);
});

test('every model in the register has been called, and answered', () => {
  const route = read('lib/gemini-register.ts');
  const start = route.indexOf('const ALLOWED_MODELS');
  const block = route.slice(start, route.indexOf('])', start));
  const register = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  expect(register.length, 'no model names were parsed out of the register — the assertions below would be empty').toBeGreaterThan(0);

  const ledger = JSON.parse(read('tests/gemini-register-liveness.json')) as {
    models: Record<string, { httpStatus: number; answered: boolean; checkedAt: string; providerMessage?: string }>;
  };

  const unprobed = register.filter((m) => !ledger.models[m]);
  expect(
    unprobed,
    `these models may be called but were never probed. Run: node scripts/check-gemini-register.mjs --write\n${unprobed.join('\n')}`,
  ).toEqual([]);

  const dead = register
    .filter((m) => !ledger.models[m].answered)
    .map((m) => `${m} — HTTP ${ledger.models[m].httpStatus} on ${ledger.models[m].checkedAt}: ${ledger.models[m].providerMessage ?? 'no message recorded'}`);
  expect(dead, `the register offers models the provider refused:\n${dead.join('\n')}`).toEqual([]);

  // The record describes this register and no other: a leftover entry for a
  // model that has since been struck is how a ledger starts drifting into a
  // list of models nobody has looked at in a year.
  expect(Object.keys(ledger.models).sort(), 'the record names models that are not in the register').toEqual([...register].sort());

  // Each record says which call was made and when, so the claim can be re-read
  // rather than taken on trust.
  for (const model of register) {
    expect(ledger.models[model].checkedAt, `no date recorded for ${model}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(typeof ledger.models[model].httpStatus, `no HTTP status recorded for ${model}`).toBe('number');
  }
});
