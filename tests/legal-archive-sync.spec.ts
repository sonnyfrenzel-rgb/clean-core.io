import { test, expect } from './helpers/test';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { TERMS_VERSION } from '../lib/constants';
import { archivedTerms } from '../lib/terms-versions';
import { ARCHIVED_BYOK_ADDENDUM_VERSIONS, archivedAddendum } from '../lib/legal/byok-addendum-versions';
import { BYOK_ADDENDUM_ID, BYOK_ADDENDUM_SOURCES, LEGAL_DOCUMENTS, byokAddendumBlocks, legalDocumentBlocks } from '../lib/legal/documents';
import { CLAUDE_GENERATIONS } from '../lib/claude-model-switch';
import { toArchiveMarkdown, tokensIn } from '../lib/legal/markup';
import { OPEN_VALUES, renderOpenValue } from '../lib/legal/open-values';
import { TRUST_EN, TRUST_INTRO_EN } from '../lib/legal/texts/trust.en';
import { allConsentStrings } from '../lib/legal/consent-texts';

/**
 * The legal texts of Fassung 1.1 (3.0.21) come from one source each, and the
 * archive, the page and the open-value register have to agree with it.
 *
 * Green now, and has to stay green: unlike `legal-texts-release-gate.spec.ts`
 * nothing here waits for the owner. It fails when
 *   - an archived file (the wording a consent record hashes) no longer is the
 *     source as rendered — the archive script was not run after an edit;
 *   - a draft marker of the lawyer's working copy reached a source ("[Ä…]",
 *     "[PLATZHALTER …]", "[Variante …]", "⚠", "Anwalt") — those are resolved
 *     before a text is committed, not by the owner;
 *   - a token names no open value, or an open value is asked that no text uses;
 *   - the German and the English version of a document differ in structure;
 *   - a text points to a clean-core.io address that is no page.
 */

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.resolve(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const SOURCES: Array<{ name: string; text: string }> = [
  ...LEGAL_DOCUMENTS.map((d) => ({ name: `${d.id}.${d.lang}`, text: d.source })),
  // A version of the Additional Agreement prepared behind the Claude model switch is checked before it is in force.
  ...Object.entries(BYOK_ADDENDUM_SOURCES)
    .filter(([id]) => id !== BYOK_ADDENDUM_ID)
    .flatMap(([id, s]) => [{ name: `byok-addendum ${id}.en`, text: s.en }, { name: `byok-addendum ${id}.de`, text: s.de }]),
  { name: 'trust.en', text: TRUST_EN },
  { name: 'trust-intro.en', text: TRUST_INTRO_EN },
  ...allConsentStrings().flatMap((c) => [
    { name: `consent ${c.path} (de)`, text: c.text.de },
    { name: `consent ${c.path} (en)`, text: c.text.en },
  ]),
];

const DRAFT_MARKERS = ['[Ä', 'PLATZHALTER', 'PLACEHOLDER', '[Variante', '⚠', 'Anwalt', 'ANWALT', 'Empf. Nr.'];

test.describe('the sources carry no draft markers', () => {
  for (const s of SOURCES) {
    test(s.name, () => {
      for (const marker of DRAFT_MARKERS) {
        expect(s.text.includes(marker), `${s.name} still contains "${marker}" from the working draft`).toBe(false);
      }
    });
  }
});

test.describe('the archive is the source, rendered', () => {
  test('Terms of Service in force, English', () => {
    const entry = archivedTerms(TERMS_VERSION);
    expect(entry, `${TERMS_VERSION} is not archived`).toBeTruthy();
    expect(
      read(entry!.file),
      `${entry!.file} is not what lib/legal/texts/terms.en.ts renders — run scripts/legal/archive-terms.ts (before publication only)`,
    ).toBe(toArchiveMarkdown(legalDocumentBlocks('terms', 'en')));
  });

  test('Terms of Service in force, German', () => {
    const de = archivedTerms(TERMS_VERSION)?.translations?.find((t) => t.lang === 'de');
    expect(de, `${TERMS_VERSION} has no archived German version`).toBeTruthy();
    expect(read(de!.file), `${de!.file} is not what lib/legal/texts/terms.de.ts renders`).toBe(
      toArchiveMarkdown(legalDocumentBlocks('terms', 'de')),
    );
  });

  test('the Additional Agreement in force, both languages', () => {
    const entry = archivedAddendum(BYOK_ADDENDUM_ID);
    expect(entry, `${BYOK_ADDENDUM_ID} is not archived`).toBeTruthy();
    for (const lang of ['en', 'de'] as const) {
      const file = entry!.files.find((f) => f.lang === lang);
      expect(file, `${BYOK_ADDENDUM_ID} has no ${lang} file`).toBeTruthy();
      expect(read(file!.file), `${file!.file} is not what the source renders`).toBe(
        toArchiveMarkdown(legalDocumentBlocks('byok-addendum', lang)),
      );
    }
  });

  test('the effective dates in the archive index are the release date the texts render', () => {
    const entry = archivedTerms(TERMS_VERSION)!;
    expect(entry.effectiveOn).toBe(renderOpenValue('releaseDate', 'en'));
    expect(entry.translations?.find((t) => t.lang === 'de')?.effectiveOn).toBe(renderOpenValue('releaseDate', 'de'));
    // ZV-BYOK-1.0 took effect with the legal texts (open value `releaseDate`).
    expect(archivedAddendum('ZV-BYOK-1.0')!.effectiveOn).toEqual({ en: renderOpenValue('releaseDate', 'en'), de: renderOpenValue('releaseDate', 'de') });
    // Every version's date in the index is the one the Claude model switch names for it.
    for (const g of Object.values(CLAUDE_GENERATIONS)) {
      expect(archivedAddendum(g.addendum)!.effectiveOn, g.addendum).toEqual({ en: g.effectiveOn.en, de: g.effectiveOn.de });
    }
  });

  // 23.12.2026: ZV-BYOK-1.1 is archived before it is in force (behind CLAUDE_SONNET_5_6_LIVE). Its source names
  // the model and the date in its own words, so it renders the same whatever the switch says, and the archive has
  // to be that rendering in both positions. ZV-BYOK-1.0 renders the model through `claudeModelId`, which follows
  // the switch, so it is compared while it is in force (the test above).
  test('a version prepared behind the Claude model switch is its own source, rendered', () => {
    for (const [id, sources] of Object.entries(BYOK_ADDENDUM_SOURCES)) {
      if (id !== BYOK_ADDENDUM_ID && (tokensIn(sources.en).includes('claudeModelId') || tokensIn(sources.de).includes('claudeModelId'))) continue;
      const entry = archivedAddendum(id);
      expect(entry, `${id} has a source but is not archived`).toBeTruthy();
      for (const lang of ['en', 'de'] as const) {
        const file = entry!.files.find((f) => f.lang === lang)!;
        expect(read(file.file), `${file.file} is not what its source renders — run scripts/legal/archive-terms.ts --addendum ${id}`).toBe(
          toArchiveMarkdown(byokAddendumBlocks(id, lang)),
        );
      }
    }
    expect(tokensIn(BYOK_ADDENDUM_SOURCES['ZV-BYOK-1.1'].de)).not.toContain('claudeModelId');
    expect(tokensIn(BYOK_ADDENDUM_SOURCES['ZV-BYOK-1.1'].en)).not.toContain('claudeModelId');
  });

  test('the addendum archive directory holds exactly the listed files', () => {
    const listed = ARCHIVED_BYOK_ADDENDUM_VERSIONS.flatMap((v) => v.files.map((f) => f.file)).sort();
    const onDisk = fs
      .readdirSync(path.resolve(ROOT, 'docs/byok-addendum'))
      .map((n) => `docs/byok-addendum/${n}`)
      .sort();
    expect(onDisk).toEqual(listed);
  });
});

test.describe('tokens and open values agree', () => {
  const used = new Set(SOURCES.flatMap((s) => tokensIn(s.text)));

  test('every token names an open value', () => {
    const known = new Set(OPEN_VALUES.map((v) => v.key));
    for (const key of used) expect(known.has(key), `{{${key}}} is used but not defined in lib/legal/open-values.ts`).toBe(true);
  });

  test('every open value is used by a text', () => {
    for (const v of OPEN_VALUES) expect(used.has(v.key), `${v.key} is asked but no text uses it`).toBe(true);
  });

  test('a fact is never pre-filled unless the owner confirmed it', () => {
    for (const v of OPEN_VALUES) {
      // A fact entered on the owner's instruction names where it was read (enteredFrom) and stays unconfirmed until he checks it.
      if (v.isFact && v.value && v.key !== 'claudeModelId' && !v.enteredFrom?.trim()) {
        expect(v.ownerConfirmed, `${v.key} is a fact with a value nobody confirmed`).toBe(true);
      }
    }
  });

  test('a check renders nothing; an unfilled value renders a visible marker', () => {
    for (const v of OPEN_VALUES) {
      for (const lang of ['de', 'en'] as const) {
        const out = renderOpenValue(v.key, lang);
        if (v.kind === 'check') expect(out).toBe('');
        else if (!v.value) expect(out).toMatch(lang === 'de' ? /^\[offen: / : /^\[open: /);
        else expect(out).toBe(v.value[lang]);
      }
    }
  });
});

test.describe('the German and the English version have the same structure', () => {
  for (const id of ['privacy', 'terms', 'byok-addendum', 'report'] as const) {
    test(id, () => {
      const shape = (lang: 'de' | 'en') =>
        legalDocumentBlocks(id, lang)
          .filter((b) => b.kind === 'heading')
          .map((b) => (b.kind === 'heading' ? `${b.level}:${b.id ?? ''}:${b.text.split(' ')[0]}` : ''));
      const de = shape('de').map((s) => s.replace(/:[^:]*$/, ''));
      const en = shape('en').map((s) => s.replace(/:[^:]*$/, ''));
      expect(de).toEqual(en);
      const count = (lang: 'de' | 'en') => legalDocumentBlocks(id, lang).length;
      expect(count('de'), `${id}: the German version has a different number of blocks`).toBe(count('en'));
    });
  }
});

test('every clean-core.io address a text names is a page', () => {
  const pageFor = (route: string) => {
    const dir = route === '' ? 'app' : `app${route}`;
    return ['page.tsx', 'route.ts'].some((f) => fs.existsSync(path.resolve(ROOT, dir, f))) ||
      fs.existsSync(path.resolve(ROOT, `app/(app)${route}/page.tsx`));
  };
  const all = SOURCES.map((s) => s.text).join('\n');
  // A dot inside the path belongs to it: the change note names /datenschutz/versions/1.1, not /datenschutz/versions/1.
  for (const m of all.matchAll(/(?<![\w./@-])clean-core\.io(\/[a-z0-9/.-]*[a-z0-9])/g)) {
    expect(pageFor(m[1]), `the texts name clean-core.io${m[1]}, which is no page`).toBe(true);
  }
});

test('every clean-core.io address a text names links to that whole address, its dotted version included', async () => {
  test.setTimeout(120 * 1000);
  // The renderer's own autolink, not a copy of its pattern: the component is bundled and rendered as the page renders it.
  const out = path.resolve(ROOT, 'tmp', 'legal-archive-sync-spec', String(process.pid));
  fs.mkdirSync(out, { recursive: true });
  await build({
    entryPoints: [path.resolve(ROOT, 'components', 'legal', 'LegalDocument.tsx')],
    outfile: path.join(out, 'LegalDocument.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'next'],
    alias: { '@': ROOT },
    logLevel: 'silent',
  });
  const { LegalInline } = require(path.join(out, 'LegalDocument.cjs')) as { LegalInline: (props: { text: string }) => React.ReactElement };
  const all = SOURCES.map((s) => s.text).join('\n');
  const addresses = [...new Set([...all.matchAll(/(?<![\w./@-])clean-core\.io(\/[a-z0-9/.-]*[a-z0-9])/g)].map((m) => m[1]))];
  expect(addresses, 'the texts name a versioned privacy address').toContainEqual(expect.stringMatching(/^\/datenschutz\/versions\/\d+\.\d+$/));
  for (const route of addresses) {
    // As a sentence ends on it: the full stop is not part of the link, the dot inside the version is.
    const html = renderToStaticMarkup(React.createElement(LegalInline, { text: `See clean-core.io${route}.` }));
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs, `clean-core.io${route}`).toEqual([route]);
  }
});
