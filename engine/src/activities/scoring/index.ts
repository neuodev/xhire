import { models, type StageScore } from "@xhire/db/node";

/** Saves what a stage's score came to, replacing an earlier one, so a retry is safe. */
export async function saveScore(score: StageScore): Promise<void> {
	await models.scores.save(score);
}
