import type { InterviewEndReason } from "@xhire/common";
import { z } from "zod";

import { db } from "@/db";
import { type Interview, InterviewSchema, type NewInterview } from "@/schemas/interviews";

/**
 * The interviews candidates are invited to. The engine invites, ends and expires them, each a
 * step of the application workflow that Temporal may retry, so each is safe to run again.
 */
export class Interviews {
	/**
	 * Invites the candidate: the interview, `invited`. Inviting again with the same id, as a retry
	 * does, changes nothing; a second interview of the same kind for the application fails.
	 */
	async invite(interview: NewInterview): Promise<void> {
		const row = InterviewSchema.parse({
			...interview,
			status: "invited",
			startedAt: null,
			endedAt: null,
			endReason: null,
		});
		await db
			.insertInto("interviews")
			.values(row)
			.onConflict((conflict) => conflict.column("id").doNothing())
			.execute();
	}

	/**
	 * The agent ended the interview, for this reason: `completed`. Only an invited interview
	 * ends, so ending it again, or ending an expired one, changes nothing.
	 */
	async end({
		id,
		reason,
		endedAt,
	}: {
		id: string;
		reason: InterviewEndReason;
		endedAt: number;
	}): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ status: "completed", endReason: reason, endedAt })
			.where("id", "=", z.uuid().parse(id))
			.where("status", "=", "invited")
			.execute();
	}

	/**
	 * The interview's time to join ran out before it ended: `expired`. Only an invited interview
	 * expires, so a completed one stays as it is.
	 */
	async expire({ id, endedAt }: { id: string; endedAt: number }): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ status: "expired", endedAt })
			.where("id", "=", z.uuid().parse(id))
			.where("status", "=", "invited")
			.execute();
	}

	/** The interview; null when there is none with this id. */
	async get(id: string): Promise<Interview | null> {
		const row = await db
			.selectFrom("interviews")
			.selectAll()
			.where("id", "=", z.uuid().parse(id))
			.executeTakeFirst();
		if (row === undefined) return null;
		return InterviewSchema.parse(row);
	}
}
