/**
 * Writes the packaged questions in tmp/questions to D1: a row per question in questions, its
 * statement and official solution included, and a row per community solution in
 * question_solutions. Images stay in R2.
 *
 * - Adds new questions and updates the rest, keeping their ids; replaces each one's solutions.
 * - Never deletes a question: one removed from tmp/questions keeps its row.
 * - Writes in batches of about 5 MB, each all or nothing; a failed run is finished by running
 *   it again.
 * - Writes the local database `pnpm web dev` uses, or production's with --remote, over D1's REST
 *   API with CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN (D1: Edit) and D1_DATABASE_ID from
 *   scripts/.env.
 * - Needs the table first: pnpm web migrate:local, or the migrations applied with --remote.
 *
 * Usage: pnpm scripts leetcode:indexing [-- --remote]
 */

import { indexQuestions } from "@/leetcode/database";
import { remoteFlag } from "@/lib/args";

const production = remoteFlag("pnpm scripts leetcode:indexing [-- --remote]");
console.log(`indexed ${await indexQuestions({ production })} questions`);
