import { type PlaygroundCallId, PlaygroundCallIdSchema } from "@xhire/common";

import { db } from "@/db";
import {
	type PlaygroundCall,
	PlaygroundCallRowSchema,
	PlaygroundCallSchema,
} from "@/schemas/playground";

/** What a call is made with: everything but the steps it has yet to reach. */
export type NewPlaygroundCall = Pick<
	PlaygroundCall,
	"id" | "createdBy" | "locale" | "voice" | "container" | "createdAt"
>;

/**
 * The admin's playground test calls (playground_calls): made by web as the tester joins, then each
 * step marked by the part of the system that reached it (schemas/playground.ts). A step is marked
 * once: a second mark, from a rejoin or an activity retried, keeps the first time.
 *   create(call)                        → every step null
 *   markJoined(id, 4_000) then (id, 9_000) → joinedAt 4,000
 */
export class Playground {
	/** Keeps a new call, its steps all still to come. */
	async create(call: NewPlaygroundCall): Promise<void> {
		const row = PlaygroundCallRowSchema.encode({
			...call,
			joinedAt: null,
			endedAt: null,
			recordedAt: null,
			video: null,
			failure: null,
		});
		await db.insertInto("playgroundCalls").values(row).execute();
	}

	/** The call, or null when there is none by that id. */
	async byId(id: PlaygroundCallId): Promise<PlaygroundCall | null> {
		const row = await db
			.selectFrom("playgroundCalls")
			.selectAll()
			.where("id", "=", PlaygroundCallIdSchema.parse(id))
			.executeTakeFirst();
		if (row === undefined) return null;
		return PlaygroundCallRowSchema.parse(row);
	}

	/** The agent's session started in the call's room, at `at` (ms). */
	async markJoined({ id, at }: { id: PlaygroundCallId; at: number }): Promise<void> {
		await this.mark({ id, step: "joinedAt", at });
	}

	/** The call closed, at `at` (ms). */
	async markEnded({ id, at }: { id: PlaygroundCallId; at: number }): Promise<void> {
		await this.mark({ id, step: "endedAt", at });
	}

	/** Egress finished writing the call's recordings, at `at` (ms). */
	async markRecorded({ id, at }: { id: PlaygroundCallId; at: number }): Promise<void> {
		await this.mark({ id, step: "recordedAt", at });
	}

	/** The call's final video is built, at `video` in the bucket: playground/calls/5d1c…/final.mp4. */
	async saveVideo({ id, video }: { id: PlaygroundCallId; video: string }): Promise<void> {
		const parsed = PlaygroundCallSchema.shape.video.parse(video);
		await db
			.updateTable("playgroundCalls")
			.set({ video: parsed })
			.where("id", "=", PlaygroundCallIdSchema.parse(id))
			.execute();
	}

	/** Building the call's video failed, for `failure`: "ffmpeg exited with code 1". */
	async fail({ id, failure }: { id: PlaygroundCallId; failure: string }): Promise<void> {
		const parsed = PlaygroundCallSchema.shape.failure.parse(failure);
		await db
			.updateTable("playgroundCalls")
			.set({ failure: parsed })
			.where("id", "=", PlaygroundCallIdSchema.parse(id))
			.execute();
	}

	/** Marks a step at `at`, unless it was marked already. */
	private async mark({
		id,
		step,
		at,
	}: {
		id: PlaygroundCallId;
		step: "joinedAt" | "endedAt" | "recordedAt";
		at: number;
	}): Promise<void> {
		const parsed = PlaygroundCallSchema.shape[step].parse(at);
		await db
			.updateTable("playgroundCalls")
			.set({ [step]: parsed })
			.where("id", "=", PlaygroundCallIdSchema.parse(id))
			.where(step, "is", null)
			.execute();
	}
}
