import partnerClassifications from './generated/cloudification-repo.classifications-partner.json';
import type { CloudificationArtifact } from './cloudification-repo';
import { registerPartnerClassifications } from './catalog-service';

/**
 * Registers the partner classic-API files (`src/partner/` of SAP's Cloudification Repository, owner decision
 * 13.12.2026) with the catalog lookup — the one place that does.
 *
 * Imported for its effect by `lib/abap/catalog-snapshots.ts` (the server's display lookups) and, since engine 3.5.8
 * (`ENGINE_READS_358_FROM`), by the evidence engine (`evidence-model.ts`), which grades a partner's objects from it.
 * The engine must not depend on whether some other module happened to load the file first: the same source and the
 * same engine version give the same evidence in every process — the server's run, the release capture
 * (`scripts/engine/frozen-digests.ts`) and the browser's overlay alike. Registering twice is harmless; the artifact is
 * the same object.
 */
registerPartnerClassifications(partnerClassifications as unknown as CloudificationArtifact);
