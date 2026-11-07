/**
 * Writes the packaged questions in tmp/leetcode/packaged to D1: a row per question in questions,
 * its statement and solution included, and a row per template in question_templates. Images
 * stay in R2.
 *
 * - Adds new questions and updates the rest, keeping their ids.
 * - Never deletes a question: one removed from tmp/leetcode/packaged keeps its row.
 * - Writes in batches of about 5 MB, each all or nothing; a failed run is finished by running
 *   it again.
 * - Writes the local database `pnpm web dev` uses, or production's with --remote, over D1's REST
 *   API with CLOUDFLARE_API_TOKEN (D1: Edit) from scripts/.env, at the account and database the
 *   wrangler configs name (lib/cloudflare.ts).
 * - Needs the tables first: pnpm web migrate:local, or the migrations applied with --remote.
 *
 * Usage: pnpm scripts leetcode:indexing [-- --remote]
 */

import { indexQuestions } from "@/leetcode/database";
import { parseRemote } from "@/lib/args";

/** Whether to index into production's database rather than the local one. */
const production = parseRemote("pnpm scripts leetcode:indexing [-- --remote]");

/** The questions written, counted: 2,914 packaged → "indexed 2914 questions". */
console.log(`indexed ${await indexQuestions({ production })} questions`);
