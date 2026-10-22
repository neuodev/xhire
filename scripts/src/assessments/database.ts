/** Indexes the curated assessments in D1's assessments table, for indexing and sync. */

import { models } from "@xhire/db/node";

import { LIBRARY, readAssessment } from "@/assessments/copy";
import { writeInBatches } from "@/lib/database";
import { slugs } from "@/lib/files";

/**
 * Adds every assessment in the library to the database, or updates it, keeping its id. Each batch
 * is all or nothing; a run that fails partway leaves the batches before it written, and running
 * it again finishes the rest. Returns how many it indexed.
 */
export async function indexAssessments({ production }: { production: boolean }): Promise<number> {
	const rows = await Promise.all(
		(await slugs(LIBRARY)).map(async (slug) => ({ slug, ...(await readAssessment(slug)) })),
	);
	await writeInBatches({
		rows,
		write: (batch) => models.assessments.upsertCurated(batch),
		production,
	});
	return rows.length;
}
