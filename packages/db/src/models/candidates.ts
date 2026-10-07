import type { UserId } from "@xhire/common";

import { batch, db } from "@/db";
import {
	type Candidate,
	type CandidateProfile,
	CandidateProfileSchema,
	CandidateSchema,
} from "@/schemas/candidates";
import { type Cv, type CvFile, CvFileSchema, CvSchema } from "@/schemas/cvs";

export class Candidates {
	// The candidate's profile; null until they finish onboarding.
	async get(userId: UserId): Promise<Candidate | null> {
		const row = await db
			.selectFrom("candidates")
			.selectAll()
			.where("userId", "=", userId)
			.executeTakeFirst();
		return row === undefined ? null : CandidateSchema.parse(row);
	}

	// Onboarding: the candidate's profile and their first CV, already in the bucket under `key`,
	// saved together or not at all. Onboarding again replaces the profile and adds the CV, unless
	// they already have that file under that name: then `cv` is null, and `key` is left to delete.
	async onboard({
		userId,
		profile,
		cv,
	}: {
		userId: UserId;
		profile: CandidateProfile;
		cv: CvFile & { key: string };
	}): Promise<{ candidate: Candidate; cv: Cv | null }> {
		const values = CandidateProfileSchema.parse(profile);
		const file = CvFileSchema.parse({ name: cv.name, size: cv.size, sha256: cv.sha256 });
		const now = Date.now();

		const [candidate, added] = await batch([
			db
				.insertInto("candidates")
				.values({ userId, ...values, createdAt: now, updatedAt: now })
				.onConflict((conflict) =>
					conflict.column("userId").doUpdateSet({ ...values, updatedAt: now }),
				)
				.returningAll(),
			db
				.insertInto("cvs")
				.values({ id: crypto.randomUUID(), userId, key: cv.key, ...file, createdAt: now })
				.onConflict((conflict) => conflict.columns(["userId", "sha256", "name"]).doNothing())
				.returningAll(),
		]);
		const row = added?.rows.at(0);
		return {
			candidate: CandidateSchema.parse(candidate?.rows.at(0)),
			cv: row === undefined ? null : CvSchema.parse(row),
		};
	}

	// Replaces an onboarded candidate's profile, from their settings; null before onboarding.
	async update(userId: UserId, profile: CandidateProfile): Promise<Candidate | null> {
		const values = CandidateProfileSchema.parse(profile);
		const row = await db
			.updateTable("candidates")
			.set({ ...values, updatedAt: Date.now() })
			.where("userId", "=", userId)
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : CandidateSchema.parse(row);
	}
}
