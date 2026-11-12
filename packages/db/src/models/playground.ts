import { type PlaygroundCallId, PlaygroundCallIdSchema } from "@xhire/common";
import { z } from "zod";

import { cutPage, decodeCursor } from "@/cursor";
import { db } from "@/db";
import { CursorSchema, type Page } from "@/schemas/page";
import {
	type PlaygroundCall,
	PlaygroundCallRowSchema,
	PlaygroundCallSchema,
} from "@/schemas/playground";

/** What a page of calls' cursor holds: the last call's sort keys (see Playground.page). */
const CallCursorSchema = z.strictObject({
	createdAt: z.number().int(),
	id: PlaygroundCallIdSchema,
});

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

	/**
	 * A page of our team's test calls, the latest made first (ties by id), up to `limit`: the first
	 * with `after` null, then each after the cursor the one before it gave (schemas/page.ts). The
	 * cursor is the last call's (createdAt, id), so the next page starts at the calls strictly after
	 * it in that order:
	 *   last of the page at (900, "b") → next: createdAt < 900, or createdAt = 900 and id > "b"
	 */
	async page({
		limit,
		after,
	}: {
		limit: number;
		after: string | null;
	}): Promise<Page<PlaygroundCall>> {
		const from = after === null ? null : decodeCursor(CallCursorSchema, CursorSchema.parse(after));
		const rows = await db
			.selectFrom("playgroundCalls")
			.selectAll()
			.$call((query) => {
				if (from === null) return query;
				return query.where((eb) =>
					eb.or([
						eb("createdAt", "<", from.createdAt),
						eb.and([eb("createdAt", "=", from.createdAt), eb("id", ">", from.id)]),
					]),
				);
			})
			.orderBy("createdAt", "desc")
			.orderBy("id")
			.limit(limit + 1)
			.execute();
		return cutPage({
			rows: z.array(PlaygroundCallRowSchema).parse(rows),
			limit,
			readKeys: ({ createdAt, id }) => ({ createdAt, id }),
		});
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

	/**
	 * Deletes the call's row; its files and its workflow are its caller's to remove
	 * (web/src/server/playground.ts, deletePlaygroundCall). Deleting one that is gone changes nothing.
	 */
	async delete(id: PlaygroundCallId): Promise<void> {
		await db
			.deleteFrom("playgroundCalls")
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
