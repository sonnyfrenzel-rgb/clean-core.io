import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { ThinkingLevel } from '@google/genai';
import {
  COMBINATION_STAGES,
  DEFAULT_LARGE_PROMPT_CHARS,
  FALLBACK_MODEL_ENV,
  LARGE_PROMPT_CHARS_ENV,
  LARGE_PROMPT_MODEL_ENV,
  STAGE_MODELS_ENV,
  deploymentModelOf,
  largePromptThreshold,
  planModelCall,
  stageModelsOf,
} from '../lib/model-combination';
import { thinkingConfigFor } from '../lib/model-thinking';
import { STAGE_MAX_OUTPUT_TOKENS } from '../lib/model-call-stage';
import { MODEL_STAGES } from '../lib/model-stages';

/**
 * The model combination of the statements stage (study of 13.11.2026,
 * docs/design/model-combination.md): a second model for large prompts and a
 * fallback for an answer the first model did not finish — both the
 * deployment's choice, both off unless set, both decided by the prompt's
 * length and the answer's finish reason and by nothing a client sent.
 *
 * Server-free: the planner is pure, the route is read in its source.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const REGISTER = new Set(['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen']);
const base = { stage: 'statements', promptLength: 20_000, model: 'gemini-3.8-flash', platformKey: true, register: REGISTER };

test.describe('the planner', () => {
  test('with nothing set, every call runs as asked and has no fallback', () => {
    expect(planModelCall({ ...base, env: {} })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
  });

  test('a large prompt of a combination stage goes to the named model; a small one stays', () => {
    const env = { [LARGE_PROMPT_MODEL_ENV]: 'gemini-4-hydrogen' };
    expect(planModelCall({ ...base, env })).toEqual({ model: 'gemini-4-hydrogen', routed: true, fallback: null });
    expect(planModelCall({ ...base, env, promptLength: DEFAULT_LARGE_PROMPT_CHARS })).toMatchObject({ model: 'gemini-3.8-flash', routed: false });
    expect(planModelCall({ ...base, env, promptLength: DEFAULT_LARGE_PROMPT_CHARS + 1 })).toMatchObject({ model: 'gemini-4-hydrogen', routed: true });
    // The threshold is the deployment's; a bad value falls back to the measured default.
    expect(largePromptThreshold({})).toBe(DEFAULT_LARGE_PROMPT_CHARS);
    expect(largePromptThreshold({ [LARGE_PROMPT_CHARS_ENV]: '30000' })).toBe(30_000);
    expect(largePromptThreshold({ [LARGE_PROMPT_CHARS_ENV]: 'lots' })).toBe(DEFAULT_LARGE_PROMPT_CHARS);
    expect(largePromptThreshold({ [LARGE_PROMPT_CHARS_ENV]: '-1' })).toBe(DEFAULT_LARGE_PROMPT_CHARS);
    expect(largePromptThreshold({ [LARGE_PROMPT_CHARS_ENV]: '  ' })).toBe(DEFAULT_LARGE_PROMPT_CHARS);
    expect(planModelCall({ ...base, env: { ...env, [LARGE_PROMPT_CHARS_ENV]: '30000' } })).toMatchObject({ routed: false });
    // `0`, set explicitly: the whole stage runs on the named model — the study's recommendation for the statements.
    expect(largePromptThreshold({ [LARGE_PROMPT_CHARS_ENV]: '0' })).toBe(0);
    expect(planModelCall({ ...base, env: { ...env, [LARGE_PROMPT_CHARS_ENV]: '0' }, promptLength: 1 })).toMatchObject({ model: 'gemini-4-hydrogen', routed: true });
    expect(planModelCall({ ...base, env: { ...env, [LARGE_PROMPT_CHARS_ENV]: '0' }, stage: 'analyze' })).toMatchObject({ model: 'gemini-3.8-flash', routed: false });
  });

  test('the fallback is the named model, unless it is the model just asked', () => {
    const env = { [FALLBACK_MODEL_ENV]: 'gemini-4-hydrogen' };
    expect(planModelCall({ ...base, env })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: 'gemini-4-hydrogen' });
    // Routed to the same model: a fallback that repeats the call into the same limit is no fallback.
    const both = { ...env, [LARGE_PROMPT_MODEL_ENV]: 'gemini-4-hydrogen' };
    expect(planModelCall({ ...base, env: both })).toEqual({ model: 'gemini-4-hydrogen', routed: true, fallback: null });
    expect(planModelCall({ ...base, env: both, promptLength: 100 })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: 'gemini-4-hydrogen' });
    // The deployment already runs the fallback as its product model: nothing to fall back to.
    expect(planModelCall({ ...base, env, model: 'gemini-4-hydrogen' })).toMatchObject({ fallback: null });
  });

  test('a name outside the register is ignored, never trusted', () => {
    expect(deploymentModelOf('gemini-9-nope', REGISTER)).toBeNull();
    expect(deploymentModelOf('  gemini-4-hydrogen ', REGISTER)).toBe('gemini-4-hydrogen');
    expect(deploymentModelOf(undefined, REGISTER)).toBeNull();
    expect(deploymentModelOf('', REGISTER)).toBeNull();
    const env = { [LARGE_PROMPT_MODEL_ENV]: 'gemini-9-nope', [FALLBACK_MODEL_ENV]: 'gemini-2.5-pro' };
    expect(planModelCall({ ...base, env })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
  });

  test('only the platform key, only the stages the study measured, never a shaped call', () => {
    const env = { [LARGE_PROMPT_MODEL_ENV]: 'gemini-4-hydrogen', [FALLBACK_MODEL_ENV]: 'gemini-4-hydrogen' };
    expect(planModelCall({ ...base, env, platformKey: false })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
    // The rewording of the statements (and every other shaped call) runs as asked: it is the
    // product model's work by design, and its draft is its fallback.
    for (const shape of ['statements-rewording', 'plain-wording']) {
      expect(planModelCall({ ...base, env, shape }), shape).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
    }
    expect([...COMBINATION_STAGES]).toEqual(['statements']);
    for (const stage of ['analyze', 'naming', 'design', 'transformation', 'documentation', 'testing', 'glossary']) {
      expect(planModelCall({ ...base, env, stage }), stage).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
    }
  });
});

test.describe('the model per stage, as the deployment sets it (13.11.2026)', () => {
  const STAGES = new Set(['analyze', 'naming', 'statements', 'design', 'transformation', 'documentation', 'testing']);
  const env = { [STAGE_MODELS_ENV]: 'statements=gemini-4-hydrogen, analyze = gemini-4-hydrogen,glossary=gemini-4-hydrogen,design=gemini-9-nope,nonsense,=x,testing=gemini-3.6-flash,testing=gemini-4-hydrogen' };

  test('the list is read stage by stage, register-checked, unknown stages and models ignored, a stage once', () => {
    const map = stageModelsOf(env, REGISTER, STAGES);
    expect([...map.entries()]).toEqual([['statements', 'gemini-4-hydrogen'], ['analyze', 'gemini-4-hydrogen'], ['testing', 'gemini-3.6-flash']]);
    expect(stageModelsOf({}, REGISTER, STAGES).size).toBe(0);
  });

  test('a named stage runs on its model on every call, shapes included — except the rewording; other stages run as asked', () => {
    expect(planModelCall({ ...base, env, stages: STAGES })).toEqual({ model: 'gemini-4-hydrogen', routed: true, fallback: null });
    expect(planModelCall({ ...base, env, stages: STAGES, promptLength: 10 })).toMatchObject({ model: 'gemini-4-hydrogen' });
    expect(planModelCall({ ...base, env, stages: STAGES, stage: 'analyze' })).toMatchObject({ model: 'gemini-4-hydrogen' });
    expect(planModelCall({ ...base, env, stages: STAGES, stage: 'testing' })).toMatchObject({ model: 'gemini-3.6-flash' });
    expect(planModelCall({ ...base, env, stages: STAGES, stage: 'statements', shape: 'plain-wording' })).toMatchObject({ model: 'gemini-4-hydrogen' });
    expect(planModelCall({ ...base, env, stages: STAGES, stage: 'statements', shape: 'statements-rewording' })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
    expect(planModelCall({ ...base, env, stages: STAGES, stage: 'design' })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
    expect(planModelCall({ ...base, env, stages: STAGES, stage: 'documentation', shape: 'documentation-business' })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
    // The deployment's fallback still applies to a stage's model, unless it is that model.
    expect(planModelCall({ ...base, env: { ...env, [FALLBACK_MODEL_ENV]: 'gemini-3.6-flash' }, stages: STAGES })).toMatchObject({ model: 'gemini-4-hydrogen', fallback: 'gemini-3.6-flash' });
    expect(planModelCall({ ...base, env: { ...env, [FALLBACK_MODEL_ENV]: 'gemini-4-hydrogen' }, stages: STAGES })).toMatchObject({ fallback: null });
    // Never on an own key; never without the stage list.
    expect(planModelCall({ ...base, env, stages: STAGES, platformKey: false })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
    expect(planModelCall({ ...base, env })).toEqual({ model: 'gemini-3.8-flash', routed: false, fallback: null });
  });

  test('the pipeline writes it per environment, and production names only what the owner approved', () => {
    const deploy = read('.github/workflows/deploy.yml');
    // Through the escape step: the deploy action splits env_vars at commas (tests/deploy-env-vars-lists.spec.ts).
    expect(deploy).toContain('GEMINI_STAGE_MODELS=${{ steps.kv-escape.outputs.gemini_stage_models }}');
    // The environment step (`env-ctx`): one case per branch.
    const ctx = deploy.slice(deploy.indexOf('id: env-ctx'), deploy.indexOf('esac', deploy.indexOf('id: env-ctx')));
    const main = ctx.slice(ctx.indexOf('main)'), ctx.indexOf('release)'));
    const dev = ctx.slice(ctx.indexOf('dev)'), ctx.indexOf('*)', ctx.indexOf('dev)')));
    expect(main).toMatch(/echo "gemini_stage_models=.*" >> "\$GITHUB_OUTPUT"/);
    expect(dev).toMatch(/echo "gemini_stage_models=.*" >> "\$GITHUB_OUTPUT"/);
    // Production names exactly the stages the owner approved, and dev the same list: owner decision 23.12.2026
    // (docs/design/model-combination.md §7) — analyze, statements, design and testing on gemini-helium, measured
    // on learn cases (§6); documentation stays on gemini-4-hydrogen (14.11.2026, §5).
    const valueOf = (lane: string) => /echo "gemini_stage_models=(.*)" >> "\$GITHUB_OUTPUT"/.exec(lane)?.[1] ?? null;
    const APPROVED = 'statements=gemini-helium,analyze=gemini-helium,design=gemini-helium,documentation=gemini-4-hydrogen,testing=gemini-helium';
    expect(valueOf(main)).toBe(APPROVED);
    expect(valueOf(dev)).toBe(APPROVED);
    // Every entry is a model stage and a registered model; transformation stays on the product model by the same
    // decision (not measured: the harness does not drive the engine-led fills), and naming keeps its own model.
    const register = new Set(['gemini-4-hydrogen', 'gemini-helium']);
    const parsed = stageModelsOf({ [STAGE_MODELS_ENV]: APPROVED }, register, new Set(MODEL_STAGES));
    expect([...parsed.entries()]).toEqual([
      ['statements', 'gemini-helium'], ['analyze', 'gemini-helium'], ['design', 'gemini-helium'],
      ['documentation', 'gemini-4-hydrogen'], ['testing', 'gemini-helium'],
    ]);
    for (const stage of ['transformation', 'naming']) expect(parsed.has(stage), stage).toBe(false);
    // Each named stage has a measured level for its model; none falls back to the provider's default unnoticed.
    const MEASURED: Record<string, ThinkingLevel> = {
      'statements=gemini-helium': ThinkingLevel.MINIMAL, 'analyze=gemini-helium': ThinkingLevel.MEDIUM,
      'design=gemini-helium': ThinkingLevel.MEDIUM, 'testing=gemini-helium': ThinkingLevel.HIGH,
      'documentation=gemini-4-hydrogen': ThinkingLevel.MEDIUM,
    };
    for (const [stage, model] of parsed) {
      expect(thinkingConfigFor(undefined, {}, { model, stage }), `${stage}=${model}`).toEqual({ thinkingLevel: MEASURED[`${stage}=${model}`] });
    }
  });
});

test.describe('the thinking level per model and stage', () => {
  test('gemini-4-hydrogen thinks MEDIUM for the statements; the product model keeps its default; a shape rule wins', () => {
    expect(thinkingConfigFor(undefined, {}, { model: 'gemini-4-hydrogen', stage: 'statements' })).toEqual({ thinkingLevel: ThinkingLevel.MEDIUM });
    expect(thinkingConfigFor(undefined, {}, { model: 'gemini-3.8-flash', stage: 'statements' })).toBeUndefined();
    // The stages Hydrogen is given think MEDIUM (13.11.2026) — except Testing, whose test classes the default wrote
    // and MEDIUM left empty (8:1 blind); the naming stage has its own model and no level here.
    for (const stage of ['analyze', 'design', 'documentation']) {
      expect(thinkingConfigFor(undefined, {}, { model: 'gemini-4-hydrogen', stage }), stage).toEqual({ thinkingLevel: ThinkingLevel.MEDIUM });
    }
    expect(thinkingConfigFor(undefined, {}, { model: 'gemini-4-hydrogen', stage: 'testing' })).toBeUndefined();
    expect(thinkingConfigFor(undefined, {}, { model: 'gemini-4-hydrogen', stage: 'naming' })).toBeUndefined();
    // The business layer's shape follows the stage's model level when the operator set none for it.
    expect(thinkingConfigFor('documentation-business', {}, { model: 'gemini-4-hydrogen', stage: 'documentation' })).toEqual({ thinkingLevel: ThinkingLevel.MEDIUM });
    expect(thinkingConfigFor('documentation-business', { GEMINI_THINKING_DOCUMENTATION_BUSINESS: 'low' }, { model: 'gemini-4-hydrogen', stage: 'documentation' })).toEqual({ thinkingLevel: ThinkingLevel.LOW });
    expect(thinkingConfigFor('documentation-business', {}, { model: 'gemini-3.8-flash', stage: 'documentation' })).toBeUndefined();
    // Without the call the function is what it was: the shape alone decides.
    expect(thinkingConfigFor(undefined)).toBeUndefined();
    expect(thinkingConfigFor('plain-wording', {}, { model: 'gemini-4-hydrogen', stage: 'statements' })).toEqual({ thinkingLevel: ThinkingLevel.LOW });
    expect(thinkingConfigFor('transformation-fill', {}, { model: 'gemini-4-hydrogen', stage: 'transformation' })).toEqual({ thinkingLevel: ThinkingLevel.LOW });
  });

  test('gemini-helium thinks at the level measured per stage (23.12.2026); the stages it is not given have none', () => {
    const level = (stage: string, shape?: string) => thinkingConfigFor(shape, {}, { model: 'gemini-helium', stage });
    expect(level('analyze')).toEqual({ thinkingLevel: ThinkingLevel.MEDIUM });
    expect(level('design')).toEqual({ thinkingLevel: ThinkingLevel.MEDIUM });
    expect(level('statements')).toEqual({ thinkingLevel: ThinkingLevel.MINIMAL });
    expect(level('testing')).toEqual({ thinkingLevel: ThinkingLevel.HIGH });
    for (const stage of ['documentation', 'transformation', 'naming']) expect(level(stage), stage).toBeUndefined();
    // A shape rule still wins over the model's level.
    expect(level('statements', 'plain-wording')).toEqual({ thinkingLevel: ThinkingLevel.LOW });
  });

  test('the statements bound is the ceiling the models produce, so thinking cannot eat the sentences', () => {
    expect(STAGE_MAX_OUTPUT_TOKENS.statements).toBe(65_536);
  });
});

test.describe('the route', () => {
  const route = strip(read('app/api/gemini/route.ts'));

  test('plans the call after the register check, from the prompt length and the platform key, and asks the planned model', () => {
    const check = route.indexOf('if (!modelServable(model, productModel(), ALLOWED_MODELS, EVALUATION_ONLY_MODELS)) {');
    const plan = route.indexOf('planModelCall({ stage, shape, promptLength: prompt.length, model: servedModel, platformKey: !ownKey, env: process.env, register: ALLOWED_MODELS, stages: new Set(MODEL_STAGES) })');
    expect(check).toBeGreaterThan(-1);
    expect(plan).toBeGreaterThan(check);
    expect(route).toContain('let answeredModel = plan.model;');
    const call = route.slice(route.indexOf('const result = await ai!.models.generateContent({'), route.indexOf('}, undefined, undefined, callSignal);'));
    expect(call).toContain('model: plan.model,');
    expect(call).not.toMatch(/\n\s+model,\n/);
  });

  test('asks the fallback once, only for an unfinished answer the filter did not stop, under the same bound and deadline, and names who answered', () => {
    const at = route.indexOf("if (!completion.ok && completion.reason !== 'filtered' && plan.fallback && ai && !stubbed && (await fallbackCounted())) {");
    expect(at).toBeGreaterThan(route.indexOf('const completion = modelCompletion(answer);'));
    const cascade = route.slice(at, route.indexOf('if (!outcome.ok) {', at));
    expect(cascade.match(/ai\.models\.generateContent\(\{/g)).toHaveLength(1);
    expect(cascade).toContain('model: fallbackModel,');
    expect(cascade.match(/maxOutputTokens,/g)).toHaveLength(2);
    expect(cascade.match(/abortSignal: callSignal/g)).toHaveLength(2);
    expect(cascade).toContain("thinkingConfigFor(shape, process.env, { model: fallbackModel, stage })");
    expect(cascade).toContain('answeredModel = fallbackModel;');
    expect(cascade).toContain('outcome = modelCompletion(second);');
    // Every call is a usage line, the fallback's too, with how it ended.
    expect(cascade.match(/modelUsageLog\(\{/g)).toHaveLength(2);
    expect(cascade).toContain('finishReason: result.candidates?.[0]?.finishReason ?? null,');
    // The receipt, the stage record and answeredBy name the model that answered.
    const receipt = route.slice(route.indexOf('const receipt = issueModelReceipt('), route.indexOf('signingKey,', route.indexOf('const receipt = issueModelReceipt(')));
    expect(receipt).toContain('modelId: answeredModel,');
    expect(route).toContain('const record: StageAnswerRecord = { provider: receiptProvider, modelId: answeredModel, keyOwner,');
    expect(route).toContain('const answeredBy = { provider: receiptProvider, modelId: answeredModel, keyOwner,');
    expect(route).not.toMatch(/modelId: servedModel/);
  });

  test('the fallback is a second platform-key call: the day budget counts it before it is asked, and a refusal skips it', () => {
    const counted = route.slice(route.indexOf('const fallbackCounted = async (): Promise<boolean> => {'), route.indexOf("if (!completion.ok && completion.reason !== 'filtered'"));
    expect(counted).toContain('if (!platformDay) return true;');
    expect(counted).toContain('return (await reservePlatformModelCall(db, (n) => FieldValue.increment(n))).ok;');
    // A budget that cannot be read refuses the fallback rather than letting it through uncounted.
    expect(counted).toMatch(/catch \(budgetErr: unknown\) \{[\s\S]*return false;/);
    // Checked last in the condition, so it counts only a fallback that would otherwise be asked.
    expect(route).toMatch(/plan\.fallback && ai && !stubbed && \(await fallbackCounted\(\)\)\) \{/);
    expect(route.indexOf('let platformDay: string | null = null;')).toBeLessThan(route.indexOf('const fallbackCounted = async'));
  });
});
