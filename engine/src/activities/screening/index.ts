import { models, type Screening } from "@xhire/db/node";

/**
 * Saves what screening one source of an application found, replacing an earlier run of the
 * same source.
 */
export async function saveScreening(screening: Screening): Promise<void> {
	await models.screenings.save(screening);
}
