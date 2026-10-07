import type { UserId } from "@xhire/common";

import { batch, db } from "@/db";
import {
	type Candidate,
	type CandidateProfile,
	CandidateProfileSchema,
	CandidateSchema,
} from "@/schemas/candidates";
import { type CvFile, CvFileSchema } from "@/schemas/cvs";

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
	// saved together or not at all. Onboarding again replaces the profile and adds the CV.
	async onboard({
		userId,
		profile,
		cv,
	}: {
		userId: UserId;
		profile: CandidateProfile;
		cv: CvFile & { key: string };
	}): Promise<Candidate> {
		const values = CandidateProfileSchema.parse(profile);
		const file = CvFileSchema.parse({ name: cv.name, size: cv.size });
		const now = Date.now();

		const [saved] = await batch([
			db
				.insertInto("candidates")
				.values({ userId, ...values, createdAt: now, updatedAt: now })
				.onConflict((conflict) =>
					conflict.column("userId").doUpdateSet({ ...values, updatedAt: now }),
				)
				.returningAll(),
			db
				.insertInto("cvs")
				.values({ id: crypto.randomUUID(), userId, key: cv.key, ...file, createdAt: now }),
		]);
		return CandidateSchema.parse(saved?.rows.at(0));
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
