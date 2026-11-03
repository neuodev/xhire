import { type Locale, newCvId, type SkillId, SkillIdSchema, type UserId } from "@xhire/common";
import type { Compilable } from "kysely";
import { z } from "zod";

import { batch, db } from "@/db";
import { selectSkills, availableTo as skillAvailableTo } from "@/models/skills";
import {
	type Candidate,
	type CandidateProfile,
	CandidateProfileSchema,
	CandidateSchema,
	MAX_CANDIDATE_SKILLS,
} from "@/schemas/candidates";
import { type Cv, type CvFile, CvFileSchema, CvSchema } from "@/schemas/cvs";
import { type ChosenSkill, chosenSkill, SkillSchema } from "@/schemas/skills";

/** The skills a candidate lists, by id, strongest first: at most MAX_CANDIDATE_SKILLS. */
const SkillIdsSchema = z.array(SkillIdSchema).max(MAX_CANDIDATE_SKILLS);

/** Whether the candidate has a profile: guards the skill rows, which need one to point to. */
function onboarded(userId: UserId) {
	return db.selectFrom("candidates").select("userId").where("userId", "=", userId);
}

/**
 * The statements replacing a candidate's skills, in order. A skill outside our catalogue (an
 * organization's own, or an unknown id) is left out, and the same skill twice keeps its first
 * place: ["React", "Go", "React"] saves React at 0 and Go at 1. Nothing is inserted for a user
 * with no profile, so the rows never dangle.
 */
function replaceSkills(userId: UserId, skillIds: readonly SkillId[]): Compilable[] {
	return [
		db.deleteFrom("candidateSkills").where("userId", "=", userId),
		...skillIds.map((skillId, position) =>
			db
				.insertInto("candidateSkills")
				.columns(["userId", "skillId", "position"])
				.expression(
					db
						.selectFrom("skills")
						.select((eb) => [
							eb.val(userId).as("userId"),
							"skills.id",
							eb.val(position).as("position"),
						])
						.where("skills.id", "=", skillId)
						.where(skillAvailableTo(null))
						.where((eb) => eb.exists(onboarded(userId))),
				)
				.onConflict((conflict) => conflict.columns(["userId", "skillId"]).doNothing()),
		),
	];
}

// A candidate's skills, in the order they listed them (strongest first); none before onboarding.
// Their own profile reads them, and so does a recruiter they applied to.
export async function listedSkills(userId: UserId): Promise<ChosenSkill[]> {
	const rows = await selectSkills()
		.innerJoin("candidateSkills", "candidateSkills.skillId", "skills.id")
		.where("candidateSkills.userId", "=", userId)
		.orderBy("candidateSkills.position")
		.execute();
	return z.array(SkillSchema).parse(rows).map(chosenSkill);
}

export class Candidates {
	/** The candidate's profile; null until they finish onboarding. */
	async get(userId: UserId): Promise<Candidate | null> {
		const row = await db
			.selectFrom("candidates")
			.selectAll()
			.where("userId", "=", userId)
			.executeTakeFirst();
		return row === undefined ? null : CandidateSchema.parse(row);
	}

	/** The candidate's skills, in the order they listed them; none before onboarding. */
	async skills(userId: UserId): Promise<ChosenSkill[]> {
		return listedSkills(userId);
	}

	/**
	 * Onboarding: the candidate's profile, the language they use, their skills and their first CV,
	 * already in the bucket under `key`, saved together or not at all. Onboarding again replaces the
	 * profile, the language and the skills and adds the CV, unless they already have that file under
	 * that name: then `cv` is null, and `key` is left to delete.
	 */
	async onboard({
		userId,
		profile,
		locale,
		skillIds,
		cv,
	}: {
		userId: UserId;
		profile: CandidateProfile;
		locale: Locale;
		skillIds: readonly SkillId[];
		cv: CvFile & { key: string };
	}): Promise<{ candidate: Candidate; cv: Cv | null }> {
		const values = {
			...CandidateProfileSchema.parse(profile),
			locale: CandidateSchema.shape.locale.parse(locale),
		};
		const skills = SkillIdsSchema.parse(skillIds);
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
				.values({ id: newCvId(), userId, key: cv.key, ...file, createdAt: now })
				.onConflict((conflict) => conflict.columns(["userId", "sha256", "name"]).doNothing())
				.returningAll(),
			...replaceSkills(userId, skills),
		]);
		const row = added?.rows.at(0);
		return {
			candidate: CandidateSchema.parse(candidate?.rows.at(0)),
			cv: row === undefined ? null : CvSchema.parse(row),
		};
	}

	/**
	 * Changes some of an onboarded candidate's profile, as their profile page saves it field by
	 * field; what the patch leaves out is kept: { github: null } clears their GitHub and nothing
	 * else. Null (and nothing saved) before onboarding.
	 */
	async patch(userId: UserId, patch: Partial<CandidateProfile>): Promise<Candidate | null> {
		const values = CandidateProfileSchema.partial().parse(patch);
		const row = await db
			.updateTable("candidates")
			.set({ ...values, updatedAt: Date.now() })
			.where("userId", "=", userId)
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : CandidateSchema.parse(row);
	}

	/** Saves the language the candidate uses Xhire in; nothing is saved before onboarding. */
	async setLocale(userId: UserId, locale: Locale): Promise<void> {
		await db
			.updateTable("candidates")
			.set({ locale: CandidateSchema.shape.locale.parse(locale) })
			.where("userId", "=", userId)
			.execute();
	}

	/**
	 * Replaces an onboarded candidate's skills, in order (see replaceSkills); none are saved
	 * before onboarding.
	 */
	async setSkills(userId: UserId, skillIds: readonly SkillId[]): Promise<void> {
		await batch(replaceSkills(userId, SkillIdsSchema.parse(skillIds)));
	}
}
