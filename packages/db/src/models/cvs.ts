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

	// Adds a CV, already in the bucket under `key`, to an onboarded candidate's list.
	async add({ userId, key, file }: { userId: UserId; key: string; file: CvFile }): Promise<Cv> {
		const { name, size } = CvFileSchema.parse(file);
		const row = await db
			.insertInto("cvs")
			.values({ id: crypto.randomUUID(), userId, key, name, size, createdAt: Date.now() })
			.returningAll()
			.executeTakeFirstOrThrow();
		return CvSchema.parse(row);
	}
}
