/**
 * Indexes the curated assessments, rewritten from public take-homes, from
 * tmp/assessments/<slug>/assessment.json into the local D1 `pnpm web dev` uses, or with --remote
 * every deployment's production database, main's then preview's, over D1's REST API with
 * CLOUDFLARE_API_TOKEN (D1: Edit) from scripts/.env (DATABASE_BY_DEPLOYMENT in @xhire/common).
 *
 * - Adds the assessments the database lacks, published; never changes or deletes one, keeping our
 *   admins' edits.
 * - Writes in batches of about 5 MB, each all or nothing; a failed run is finished by running it
 *   again.
 * - Needs the table first: pnpm web migrate:local, or the migrations applied with --remote.
 *
 * Usage: pnpm scripts assessments:indexing [-- --remote]
 */

import { indexAssessments } from "@/assessments/database";
import { parseRemote } from "@/lib/args";
import { listTargetDeployments } from "@/lib/database";
import { mapInSequence } from "@/lib/sequence";

/** Whether to index into production's databases rather than the local one. */
const production = parseRemote("pnpm scripts assessments:indexing [-- --remote]");

/**
 * The assessments each deployment's database lacked, added and counted:
 *   --remote, 40 in the library, preview new → "indexed 0 assessments into main", then "40 … preview"
 */
await mapInSequence(listTargetDeployments(production), async (deployment) => {
	const indexed = await indexAssessments({ production, deployment });
	console.log(`indexed ${indexed} assessments into ${deployment}`);
});
