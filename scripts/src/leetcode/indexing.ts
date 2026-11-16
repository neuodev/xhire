/**
 * Writes the packaged questions in tmp/leetcode/packaged to D1: a row per question in questions,
 * its statement and solution included, and a row per template in question_templates. Images
 * stay in R2.
 *
 * - Adds new questions and updates the rest, keeping their ids.
 * - Never deletes a question: one removed from tmp/leetcode/packaged keeps its row.
 * - Writes in batches of about 5 MB, each all or nothing; a failed run is finished by running
 *   it again.
 * - Writes the local database `pnpm web dev` uses, or with --remote every deployment's production
 *   database, main's then preview's, over D1's REST API with CLOUDFLARE_API_TOKEN (D1: Edit) from
 *   scripts/.env, at the account and databases @xhire/common names (hosts.ts, CLOUDFLARE,
 *   DATABASE_BY_DEPLOYMENT).
 * - Needs the tables first: pnpm web migrate:local, or the migrations applied with --remote.
 *
 * Usage: pnpm scripts leetcode:indexing [-- --remote]
 */
import { indexQuestions } from "@/leetcode/database";
import { parseRemote } from "@/lib/args";
import { listTargetDeployments } from "@/lib/database";
import { mapInSequence } from "@/lib/sequence";

/** Whether to index into production's databases rather than the local one. */
const production = parseRemote("pnpm scripts leetcode:indexing [-- --remote]");

/**
 * The questions written into each deployment's database, counted:
 *   --remote, 2,914 packaged → "indexed 2914 questions into main", then "… into preview"
 */
await mapInSequence(listTargetDeployments(production), async (deployment) => {
	const indexed = await indexQuestions({ production, deployment });
	console.log(`indexed ${indexed} questions into ${deployment}`);
});
