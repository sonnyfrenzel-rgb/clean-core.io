import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { modelProvidersSentence, ownModelKeySentence, OWN_MODEL_KEY_SENTENCE } from '../lib/model-provider-sentence';

/**
 * Roadmap 3.5.5 item (5): one sentence for the model providers on /clean-core-explained, /whitepaper, the guide FAQ
 * and /how-it-works, derived from the switch (`ANTHROPIC_OWN_KEY_OFFERED`) and the announced day, so it is true
 * before and after 23 December 2026. Server-free.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('before the announced day, with the switch off, the sentence names the day', () => {
  expect(ownModelKeySentence({ anthropicOffered: false, claudeFromIso: '2026-12-23', now: new Date('2026-11-28T12:00:00Z') })).toBe(
    'Your own model key is a Google Gemini key; a Claude key (Anthropic) can be used from 23 December 2026.',
  );
});

test('after the day, with the switch still off, it promises no date that did not hold', () => {
  const s = ownModelKeySentence({ anthropicOffered: false, claudeFromIso: '2026-12-23', now: new Date('2026-12-23T08:00:00Z') });
  expect(s).not.toContain('December');
  expect(s).toContain('once it has passed acceptance');
});

test('with the switch on, both keys are offered, whatever the day', () => {
  expect(ownModelKeySentence({ anthropicOffered: true, now: new Date('2026-11-28T12:00:00Z') })).toBe(
    'Your own model key can be a Google Gemini key or a Claude key (Anthropic).',
  );
  expect(modelProvidersSentence({ anthropicOffered: true })).toMatch(/^The language model is Google Gemini on the platform key\. /);
});

test('the four pages read the sentence instead of naming only a Gemini key', () => {
  for (const file of ['lib/clean-core-capabilities.ts', 'lib/whitepaper.ts', 'lib/clean-core-guide.ts', 'app/(app)/how-it-works/page.tsx']) {
    const src = read(file);
    expect(src, file).toMatch(/(?:MODEL_PROVIDERS|OWN_MODEL_KEY)_SENTENCE/);
    expect(src, file).not.toMatch(/your own Gemini (?:API )?key/);
  }
  expect(read('app/(app)/how-it-works/page.tsx')).not.toContain('Language model (Google Gemini)');
  expect(OWN_MODEL_KEY_SENTENCE).toMatch(/^Your own model key /);
});
