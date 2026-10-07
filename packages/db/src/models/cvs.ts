import type { UserId } from "@xhire/common";
import { z } from "zod";

import { db, rowid } from "@/db";
import { type Cv, type CvFile, CvFileSchema, CvSchema } from "@/schemas/cvs";

export class Cvs {
	// The candidate's CVs, newest first: what they pick from when applying.
	async list(userId: UserId): Promise<Cv[]> {
		const rows = await db
			.selectFrom("cvs")
			.selectAll()
			.where("userId", "=", userId)
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		return z.array(CvSchema).parse(rows);
	}

	// One of the candidate's CVs; null for an unknown id or someone else's.
	async get(userId: UserId, id: string): Promise<Cv | null> {
		const row = await db
			.selectFrom("cvs")
			.selectAll()
			.where("id", "=", id)
			.where("userId", "=", userId)
			.executeTakeFirst();
		return row === undefined ? null : CvSchema.parse(row);
	}

	// Adds a CV, already in the bucket under `key`, to an onboarded candidate's list. Null when
	// they already have this file under this name (the same content, by its hash, and the same
	// name): nothing is added, and `key` is left to delete. A new name makes it a new CV.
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
		const row = await db
			.insertInto("cvs")
			.values({ id: crypto.randomUUID(), userId, key, ...values, createdAt: Date.now() })
			.onConflict((conflict) => conflict.columns(["userId", "sha256", "name"]).doNothing())
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : CvSchema.parse(row);
	}

	// Removes one of the candidate's CVs and returns it, so its file can go too. Null for an
	// unknown id, someone else's, or their last CV: a candidate always keeps one to apply with.
	async remove(userId: UserId, id: string): Promise<Cv | null> {
		const row = await db
			.deleteFrom("cvs")
			.where("id", "=", id)
			.where("userId", "=", userId)
			.where((eb) =>
				eb(
					eb
						.selectFrom("cvs as others")
						.select(eb.fn.countAll().as("count"))
						.where("others.userId", "=", userId),
					">",
					1,
				),
			)
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : CvSchema.parse(row);
	}
}
