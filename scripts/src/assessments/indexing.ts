/**
 * Indexes the curated assessments, rewritten from public take-homes, from
 * tmp/assessments/<slug>/assessment.json into the local D1 `pnpm web dev` uses.
 *
 * - Adds the assessments the database lacks, published; never changes or deletes one, keeping our
 *   admins' edits.
 * - Writes in batches of about 5 MB, each all or nothing; a failed run is finished by running it
 *   again.
 * - Needs the table first: pnpm web migrate:local.
 *
 * Usage: pnpm scripts assessments:indexing
 */

import { indexAssessments } from "@/assessments/database";

console.log(`indexed ${await indexAssessments({ production: false })} assessments`);
