import type { Metadata } from 'next';
import Link from 'next/link';
import { withTwitterCard } from '@/lib/page-metadata';
import { getCatalogStats, getMergedCatalogVersion } from '@/lib/abap/catalog-service';
import { catalogFreshness } from '@/lib/catalog-check';
import { getCatalogSearchIndex, getMappedCatalogObjectNames, CATALOG_LETTERS, getModuleAreas } from '@/lib/abap/catalog-index';
import CatalogSearch from '@/components/catalog/CatalogSearch';
import CatalogAttribution from '@/components/catalog/CatalogAttribution';
import { publicButton } from '@/components/landing/public-button';
import { CATALOG_CARD, CATALOG_EYEBROW, CATALOG_LABEL, CATALOG_TITLE } from '@/components/catalog/catalog-style';

const BASE = process.env.NEXT_PUBLIC_APP_URL || 'https://clean-core.io';

// This is one of the highest-traffic pages on the site (1,491 impressions in the
// six months to 2026-09-15, per tests/seo-surface-guard.spec.ts) and, until
// roadmap 0.2, the one public page still missing its own `openGraph` — a share
// of this URL showed the generic domain-level card from app/layout.tsx instead
// of introducing the catalog itself, exactly the defect `withTwitterCard`'s own
// comment describes for the pages it already covers.
export const metadata: Metadata = withTwitterCard({
  title: 'SAP Cloudification Repository Viewer | Clean-Core.io',
  description:
    'Independent viewer of SAP\'s Cloudification Repository: an object\'s released successor, if any, and its clean core level A–D. SAP has its own viewer too.',
  alternates: { canonical: `${BASE}/catalog` },
  openGraph: {
    title: 'SAP Object Catalog — Cloudification Repository Viewer',
    description:
      'Look up an SAP standard object in the catalog: its Clean Core readiness and its released S/4HANA API successor.',
    url: `${BASE}/catalog`,
    type: 'website',
  },
});

export default function CatalogIndexPage() {
  const stats = getCatalogStats();
  const names = getCatalogSearchIndex();
  const areas = getModuleAreas();
  // Roadmap 3.5.5 item (4): pages exist for the objects with a released successor (indexed) and for those SAP
  // lists with no released path (noindex) — not for every classified object. Every count below names its base.
  const withSuccessor = getMappedCatalogObjectNames().length;

  return (
    <main className="max-w-4xl mx-auto px-6 py-16">
      <p className={`${CATALOG_EYEBROW} mb-4`}>
        SAP Clean Core Reference
      </p>
      <h1 className={`${CATALOG_TITLE} text-4xl md:text-5xl mb-4`}>
        SAP Object Catalog
      </h1>
      <p className="text-lg text-cc-ink-muted leading-relaxed mb-2">
        Look up an SAP standard object in this catalog to see its Clean Core readiness and its
        released S/4HANA API successor. A factual reference for architects planning custom-code modernization —{' '}
        <span className="font-semibold text-cc-ink">
          what has a released successor, what needs an architect, and what has no clean path at all.
        </span>
      </p>
      {stats.classifiedObjects > 0 && (
        <p className="text-sm text-cc-ink-muted mb-2">
          {stats.classifiedObjects.toLocaleString('en-US')} classified SAP objects ·{' '}
          {stats.mappedWithSuccessor.toLocaleString('en-US')} with a released successor · from the SAP
          Cloudification Repository. {catalogFreshness(stats.syncDate)}
        </p>
      )}
      <p className="text-sm text-cc-ink-muted mb-8">
        An independent viewer: SAP publishes its own{' '}
        <a
          href="https://sap.github.io/abap-atc-cr-cv-s4hc/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-cc-ink underline underline-offset-4 hover:text-cc-brand-strong"
        >
          Cloudification Repository viewer
        </a>
        . This catalog adds the clean core level A–D, curated mappings, marked as such, and a page for each object
        with a released successor or a known lack of one — {names.length.toLocaleString('en-US')} pages, of which
        the {withSuccessor.toLocaleString('en-US')} with a successor are open to search engines.
      </p>

      <div className="mb-12">
        <CatalogSearch names={names} />
      </div>

      <h2 className={`${CATALOG_LABEL} mb-4`}>
        Browse by SAP area
      </h2>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-12">
        {areas.map((a) => (
          <li key={a.code} className="rounded-2xl bg-cc-surface">
            <Link
              href={`/catalog/module/${a.code.toLowerCase()}`}
              className="group flex h-full items-start gap-3 p-4 rounded-2xl border border-cc-line hover:border-cc-field-border transition-colors"
            >
              <span className="shrink-0 inline-flex items-center justify-center min-w-[3rem] h-8 px-2 rounded-cc-row bg-cc-surface-muted border border-cc-line font-cc-mono font-bold text-sm text-cc-ink">
                {a.code}
              </span>
              <span className="min-w-0">
                <span className="block font-bold text-sm text-cc-ink underline-offset-4 group-hover:underline">
                  {a.name}
                </span>
                <span className="block text-xs text-cc-ink-muted">
                  {a.objectCount} of the {withSuccessor.toLocaleString('en-US')} objects with a successor
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <h2 className={`${CATALOG_LABEL} mb-4`}>
        Browse A–Z
      </h2>
      <div className="flex flex-wrap gap-2 mb-12">
        {CATALOG_LETTERS.map((l) => (
          <Link key={l} href={`/catalog/browse/${l.toLowerCase()}`} className={`${publicButton('ghost', 'sm')} min-w-11`}>
            {l === '0' ? '0-9' : l}
          </Link>
        ))}
      </div>

      <div className={`${CATALOG_CARD} p-6`}>
        <h2 className="text-lg font-extrabold text-cc-ink mb-2">Analyze your own Z program</h2>
        <p className="text-sm text-cc-ink-muted leading-relaxed mb-4">
          This catalog answers the object-level question. To see how your actual ABAP maps against it —
          per object, with evidence — run a free analysis.
        </p>
        <Link href="/" className={publicButton('primary', 'sm')}>
          Analyze free at clean-core.io
        </Link>
      </div>

      <CatalogAttribution />
    </main>
  );
}
