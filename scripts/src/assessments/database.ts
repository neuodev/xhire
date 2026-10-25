/** Indexes the curated assessments in D1's assessments table, for indexing and sync. */

import { models } from "@xhire/db/node";

import { LIBRARY, readAssessment } from "@/assessments/copy";
import { writeInBatches } from "@/lib/database";
import { slugs } from "@/lib/files";

/**
 * Adds the library's assessments the database lacks, published, leaving the rest and our admins'
 * edits as they are. Each batch is all or nothing; running it again finishes a failed run.
 * Returns how many it added.
 */
export async function indexAssessments({ production }: { production: boolean }): Promise<number> {
	/** Every assessment in the library, read from its folder, with its slug. */
	const rows = await Promise.all(
		(await slugs(LIBRARY)).map(async (slug) => ({ slug, ...(await readAssessment(slug)) })),
	);
	/** The assessments added so far, batch by batch: 0 when the database had every one. */
	let added = 0;
	await writeInBatches({
		rows,
		write: async (batch) => {
			added += await models.assessments.curated.add(batch);
		},
		production,
	});
	return added;
}
