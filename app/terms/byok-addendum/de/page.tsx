import type { Metadata } from 'next';
import { withTwitterCard } from '@/lib/page-metadata';
import ByokAddendumPage from '@/components/legal/ByokAddendumPage';
import { BYOK_ADDENDUM_VERSION } from '@/lib/byok-addendum';

/** The Additional Agreement on Own Model Keys (the version in force, `BYOK_ADDENDUM_VERSION`), German version. Words: `lib/legal/texts/byok-addendum.de.ts`. */

export const metadata: Metadata = withTwitterCard({
  title: 'Zusatzvereinbarung zu eigenen Modellschlüsseln | Clean-Core.io',
  description:
    `Die Zusatzvereinbarung zu eigenen Modellschlüsseln (${BYOK_ADDENDUM_VERSION}) für einen eigenen Anthropic-Schlüssel bei Clean-Core.io: Empfänger, Übermittlung, Modell, Kosten und Beendigung.`,
  alternates: {
    canonical: 'https://clean-core.io/terms/byok-addendum/de',
    languages: {
      de: 'https://clean-core.io/terms/byok-addendum/de',
      en: 'https://clean-core.io/terms/byok-addendum',
    },
  },
  openGraph: {
    title: 'Zusatzvereinbarung zu eigenen Modellschlüsseln | Clean-Core.io',
    description: `${BYOK_ADDENDUM_VERSION} — die Vereinbarung, die Sie beim Hinterlegen eines eigenen Anthropic-Schlüssels annehmen.`,
    url: 'https://clean-core.io/terms/byok-addendum/de',
    type: 'website',
  },
});

export default function ByokAddendumDePage() {
  return <ByokAddendumPage lang="de" />;
}
