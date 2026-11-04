import { type ApplicationId, ApplicationIdSchema, type Stage } from "@xhire/common";

import { db } from "@/db";
import { type StageScore, StageScoreRowSchema } from "@/schemas/scores";

export class Scores {
	/** Saves what a stage's score came to, replacing an earlier one: scoring again never duplicates. */
	async save(score: StageScore): Promise<void> {
		const row = StageScoreRowSchema.encode(score);
		await db
			.insertInto("stageScores")
			.values(row)
			.onConflict((conflict) =>
				conflict.columns(["applicationId", "stage"]).doUpdateSet({
					version: row.version,
					score: row.score,
					confidence: row.confidence,
					parts: row.parts,
					flags: row.flags,
					createdAt: row.createdAt,
				}),
			)
			.execute();
	}

	/** What the stage's score came to for the application; null before it was scored. */
	async get(applicationId: ApplicationId, stage: Stage): Promise<StageScore | null> {
		const row = await db
			.selectFrom("stageScores")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("stage", "=", stage)
			.executeTakeFirst();
		if (row === undefined) return null;
		return StageScoreRowSchema.decode(row);
	}
}
