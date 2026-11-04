import { type Analysis, models } from "@xhire/db/node";

/**
 * Saves what analysing one source of an application found, replacing an earlier run of the
 * same source.
 */
export async function saveAnalysis(analysis: Analysis): Promise<void> {
	await models.analyses.save(analysis);
}
