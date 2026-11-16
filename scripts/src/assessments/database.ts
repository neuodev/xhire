/** Indexes the curated assessments in D1's assessments table, for indexing and sync. */
import type { Deployment } from "@xhire/common";
import { models } from "@xhire/db/node";
import { map, sum } from "remeda";

import { LIBRARY, readAssessment } from "@/assessments/copy";
import { writeInBatches } from "@/lib/database";
import { slugs } from "@/lib/files";

/**
 * Adds the library's assessments a deployment's database lacks, published, leaving the rest and our
 * admins' edits as they are. Each batch is all or nothing; running it again finishes a failed run.
 * Returns how many it added: 0 when the database had every one.
 */
export async function indexAssessments({
	production,
	deployment,
}: {
	production: boolean;
	deployment: Deployment;
}): Promise<number> {
	/** Every assessment in the library, read from its folder, with its slug. */
	const rows = await Promise.all(
		map(await slugs(LIBRARY), async (slug) => ({ slug, ...(await readAssessment(slug)) })),
	);

	/** The assessments each batch added, summed: batches adding 12, 0 and 4 → 16. */
	const added = await writeInBatches({
		rows,
		write: (batch) => models.assessments.curated.add(batch),
		production,
		deployment,
	});
	return sum(added);
}
