import { jsonLdHtml } from '@/lib/json-ld';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileCode2, GitMerge, AlertTriangle, Fingerprint } from 'lucide-react';
import { withTwitterCard } from '@/lib/page-metadata';
import { APP_VERSION, APP_RELEASE_DATE, APP_RELEASE_DATE_ISO } from '@/lib/version';
import QuickAnswer from '@/components/QuickAnswer';
import {
  getLevelDerivationCensus,
  getCatalogStats,
  getLevelRuleVersion,
  levelRuleFor,
  type LevelRuleArtifact,
} from '@/lib/abap/catalog-service';
import type { CloudReadinessGrade } from '@/lib/abap/abcd-classification';
import CcTable from '@/components/cc/Table';
import { catalogFreshness } from '@/lib/catalog-check';
import { CcCleanCoreLevel } from '@/components/cc/Identifier';
import { CATALOG_CARD, CATALOG_EYEBROW, CATALOG_H2, CATALOG_TITLE } from '@/components/catalog/catalog-style';

/**
 * How the A–D level is derived — the rule, published.
 *
 * This page exists because of a measurable failure, not a documentation wish. In
 * September 2026 two independent code reviews of this repository read the
 * derivation and both filed the same priority-zero defect: SAP's classification
 * file lists CL_BCS and twenty-one others as `classicAPI` while the site grades
 * them D. Both concluded the release state was wrongly overruling the
 * classification. Both were wrong, and the reasoning that shows why lived in a
 * source comment neither of them opened.
 *
 * A rule that two careful readers get backwards is not a documentation problem
 * downstream of the product; it is the product. So the precedence is published
 * here in the order the code checks it, with the counts computed from the
 * artifacts at build time rather than typed in, and with the contested case
 * worked through instead of asserted.
 *
 * Every number on this page comes from getLevelDerivationCensus(). If a catalog
 * sync changes the data, the page changes with it — nothing here can go stale
 * quietly.
 */

const CANONICAL = 'https://clean-core.io/method/levels';

export const metadata: Metadata = withTwitterCard({
  title: 'How the Clean Core A–D Level Is Derived | Clean-Core.io',
  description:
    'The exact rule that turns SAP\'s two Cloudification Repository files into a clean core level A–D: precedence, counts, disagreements, rule version.',
  alternates: { canonical: CANONICAL },
  openGraph: {
    title: 'How the Clean Core A–D Level Is Derived | Clean-Core.io',
    description:
      'SAP publishes two files that answer different questions. This is the precedence rule that merges them into one level, with the counts and the contested cases.',
    url: CANONICAL,
    type: 'article',
  },
});

/** Human wording for a state pairing, used in the census table. */
function describe(release: string | null, classification: string | null): string {
  if (release && classification) return `${release} + ${classification}`;
  return release ?? classification ?? 'listed in neither file';
}

export default function LevelDerivationPage() {
  // Server component: reads the generated artifacts directly, no client payload.
  const census = getLevelDerivationCensus();
  const stats = getCatalogStats();
  // Measured, never typed: the fingerprint is a hash of the rule's own decision
  // table and the shas are the ones SAP served. tests/level-rule-page-guard
  // fails if any of it appears as a literal in this file.
  const ruleVersion = getLevelRuleVersion();
  // Which edition of the rule is live (`levelRuleFor`, `ENGINE_READS_358_FROM`): the page publishes the rule the
  // release answers with, and switches with it — owner decisions of 13.12.2026.
  const rule358 = Boolean(levelRuleFor().rule358);
  const rules = rule358 ? RULES_358 : RULES;
  const useRules = rule358 ? USE_RULES_358 : USE_RULES;

  const contested = census.combinations.filter(
    (c) => c.releaseState && c.classificationState && c.grade !== 'A',
  );
  const contestedTotal = contested.reduce((sum, c) => sum + c.objects, 0);
  // Counted, not `contestedTotal - 1`. The prose says "21 of the 22 carry a
  // successor" and that has to stay a measurement, or the next catalog sync
  // turns it into a confident falsehood.
  const contestedWithSuccessor = contested.reduce((sum, c) => sum + c.withSuccessor, 0);
  const contestedWithout = contestedTotal - contestedWithSuccessor;

  const schemaJson = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: 'How the Clean Core A–D level is derived',
    description:
      'The precedence rule that merges SAP\'s object release information and classic API classification into a single clean core level.',
    url: CANONICAL,
    // ISO 8601, as schema.org expects; the page prints the readable date.
    dateModified: APP_RELEASE_DATE_ISO,
    // The rule version, so a machine that cites a level can cite the rule that
    // produced it. Read from the same source the page prints, never a literal.
    version: ruleVersion.version,
    isPartOf: { '@type': 'WebSite', name: 'Clean-Core.io', url: 'https://clean-core.io' },
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-12 motion-safe:animate-in fade-in duration-300 text-cc-ink font-sans">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(schemaJson) }} />

      <div>
        <Link
          href="/sap-clean-core-object-classification"
          className="inline-flex items-center gap-2 text-sm font-bold text-cc-ink-muted hover:text-cc-ink transition-colors"
        >
          <ArrowLeft size={16} aria-hidden="true" /> Clean core levels A–D
        </Link>
      </div>

      <header className="space-y-4">
        <span className={CATALOG_EYEBROW}>
          Method
        </span>
        <h1 className={`${CATALOG_TITLE} text-4xl sm:text-5xl`}>
          How the A–D level is derived
        </h1>
        <p className="text-lg text-cc-ink-muted leading-relaxed max-w-3xl">
          SAP publishes two files that answer two different questions. The level is a merge of
          both, and the order the merge happens in decides the answer for{' '}
          <span className="font-bold text-cc-ink">{contestedTotal} objects</span> where the two
          files disagree. That order is written out here, in the sequence the code checks it, with
          every count taken from the catalog rather than typed in.
        </p>

        <div className="rounded-2xl border border-cc-line bg-cc-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-cc-ink-muted">
            <Fingerprint size={16} aria-hidden="true" />
            <span className="cc-text-label">
              The version of the rule you are reading
            </span>
          </div>
          <p data-level-rule-version className="font-mono text-sm font-bold text-cc-ink break-all">
            {ruleVersion.version}
          </p>
          <p className="text-sm text-cc-ink-muted leading-relaxed max-w-3xl">
            The first part is the rule, the two after it are the data. The fingerprint is a hash over
            every one of the {ruleVersion.decisions} inputs this derivation can tell apart and the
            level it returns for each, so changing one branch of the table below changes this string
            — and reordering branches without changing an answer does not. The pairs that follow are
            SAP&rsquo;s own files, each named by the release we synced and the first eight characters
            of the checksum of the bytes SAP served. Quote the whole line when you quote a level.
          </p>
        </div>
      </header>

      <QuickAnswer
        question="Which file wins when SAP's two catalogs disagree?"
        answer={`${rule358
          ? 'Released wins outright. Beside notToBeReleased, the classification file decides, as SAP’s own clean core check asks it first: a classic API is level B, with the ABAP Cloud successor shown beside it.'
          : 'The release file. If SAP will not release an object for ABAP Cloud but has named a successor for it, the level is not B — level B means “acceptable where no level A path exists”, and a named successor is that path.'} Of the ${contestedTotal} objects in this position, ${contestedWithSuccessor} carry a named successor, including CL_BCS and CL_HTTP_CLIENT.`}
      />

      {/* ---------------------------------------------------------------- */}
      <section className="space-y-5">
        <h2 className={CATALOG_H2}>The two files</h2>
        <p className="text-cc-ink-muted leading-relaxed max-w-3xl">
          Both come from SAP&rsquo;s{' '}
          <a
            href="https://github.com/SAP/abap-atc-cr-cv-s4hc"
            className="font-semibold text-cc-ink underline underline-offset-2 hover:text-cc-ink-muted"
            target="_blank"
            rel="noopener noreferrer"
          >
            Cloudification Repository
          </a>
          . They are near-disjoint: {census.inBoth.toLocaleString('en-US')} of{' '}
          {census.totalObjects.toLocaleString('en-US')} objects appear in both, so the second file
          is additional coverage rather than a second opinion on the first.
        </p>

        <div className="grid md:grid-cols-2 gap-4">
          <div className={`${CATALOG_CARD} p-5`}>
            <div className="flex items-center gap-2 text-cc-ink-muted">
              <FileCode2 size={16} aria-hidden="true" />
              <span className="font-mono text-xs font-bold">objectReleaseInfo</span>
            </div>
            <p className="mt-2 font-bold text-cc-ink">Can ABAP Cloud use this object?</p>
            <p className="mt-1 text-sm text-cc-ink-muted leading-relaxed">
              States <span className="font-mono text-xs">released</span>,{' '}
              <span className="font-mono text-xs">deprecated</span> and{' '}
              <span className="font-mono text-xs">notToBeReleased</span>, and the successors SAP
              names for the objects it is retiring.
            </p>
            <p className="mt-3 text-2xl font-extrabold text-cc-ink tabular-nums">
              {(census.releaseFileOnly + census.inBoth).toLocaleString('en-US')}
            </p>
            <p className="cc-text-label text-cc-ink-muted">objects</p>
            <Provenance artifact={ruleVersion.artifacts[0]} />
          </div>

          <div className={`${CATALOG_CARD} p-5`}>
            <div className="flex items-center gap-2 text-cc-ink-muted">
              <FileCode2 size={16} aria-hidden="true" />
              <span className="font-mono text-xs font-bold">objectClassifications_SAP</span>
            </div>
            <p className="mt-2 font-bold text-cc-ink">What does classic ABAP using it count as?</p>
            <p className="mt-1 text-sm text-cc-ink-muted leading-relaxed">
              States <span className="font-mono text-xs">classicAPI</span> and{' '}
              <span className="font-mono text-xs">noAPI</span> — whether SAP considers the object
              fair game for classic extensions, or not for customer use at all.
            </p>
            <p className="mt-3 text-2xl font-extrabold text-cc-ink tabular-nums">
              {(census.classificationFileOnly + census.inBoth).toLocaleString('en-US')}
            </p>
            <p className="cc-text-label text-cc-ink-muted">objects</p>
            <Provenance artifact={ruleVersion.artifacts[1]} />
          </div>
        </div>
        <p className="text-xs text-cc-ink-muted">
          Synced from the repository. {catalogFreshness(stats.syncDate)} Those two
          checksums are the ones shortened into the rule version at the top of this page, so a level
          quoted with its version can be traced back to the exact bytes it was derived from.
        </p>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="space-y-5">
        <h2 className={CATALOG_H2}>
          The rule, in the order it is checked
        </h2>
        <p className="text-cc-ink-muted leading-relaxed max-w-3xl">
          Each row is one branch. The first one that matches decides, so a row only sees the
          objects the rows above it did not claim — which is what makes the order a decision rather
          than a formatting choice.
        </p>

        <div className={`${CATALOG_CARD} px-2 pt-3 pb-1`}>
          <CcTable
            caption="The rule, in the order it is checked"
            columns={[
              { key: 'n', label: '#', width: '48px' },
              { key: 'state', label: 'SAP state' },
              { key: 'level', label: 'Level' },
              { key: 'why', label: 'Why' },
            ]}
            // Every cell carries a key: these rows are built in a server
            // component, and React checks elements that arrive inside an
            // array for keys when the client table renders them.
            rows={rules.map((rule, i) => ({
              key: rule.state,
              cells: {
                n: <span key="n" className="font-cc-mono text-xs text-cc-ink-muted tabular-nums">{i + 1}</span>,
                state: <span key="state" className="font-cc-mono text-xs font-bold text-cc-ink sm:whitespace-nowrap">{rule.state}</span>,
                level: <Level key="level" grade={rule.grade} />,
                why: <span key="why" className="text-cc-ink-muted leading-relaxed">{rule.why}</span>,
              },
            }))}
          />
        </div>

        <p className="text-sm text-cc-ink-muted leading-relaxed max-w-3xl">
          A customer object (Z*, Y*) carries no SAP classification at all, and neither does a
          namespaced object SAP does not list — those fall through to the engine&rsquo;s own
          evidence and are labelled as estimated rather than looked up, with the one exception
          below.
        </p>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="space-y-5">
        <h2 className={CATALOG_H2}>
          When the code&rsquo;s access changes the level
        </h2>
        <p className="text-cc-ink-muted leading-relaxed max-w-3xl">
          The table above grades an object by its name. An analysis also knows what the code does
          with a table — reads it, writes to it, or depends on its type without touching a row —
          and in the cases below that decides the level it shows. Everywhere else the access
          changes nothing, and the object keeps the level above. Where a row moves the level, the
          object&rsquo;s own level is still shown beside it. These rows are part of the rule
          version at the top of this page.
        </p>

        <div className={`${CATALOG_CARD} px-2 pt-3 pb-1`}>
          <CcTable
            caption="When the code's access changes the level"
            columns={[
              { key: 'use', label: 'Object and access' },
              { key: 'level', label: 'Level' },
              { key: 'why', label: 'Why' },
            ]}
            rows={useRules.map((rule) => ({
              key: rule.use,
              cells: {
                use: <span key="use" className="font-cc-mono text-xs font-bold text-cc-ink">{rule.use}</span>,
                level: <Level key="level" grade={rule.grade} />,
                why: <span key="why" className="text-cc-ink-muted leading-relaxed">{rule.why}</span>,
              },
            }))}
          />
        </div>

        <p className="text-sm text-cc-ink-muted leading-relaxed max-w-3xl">
          Each level belongs to one object and one access. There is no level here for a program as a
          whole: a report that only reads released views still runs as classic ABAP.
          {rule358 && (
            <>
              {' '}SAP decides level A by the ABAP language version, not by the objects used: code written in
              classic ABAP is at most level B, however clean its objects are (SAP Note 3761018). Where the
              analysis shows the level of a step, it says so.
            </>
          )}
        </p>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="space-y-5">
        <h2 className={CATALOG_H2}>
          What that produces, counted
        </h2>
        <p className="text-cc-ink-muted leading-relaxed max-w-3xl">
          Every pairing that occurs in the data, with the level it produces. Computed from the
          artifacts when this page was built — not maintained by hand.
        </p>

        <div className={`${CATALOG_CARD} px-2 pt-3 pb-1`}>
          <CcTable
            caption="What that produces, counted"
            columns={[
              { key: 'pairing', label: 'Pairing' },
              { key: 'level', label: 'Level' },
              { key: 'objects', label: 'Objects', numeric: true },
            ]}
            rows={census.combinations.map((c) => {
              const disputed = Boolean(c.releaseState && c.classificationState && c.grade !== 'A');
              return {
                key: `${c.releaseState}-${c.classificationState}-${c.grade}`,
                cells: {
                  pairing: (
                    <span key="pairing" className="font-cc-mono text-xs text-cc-ink">
                      {describe(c.releaseState, c.classificationState)}
                      {disputed && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-[4px] border border-cc-warning-line bg-cc-warning-bg px-2 align-middle font-sans text-xs font-semibold leading-[18px] text-cc-warning">
                          <GitMerge size={12} aria-hidden="true" /> files disagree
                        </span>
                      )}
                    </span>
                  ),
                  level: <Level key="level" grade={c.grade} />,
                  objects: <span key="objects" className="font-bold">{c.objects.toLocaleString('en-US')}</span>,
                },
              };
            })}
          />
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="space-y-5">
        <div className="rounded-2xl border border-cc-warning-border bg-cc-warning-bg p-6">
          <div className="flex items-center gap-2 text-cc-warning">
            <AlertTriangle size={18} aria-hidden="true" />
            <h2 className="text-xl font-extrabold tracking-[-0.02em]">
              The {contestedTotal} objects that look like a bug
            </h2>
          </div>

          <p className="mt-3 text-cc-ink leading-relaxed">
            Take <span className="font-mono font-bold">CL_BCS</span>, the classic class for sending
            mail. The classification file calls it <span className="font-mono">classicAPI</span> —
            an API classic ABAP may use, which on its own is level B. The release file calls it{' '}
            <span className="font-mono">notToBeReleased</span> and names{' '}
            <span className="font-mono font-bold">CL_BCS_MAIL_MESSAGE</span> as its successor. We
            publish {rule358 ? 'B, with the successor beside it' : 'D'}.
          </p>

          {rule358 ? (
            <p className="mt-3 text-cc-ink leading-relaxed">
              Until release 3.5.8 we published D here: level B means &ldquo;acceptable where no level A
              path exists&rdquo;, and a named successor is that path. SAP&rsquo;s own clean core skills
              settled it the other way. SAP&rsquo;s check asks the classification file first and reports a
              classic API as information, which is level B; SAP&rsquo;s rendition of Note 3578329 keeps D for
              technologies SAP does not recommend and counts internal objects not classified as classic
              API as C. So the classification decides beside{' '}
              <span className="font-mono">notToBeReleased</span>, and the successor is shown next to the
              letter rather than folded into it. Of the {contestedTotal} objects in this position,{' '}
              {contestedWithSuccessor} carry an explicit successor
              {contestedWithout === 1 ? ' and one does not' : contestedWithout > 1 ? ` and ${contestedWithout} do not` : ''}.
            </p>
          ) : (
          <p className="mt-3 text-cc-ink leading-relaxed">
            That reads as the release state wrongly overruling SAP&rsquo;s own classification, and
            it is the reading two independent code reviews of this project arrived at in September
            2026. The answer is in what level B means:{' '}
            <span className="font-bold">acceptable where no level A path exists</span>. Where SAP
            has named a successor, a level A path does exist, and calling the old object
            &ldquo;SAP-recommended&rdquo; would tell you to keep writing against something SAP has
            already replaced. Of the {contestedTotal} objects in this position,{' '}
            {contestedWithSuccessor} carry an explicit successor
            {contestedWithout === 1 ? ' and one does not' : contestedWithout > 1 ? ` and ${contestedWithout} do not` : ''}.
          </p>
          )}

          <p className="mt-3 text-cc-ink leading-relaxed">
            {rule358
              ? 'The object pages show both files side by side, so a reader can see which file said what without reconstructing the rule.'
              : 'Reasonable people can disagree with that call — it is an interpretation of SAP’s level definitions, not a quotation of them. What should not happen is disagreeing with it by accident, which is why the object pages now show both files side by side and why this page exists at all.'}
          </p>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="space-y-4">
        <h2 className={CATALOG_H2}>What this level is not</h2>
        <ul className="space-y-3 text-cc-ink-muted leading-relaxed max-w-3xl">
          <li className="flex gap-3">
            <span aria-hidden="true" className="mt-2 w-1.5 h-1.5 rounded-full bg-cc-field-border shrink-0" />
            <span>
              <span className="font-bold text-cc-ink">Not an ATC verdict.</span> Each level
              carries the ATC severity it maps to — information B, warning C, error D, as SAP&rsquo;s
              rendition of Note 3761018 states it in SAP&rsquo;s clean core skills — and each object
              shows the message SAP&rsquo;s check is expected to report. ADT/ATC against your target
              release is the authority; this is preparation for that check, not a substitute.
            </span>
          </li>
          <li className="flex gap-3">
            <span aria-hidden="true" className="mt-2 w-1.5 h-1.5 rounded-full bg-cc-field-border shrink-0" />
            <span>
              <span className="font-bold text-cc-ink">Not part of the signed audit pack.</span>{' '}
              The level is an orientation aid. A wrong grade must never become signed material, so
              it is deliberately excluded from what the signature covers.
            </span>
          </li>
          <li className="flex gap-3">
            <span aria-hidden="true" className="mt-2 w-1.5 h-1.5 rounded-full bg-cc-field-border shrink-0" />
            <span>
              <span className="font-bold text-cc-ink">Not a guess when the data is missing.</span>{' '}
              A state SAP publishes that the rule does not map, and a namespaced object neither file
              lists, return <span className="font-mono text-xs">Unknown</span> rather than a
              plausible-looking letter. An SAP object neither file lists is level C, because that is
              what SAP&rsquo;s level C definition describes (see the rule table above).
            </span>
          </li>
        </ul>
      </section>

      <footer className="border-t border-cc-line pt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link href="/catalog" className="font-bold text-cc-ink hover:text-cc-ink-muted">
          Browse the object catalog →
        </Link>
        <Link
          href="/sap-clean-core-object-classification"
          className="font-bold text-cc-ink hover:text-cc-ink-muted"
        >
          What the levels mean →
        </Link>
        <span className="text-cc-ink-muted ml-auto">
          {APP_VERSION} · {APP_RELEASE_DATE}
        </span>
      </footer>
    </div>
  );
}

/**
 * A level in a table row: the identifier of `DESIGN.md` §4.1 with its §1.8
 * colour (A information, never green). "Unknown" is not a level and has no
 * letter, so it stays the word the rule table has always printed.
 */
function Level({ grade }: { grade: CloudReadinessGrade }) {
  if (grade === 'Unknown') return <span className="font-cc-mono text-xs font-semibold text-cc-ink-muted">Unknown</span>;
  return <CcCleanCoreLevel value={grade} />;
}

/**
 * One artifact's provenance, in the words of the artifact.
 *
 * Every value comes from `getLevelRuleVersion()`, which reads the file's own
 * `meta` block — the file name out of the URL that was fetched, the checksum of
 * the bytes SAP served, the entry count SAP's file contained. Nothing here is a
 * literal, because a literal would be a second copy of the truth.
 */
function Provenance({ artifact }: { artifact: LevelRuleArtifact }) {
  return (
    <p className="mt-3 border-t border-cc-line pt-3 font-cc-mono text-[11px] leading-relaxed text-cc-ink-muted break-all">
      {artifact.file}
      <br />
      {artifact.release}@{artifact.sha256} · {artifact.entries.toLocaleString('en-US')} entries ·
      last change taken in {artifact.fetchedAt}
    </p>
  );
}

/**
 * The branches of `gradeFromSapStates`, in order.
 *
 * Kept next to the page rather than derived from the function: the point is that
 * a reader can compare this list against the source and see they agree. A
 * generated list would only ever agree with itself.
 * `tests/level-rule-page-guard.spec.ts` fails if the two drift apart.
 */
const RULES: { state: string; grade: CloudReadinessGrade; why: string }[] = [
  {
    state: 'released',
    grade: 'A',
    why: 'SAP has released it for ABAP Cloud. This wins outright, including for the objects the classic file also names.',
  },
  {
    state: 'notToBeReleased',
    grade: 'D',
    why: 'SAP will not release it. There is no level A path through this object, and in almost every case SAP names what to use instead. For a table the code only reads, see the access rules below.',
  },
  {
    state: 'deprecated + successor',
    grade: 'C',
    why: 'On its way out, but SAP has named the replacement — usable while you migrate, with a deadline attached.',
  },
  {
    state: 'deprecated, no successor',
    grade: 'D',
    why: 'On its way out with nothing named to replace it. Anything built on it has to be re-thought, not re-pointed.',
  },
  {
    state: 'classicAPI',
    grade: 'B',
    why: 'SAP classifies it as fair game for classic ABAP, and no release-file state has claimed it above.',
  },
  {
    state: 'noAPI',
    grade: 'D',
    why: 'SAP classifies it as not intended for customer use.',
  },
  {
    state: 'a state neither file’s vocabulary covers',
    grade: 'Unknown',
    why: 'SAP keeps the state verbatim and can publish one this rule does not map. The file then says something rather than nothing, so the row below — which reads "listed nowhere" — does not describe it, and no level follows until the state is read and mapped on purpose.',
  },
  {
    state: 'listed in neither file',
    grade: 'C',
    why: 'An SAP object with no published classification is what the level C definition describes — internal, usable with a changelog check before each upgrade.',
  },
];

/**
 * The branches of `gradeFromSapStates` from engine 3.5.8 (`rule358`, owner decisions of 13.12.2026), in order — the
 * table the page prints once the release carries that rule (`levelRuleFor`). Hand-written for the same reason as
 * `RULES`; `tests/level-rule-page-guard.spec.ts` runs every row against the function with `rule358`.
 */
const RULES_358: { state: string; grade: CloudReadinessGrade; why: string }[] = [
  {
    state: 'released',
    grade: 'A',
    why: 'SAP has released it for ABAP Cloud. This wins outright, including for the objects the classic file also names.',
  },
  {
    state: 'deprecated',
    grade: 'A',
    why: 'SAP has marked it for removal, but it stays fully available and supported and keeps its classification while it is deprecated (SAP’s level concept FAQ). The analysis says it is deprecated and names the successor beside the level; SAP’s check reports it as information.',
  },
  {
    state: 'notToBeReleased + classicAPI',
    grade: 'B',
    why: 'SAP will not release it for ABAP Cloud and classifies it as a classic API. SAP’s check asks the classification file first and reports a classic API as information — level B, with the ABAP Cloud successor shown beside it.',
  },
  {
    state: 'notToBeReleased + noAPI',
    grade: 'D',
    why: 'SAP will not release it and classifies it as not intended for customer use.',
  },
  {
    state: 'notToBeReleased',
    grade: 'C',
    why: 'SAP will not release it and does not classify it: an internal SAP object, which SAP Note 3578329 counts as level C — usable from classic ABAP with a changelog check before each upgrade. In almost every case SAP names what to use instead.',
  },
  {
    state: 'classicAPI',
    grade: 'B',
    why: 'SAP classifies it as fair game for classic ABAP, and no release-file state has claimed it above.',
  },
  {
    state: 'noAPI',
    grade: 'D',
    why: 'SAP classifies it as not intended for customer use.',
  },
  {
    state: 'a state neither file’s vocabulary covers',
    grade: 'Unknown',
    why: 'SAP keeps the state verbatim and can publish one this rule does not map. The file then says something rather than nothing, so the row below — which reads "listed nowhere" — does not describe it, and no level follows until the state is read and mapped on purpose.',
  },
  {
    state: 'listed in neither file',
    grade: 'C',
    why: 'An SAP object with no published classification is what the level C definition describes — internal, usable with a changelog check before each upgrade.',
  },
];

/**
 * The access rows from engine 3.5.8: a table SAP will not release is C by its name already, so the rows that moved it
 * to C for a read or a type reference move nothing and are gone. Run against the function by the same guard.
 */
const USE_RULES_358: { use: string; grade: CloudReadinessGrade; why: string }[] = [
  {
    use: 'SAP object, written directly',
    grade: 'D',
    why: 'INSERT, UPDATE, MODIFY or DELETE on an SAP table or view — FROM TABLE included, and a dynamic name once the source resolves it — bypasses the application that owns the rows. That is level D whatever the object is on its own: a release is permission to use the object, not to change its rows behind the application, and an internal object is no cleaner for being written than for being read. The object’s own level is kept beside the D. Writing through SAP’s own path — EML on a business object, a BAPI, a released class — is not a direct write and keeps the level of what it calls.',
  },
  {
    use: 'customer table, read or written',
    grade: 'B',
    why: 'Your own table or view (Z*, Y*). SAP’s files do not classify it, and the analysis has seen the whole dependency, so it is not Unknown: classic ABAP working on its own data is level B. A customer function or class the code only calls is not covered — its implementation was not read.',
  },
];

/**
 * The branches of `gradeFromSapStatesForUse` that move a level, in order.
 *
 * Hand-written for the same reason as `RULES`; `tests/level-rule-page-guard`
 * runs every row against the function.
 */
const USE_RULES: { use: string; grade: CloudReadinessGrade; why: string }[] = [
  {
    use: 'notToBeReleased, read',
    grade: 'C',
    why: 'Reading a table or view SAP will not release, and that the classic file does not name, is using an internal SAP object — conditionally clean, with a changelog check before each upgrade. The successor SAP names is where to look, not a drop-in replacement.',
  },
  {
    use: 'notToBeReleased, written',
    grade: 'D',
    why: 'Writing to it directly bypasses the application that owns the data. The level stays D, and a read successor is no write path.',
  },
  {
    use: 'notToBeReleased, referenced as a type',
    grade: 'C',
    why: 'TABLES kna1, DATA … TYPE kna1, INCLUDE STRUCTURE kna1, SELECT-OPTIONS … FOR kna1-kunnr: the code depends on SAP’s internal structure without reading or writing a row. That is the same dependency on an internal object a read has, so it is the same level — not D, which says the application that owns the rows was bypassed. The read successor is no answer here: a CDS view does not replace a structure type.',
  },
  {
    use: 'SAP object, written directly',
    grade: 'D',
    why: 'INSERT, UPDATE, MODIFY or DELETE on an SAP table or view — FROM TABLE included, and a dynamic name once the source resolves it — bypasses the application that owns the rows. That is level D whatever the object is on its own: a release is permission to use the object, not to change its rows behind the application, and an internal object is no cleaner for being written than for being read. The object’s own level is kept beside the D. Writing through SAP’s own path — EML on a business object, a BAPI, a released class — is not a direct write and keeps the level of what it calls.',
  },
  {
    use: 'customer table, read or written',
    grade: 'B',
    why: 'Your own table or view (Z*, Y*). SAP’s files do not classify it, and the analysis has seen the whole dependency, so it is not Unknown: classic ABAP working on its own data is level B. A customer function or class the code only calls is not covered — its implementation was not read.',
  },
];
