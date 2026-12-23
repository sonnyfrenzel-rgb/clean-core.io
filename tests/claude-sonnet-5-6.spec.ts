import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import {
  ACTIVE_CLAUDE_GENERATION,
  CLAUDE_GENERATIONS,
  CLAUDE_SONNET_5_6_LIVE,
  claudeGeneration,
} from '../lib/claude-model-switch';
import { ALLOWED_CLAUDE_MODELS, ANTHROPIC_INFERENCE_GEO, OWN_CLAUDE_MODEL, OWN_CLAUDE_MODEL_NAME } from '../lib/model-providers';
import { ADDENDUM_OUTDATED_CODE, BYOK_ADDENDUM_VERSION, addendumAcceptanceOf, addendumOutdatedRefusal, byokAddendumSha256 } from '../lib/byok-addendum';
import { BYOK_ADDENDUM_ID, BYOK_ADDENDUM_SOURCES, LEGAL_DOCUMENTS, byokAddendumBlocks } from '../lib/legal/documents';
import { ARCHIVED_BYOK_ADDENDUM_VERSIONS, archivedAddendum } from '../lib/legal/byok-addendum-versions';
import { blockText, toArchiveMarkdown } from '../lib/legal/markup';
import { renderOpenValue } from '../lib/legal/open-values';
import {
  CLAUDE_DEFAULT_EFFORT,
  CLAUDE_SCHEMA_ENFORCEMENT_FAILED,
  claudeAnswerOf,
  claudeJsonSchema,
} from '../lib/anthropic-messages';
import { modelCompletion } from '../lib/model-completion';
import { createHash } from 'crypto';
import { acceptedWording, publishedWordingPath } from '../lib/contract-confirmation-email';
import { issueModelReceipt, verifyModelReceipt } from '../lib/model-receipt';
import { RECEIPT_PROVIDER_ID, answeredByLine } from '../lib/model-providers';
import { PLAIN_WORDING_SCHEMA, TESTING_RESPONSE_SCHEMA, TRANSFORMATION_FILL_SCHEMA, TRANSFORMATION_RESPONSE_SCHEMA } from '../lib/model-response-schema';

/**
 * 23.12.2026 — the switch from Claude Sonnet 5.5 to Claude Sonnet 5.6 for own
 * Claude keys, prepared behind one constant (`CLAUDE_SONNET_5_6_LIVE`,
 * `lib/claude-model-switch.ts`) together with the version of the Additional
 * Agreement that names the new model (ZV-BYOK-1.1). Server-free: pure modules,
 * the archive files and source guards on the proxy.
 */

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

/** The model sentences of clause 4: ZV-BYOK-1.0 as published, and ZV-BYOK-1.1 word for word as legal statement 27c gave them. */
const CLAUSE4_OLD = {
  de: 'Welches Modell der Betreiber bei Anthropic aufruft, legt die Plattform fest; derzeit ist das claude-sonnet-5-5. Die Einstellungen zeigen das Modell, bevor Sie den Schlüssel speichern; jeder Schritt und die Modellquittung im signierten Lauf nennen es.',
  en: 'Which model the operator calls at Anthropic is set by the Platform; currently this is claude-sonnet-5-5. The settings show the model before you save the key; every stage and the model receipt in the signed run name it.',
} as const;
const CLAUSE4_NEW = {
  de: 'Welches Modell der Betreiber bei Anthropic aufruft, legt die Plattform fest; derzeit ist das claude-sonnet-5-6. Der Betreiber kann zu einem anderen allgemein verfügbaren Claude-Modell wechseln, wenn sich dadurch Empfängerin, Datenregion und Art der übermittelten Daten nicht ändern und der Preis je Token bei Anthropic nicht steigt. Einen Wechsel, der eine dieser Bedingungen nicht erfüllt, kündigt der Betreiber mindestens zwei Wochen vorher in den Einstellungen und per E-Mail an; Sie können Ihren Schlüssel bis dahin entfernen. Die Einstellungen zeigen das jeweils aktuelle Modell, bevor Sie den Schlüssel speichern, und jeder Schritt und die Modellquittung im signierten Lauf nennen das Modell, das geantwortet hat.',
  en: 'Which model the operator calls at Anthropic is set by the Platform; currently this is claude-sonnet-5-6. The operator may move to another generally available Claude model if this does not change the recipient, the data region or the kind of data sent, and does not raise the price per token at Anthropic. The operator announces any move that does not meet these conditions at least two weeks in advance in the settings and by email; you can remove your key before then. The settings show the current model before you save the key, and every stage and the model receipt in the signed run name the model that answered.',
} as const;

test.describe('one switch moves the model and the agreement version together', () => {
  test('each position selects one model and the agreement version that names it', () => {
    expect(claudeGeneration(false)).toMatchObject({ model: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', addendum: 'ZV-BYOK-1.0' });
    expect(claudeGeneration(true)).toMatchObject({ model: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', addendum: 'ZV-BYOK-1.1' });
    expect(ACTIVE_CLAUDE_GENERATION).toBe(claudeGeneration(CLAUDE_SONNET_5_6_LIVE));
  });

  test('the model, its name, the accepted version and the published wording all read the switch', () => {
    const g = ACTIVE_CLAUDE_GENERATION;
    expect(OWN_CLAUDE_MODEL).toBe(g.model);
    expect(OWN_CLAUDE_MODEL_NAME).toBe(g.name);
    expect([...ALLOWED_CLAUDE_MODELS]).toEqual([g.model]);
    expect(BYOK_ADDENDUM_VERSION).toBe(g.addendum);
    expect(BYOK_ADDENDUM_ID).toBe(g.addendum);
    expect(renderOpenValue('claudeModelId', 'de')).toBe(g.model);
    for (const lang of ['en', 'de'] as const) {
      expect(LEGAL_DOCUMENTS.find((d) => d.id === 'byok-addendum' && d.lang === lang)!.source).toBe(BYOK_ADDENDUM_SOURCES[g.addendum][lang]);
    }
    // A save accepts only the version in force: the other one is no acceptance.
    const other = claudeGeneration(!CLAUDE_SONNET_5_6_LIVE).addendum;
    expect(addendumAcceptanceOf({ addendum: { version: g.addendum, language: 'de', accepted: true } })).toEqual({ version: g.addendum, language: 'de' });
    expect(addendumAcceptanceOf({ addendum: { version: other, language: 'de', accepted: true } })).toBeNull();
  });

  test('the switch is set in one place: no other module names either model id', () => {
    for (const rel of ['lib/model-providers.ts', 'lib/byok-addendum.ts', 'lib/legal/documents.ts', 'app/api/gemini/route.ts']) {
      expect(read(rel), rel).not.toMatch(/'claude-sonnet-5-[56]'/);
      expect(read(rel), rel).not.toMatch(/'ZV-BYOK-1\.[01]'(?!:)/);
    }
  });
});

test.describe('ZV-BYOK-1.1 is archived and differs from 1.0 only where the model or the version is concerned', () => {
  const v10 = archivedAddendum('ZV-BYOK-1.0')!;
  const v11 = archivedAddendum('ZV-BYOK-1.1')!;

  test('both versions stay archived; 1.0 keeps its published digests', () => {
    expect(ARCHIVED_BYOK_ADDENDUM_VERSIONS.map((v) => v.id)).toEqual(['ZV-BYOK-1.0', 'ZV-BYOK-1.1']);
    expect(v10.files.find((f) => f.lang === 'en')!.sha256).toBe('0d56ecbbad6e61a86fe34af36548d2f3280421fc7b3ad22388272913cebbe8ec');
    expect(v10.files.find((f) => f.lang === 'de')!.sha256).toBe('673acd8e8a1ca4fc06da11821b602ebc9fbce009570950104ee384eab465e25a');
    expect(v11.effectiveOn).toEqual({ en: CLAUDE_GENERATIONS['sonnet-5-6'].effectiveOn.en, de: CLAUDE_GENERATIONS['sonnet-5-6'].effectiveOn.de });
    expect(byokAddendumSha256('ZV-BYOK-1.1', 'de')).toBe(v11.files.find((f) => f.lang === 'de')!.sha256);
  });

  test('1.1 names claude-sonnet-5-6 and no longer claude-sonnet-5-5, in both languages', () => {
    for (const f of v11.files) {
      const text = read(f.file);
      expect(text, f.file).toContain('claude-sonnet-5-6');
      expect(text, f.file).not.toContain('claude-sonnet-5-5');
      expect(text, f.file).not.toContain('ZV-BYOK-1.0');
      expect(text, f.file).toMatch(f.lang === 'de' ? /Kennung ZV-BYOK-1\.1 \(Anbieter: Anthropic\), wirksam ab 23\. Dezember 2026\./ : /Identifier ZV-BYOK-1\.1 \(provider: Anthropic\), effective from 23 December 2026\./);
    }
  });

  // Legal statement 27c (23.12.2026): 1.1 differs from 1.0 ONLY in clause 4, the identifier and the date.
  test('1.1 differs from 1.0 only in clause 4, the identifier and the effective date', () => {
    for (const lang of ['en', 'de'] as const) {
      const a = read(v10.files.find((f) => f.lang === lang)!.file).split('\n\n');
      const b = read(v11.files.find((f) => f.lang === lang)!.file).split('\n\n');
      expect(b.length, lang).toBe(a.length);
      const date10 = lang === 'de' ? '9. November 2026' : '9 November 2026';
      const date11 = lang === 'de' ? '23. Dezember 2026' : '23 December 2026';
      a.forEach((block, i) => {
        if (block.startsWith('4. ')) {
          expect(b[i], `${lang}: clause 4 is the wording of 27c`).toBe(block.replace(CLAUSE4_OLD[lang], CLAUSE4_NEW[lang]));
          expect(b[i]).not.toBe(block);
        } else {
          // Every other block is 1.0 with only the identifier and the effective date replaced. A.3 names the
          // identifier of the next version for a further provider: in 1.0 that was 1.1, which this version now
          // carries itself, so 1.1 names no identifier there (legal statement 27d, F7, in its wording; EN idiom fixed as 27d (4) offers).
          const nextVersionRef = (s: string) =>
            /^(\*\*)?A\.3 /.test(s)
              ? s
                  .replace(' (ZV-BYOK-1.1), die Sie gesondert annehmen', ', die Sie gesondert annehmen')
                  .replace('An own OpenAI key is not offered at present; should it be offered, that will happen through a new version of this agreement (ZV-BYOK-1.1), which you accept separately', 'Own OpenAI keys are not offered at present; should they be offered, that will happen through a new version of this agreement, which you accept separately')
              : s;
          expect(b[i], `${lang}: block ${i} changed beyond identifier and date`).toBe(nextVersionRef(block).split('ZV-BYOK-1.0').join('ZV-BYOK-1.1').replace(`ab ${date10}`, `ab ${date11}`).replace(`from ${date10}`, `from ${date11}`));
        }
      });
    }
  });

  test('the German and the English 1.1 have the same structure', () => {
    const shape = (lang: 'en' | 'de') => byokAddendumBlocks('ZV-BYOK-1.1', lang).map((b) => b.kind);
    expect(shape('de')).toEqual(shape('en'));
    // The archive is the source, rendered (also in tests/legal-archive-sync.spec.ts).
    for (const f of v11.files) expect(read(f.file)).toBe(toArchiveMarkdown(byokAddendumBlocks('ZV-BYOK-1.1', f.lang)));
    for (const lang of ['en', 'de'] as const) {
      const clause4 = byokAddendumBlocks('ZV-BYOK-1.1', lang).map(blockText).find((t) => t.startsWith('4. '))!;
      expect(clause4.endsWith(CLAUSE4_NEW[lang])).toBe(true);
    }
  });
});

test.describe('once the switch is set, only ZV-BYOK-1.1 can be accepted, and it is recorded with its digest (27c no. 3)', () => {
  const g56 = claudeGeneration(true);

  test('the save accepts only the version in force; with the switch on that is 1.1, and 1.0 is no acceptance', () => {
    // `addendumAcceptanceOf` compares with BYOK_ADDENDUM_VERSION, which is the switch's version.
    expect(BYOK_ADDENDUM_VERSION).toBe(ACTIVE_CLAUDE_GENERATION.addendum);
    expect(g56.addendum).toBe('ZV-BYOK-1.1');
    if (CLAUDE_SONNET_5_6_LIVE) {
      expect(addendumAcceptanceOf({ addendum: { version: 'ZV-BYOK-1.0', language: 'de', accepted: true } })).toBeNull();
      expect(addendumAcceptanceOf({ addendum: { version: 'ZV-BYOK-1.1', language: 'en', accepted: true } })).toEqual({ version: 'ZV-BYOK-1.1', language: 'en' });
    } else {
      expect(addendumAcceptanceOf({ addendum: { version: 'ZV-BYOK-1.1', language: 'en', accepted: true } })).toBeNull();
    }
    // The route compares with the same constant; it never takes the version from anywhere else.
    expect(read('lib/byok-addendum.ts')).toContain('a.version !== BYOK_ADDENDUM_VERSION');
  });

  test('an acceptance of 1.1 is recorded with the digest of the archived 1.1 wording, per language', () => {
    for (const lang of ['en', 'de'] as const) {
      const file = archivedAddendum('ZV-BYOK-1.1')!.files.find((f) => f.lang === lang)!;
      const digest = createHash('sha256').update(read(file.file), 'utf8').digest('hex');
      expect(byokAddendumSha256('ZV-BYOK-1.1', lang)).toBe(digest);
      expect(byokAddendumSha256('ZV-BYOK-1.1', lang)).not.toBe(byokAddendumSha256('ZV-BYOK-1.0', lang));
    }
    // The proof log derives the digest from the recorded version and language, never from the request.
    expect(read('lib/firebase-admin.ts')).toContain('contentSha256: byokAddendumSha256(event.version, event.language),');
  });

  test('the confirmation mail of a 1.1 acceptance names 1.1, its digest and its version address', () => {
    for (const lang of ['en', 'de'] as const) {
      const w = acceptedWording('byok-addendum', lang, 'ZV-BYOK-1.1');
      if (CLAUDE_SONNET_5_6_LIVE) {
        expect(w).toMatchObject({ versionId: 'ZV-BYOK-1.1', sha256: byokAddendumSha256('ZV-BYOK-1.1', lang) });
      }
      expect(publishedWordingPath('byok-addendum', 'ZV-BYOK-1.1', lang)).toBe(`/terms/byok-addendum/versions/ZV-BYOK-1.1/${lang}`);
    }
  });

  test('the receipt and the AI marking name the model that answered — Sonnet 5.6 with the switch on', () => {
    const KEY = 'claude-sonnet-5-6-spec-signing-key-0000000000';
    const r = issueModelReceipt({ uid: 'u', text: 't', provider: RECEIPT_PROVIDER_ID.anthropic, modelId: g56.model, byok: true, stage: 'testing' }, KEY);
    const v = verifyModelReceipt(r, { uid: 'u', text: 't', key: KEY });
    expect(v.ok && v.receipt).toMatchObject({ provider: 'anthropic', modelId: 'claude-sonnet-5-6', byok: true });
    expect(answeredByLine({ provider: 'anthropic', modelId: g56.model, keyOwner: 'own' })).toBe('Anthropic Claude · claude-sonnet-5-6 · your own key');
    // The proxy names the model it served, which is OWN_CLAUDE_MODEL, which is the switch's model.
    expect(read('app/api/gemini/route.ts')).toContain("const servedModel = provider === 'anthropic' ? OWN_CLAUDE_MODEL : model;");
    expect(OWN_CLAUDE_MODEL).toBe(ACTIVE_CLAUDE_GENERATION.model);
  });
});

test.describe('an acceptance of another version does not carry the new model', () => {
  test('a key stored under the version in force is called; one under another version, or none, is refused with a code', () => {
    expect(addendumOutdatedRefusal(BYOK_ADDENDUM_VERSION)).toBeNull();
    expect(addendumOutdatedRefusal('ZV-BYOK-1.1', 'ZV-BYOK-1.1')).toBeNull();
    const old = addendumOutdatedRefusal('ZV-BYOK-1.0', 'ZV-BYOK-1.1')!;
    expect(old).toContain(ADDENDUM_OUTDATED_CODE);
    expect(old).toContain('ZV-BYOK-1.0');
    expect(old).toMatch(/Store your key again in Settings and accept ZV-BYOK-1\.1/);
    expect(old).toMatch(/the platform key was not used instead/);
    expect(addendumOutdatedRefusal(null, 'ZV-BYOK-1.1')).toContain('no recorded version');
    // Free text on the record is never echoed.
    expect(addendumOutdatedRefusal('<script>', 'ZV-BYOK-1.1')).not.toContain('<script>');
  });

  test('the proxy asks before a Claude call, after the provider switch and before the model is chosen', () => {
    const route = read('app/api/gemini/route.ts');
    const at = route.indexOf("const outdated = ownKey?.provider === 'anthropic' ? addendumOutdatedRefusal(ownKey.addendumVersion) : null;");
    expect(at).toBeGreaterThan(route.indexOf('const notEnabled = ownKey ? ownKeyCallRefusal(ownKey.provider) : null;'));
    expect(at).toBeLessThan(route.indexOf("const servedModel = provider === 'anthropic' ? OWN_CLAUDE_MODEL : model;"));
    expect(route).toContain('return NextResponse.json({ error: outdated, code: ADDENDUM_OUTDATED_CODE }, { status: 403 });');
    const admin = read('lib/firebase-admin.ts');
    expect(admin).toContain("const addendumVersion = typeof data.addendum?.version === 'string' ? data.addendum.version : null;");
  });
});

test.describe('the request stays one Claude Sonnet 5.6 accepts', () => {
  test('no schema we send carries a keyword structured outputs refuse', () => {
    const allowed = new Set(['type', 'properties', 'required', 'items', 'enum', 'description', 'additionalProperties', 'anyOf', 'allOf', 'oneOf', 'const']);
    const walk = (s: unknown, at: string) => {
      if (Array.isArray(s)) return s.forEach((x, i) => walk(x, `${at}[${i}]`));
      if (!s || typeof s !== 'object') return;
      for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
        if (k === 'properties') {
          for (const [p, sub] of Object.entries(v as Record<string, unknown>)) walk(sub, `${at}.${p}`);
          continue;
        }
        expect(allowed.has(k), `${at}: "${k}" (e.g. nullable) is refused with HTTP 400 by Claude Sonnet 5.6`).toBe(true);
        walk(v, `${at}.${k}`);
      }
    };
    for (const [name, schema] of Object.entries({ TRANSFORMATION_RESPONSE_SCHEMA, TESTING_RESPONSE_SCHEMA, TRANSFORMATION_FILL_SCHEMA, PLAIN_WORDING_SCHEMA })) {
      walk(claudeJsonSchema(schema), name);
    }
  });

  test('schema_enforcement_failed is an unfinished answer, named, and nothing of it is used', () => {
    const out = claudeAnswerOf({ content: [{ type: 'text', text: '{"files":' }], stop_reason: 'schema_enforcement_failed' });
    expect(out.answer.finishReason).toBe(CLAUDE_SCHEMA_ENFORCEMENT_FAILED);
    expect(modelCompletion(out.answer)).toMatchObject({ ok: false, reason: 'unfinished' });
  });

  test('a stage without a thinking level asks for high effort, not the lower default of Sonnet 5.6', () => {
    expect(CLAUDE_DEFAULT_EFFORT).toBe('high');
    const route = read('app/api/gemini/route.ts');
    expect(route).toContain('effort: claudeEffortFor(thinkingConfig) ?? CLAUDE_DEFAULT_EFFORT,');
    expect(ANTHROPIC_INFERENCE_GEO).toBe('us');
  });
});
