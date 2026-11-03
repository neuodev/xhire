import { type CvId, newCvId, type UserId } from "@xhire/common";
import { z } from "zod";

import { db, rowid } from "@/db";
import { type Cv, type CvFile, CvFileSchema, CvSchema } from "@/schemas/cvs";

export class Cvs {
	/**
	 * The candidate's CVs, newest first: what they pick from when applying. The ones they removed
	 * are left out.
	 */
	async list(userId: UserId): Promise<Cv[]> {
		const rows = await db
			.selectFrom("cvs")
			.selectAll()
			.where("userId", "=", userId)
			.where("removedAt", "is", null)
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		return z.array(CvSchema).parse(rows);
	}

	/**
	 * One of the CVs on the candidate's list; null for an unknown id, someone else's, or one they
	 * removed.
	 */
	async get(userId: UserId, id: CvId): Promise<Cv | null> {
		const row = await db
			.selectFrom("cvs")
			.selectAll()
			.where("id", "=", id)
			.where("userId", "=", userId)
			.where("removedAt", "is", null)
			.executeTakeFirst();
		return row === undefined ? null : CvSchema.parse(row);
	}

	/**
	 * One of the candidate's CVs, on their list or removed from it: to open its file, as an
	 * application they sent it with still names it. Null for an unknown id or someone else's.
	 */
	async stored(userId: UserId, id: CvId): Promise<Cv | null> {
		const row = await db
			.selectFrom("cvs")
			.selectAll()
			.where("id", "=", id)
			.where("userId", "=", userId)
			.executeTakeFirst();
		return row === undefined ? null : CvSchema.parse(row);
	}

	/**
	 * Adds a CV, already in the bucket under `key`, to an onboarded candidate's list. A new name
	 * makes it a new CV. The same file under the same name (by its hash) adds nothing:
	 *   - on their list already: null, and `key` is left to delete;
	 *   - one they removed: it comes back, as their newest, with the file it was first stored
	 *     under; `key` is left to delete (the CV returned holds another key).
	 */
	async add({
		userId,
		key,
		file,
	}: {
		userId: UserId;
		key: string;
		file: CvFile;
	}): Promise<Cv | null> {
		const values = CvFileSchema.parse(file);
		const now = Date.now();
		const row = await db
			.insertInto("cvs")
			.values({ id: newCvId(), userId, key, ...values, createdAt: now })
			.onConflict((conflict) =>
				conflict
					.columns(["userId", "sha256", "name"])
					.doUpdateSet({ removedAt: null, createdAt: now })
					.where("cvs.removedAt", "is not", null),
			)
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : CvSchema.parse(row);
	}

	/**
	 * Takes one of the candidate's CVs off their list and returns it. It is only marked removed:
	 * the row and its file stay for any application that sent it, so the recruiter still reads
	 * it. Null for an unknown id, someone else's, one already removed, or the last on their list:
	 * a candidate always keeps one to apply with.
	 */
	async remove(userId: UserId, id: CvId): Promise<Cv | null> {
		const row = await db
			.updateTable("cvs")
			.set({ removedAt: Date.now() })
			.where("id", "=", id)
			.where("userId", "=", userId)
			.where("removedAt", "is", null)
			.where((eb) =>
				eb(
					eb
						.selectFrom("cvs as others")
						.select(eb.fn.countAll().as("count"))
						.where("others.userId", "=", userId)
						.where("others.removedAt", "is", null),
					">",
					1,
				),
			)
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : CvSchema.parse(row);
	}
}
