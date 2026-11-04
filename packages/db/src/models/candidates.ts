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
	type OnboardedCandidate,
	OnboardedCandidateSchema,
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
	/** The candidate's profile as far as they have filled it in; null before onboarding's first step. */
	async get(userId: UserId): Promise<Candidate | null> {
		const row = await db
			.selectFrom("candidates")
			.selectAll()
			.where("userId", "=", userId)
			.executeTakeFirst();
		return row === undefined ? null : CandidateSchema.parse(row);
	}

	/**
	 * The candidate, once they finished onboarding: their required fields are there, and they have a
	 * CV, its last step. Null until then:
	 *   every field, a CV       → the candidate
	 *   every field, no CV      → null
	 *   a CV, no LinkedIn       → null
	 */
	async getOnboarded(userId: UserId): Promise<OnboardedCandidate | null> {
		const row = await db
			.selectFrom("candidates")
			.selectAll()
			.where("userId", "=", userId)
			.where((eb) =>
				eb.exists(
					eb
						.selectFrom("cvs")
						.select("cvs.id")
						.whereRef("cvs.userId", "=", "candidates.userId")
						.where("cvs.removedAt", "is", null),
				),
			)
			.executeTakeFirst();
		const parsed = OnboardedCandidateSchema.safeParse(row);
		if (!parsed.success) return null;
		return parsed.data;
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
	 * Changes some of a candidate's profile, as their profile page saves it field by field and
	 * onboarding step by step; what the patch leaves out is kept: { github: null } clears their
	 * GitHub and nothing else. One upsert, so the first patch, onboarding's first step, makes the row.
	 *
	 * The database checks a row's NOT NULL columns before it looks for a conflict, so the insert must
	 * have a place even when it will only update. A patch that names none takes the row's own; with no
	 * row there is none, and it fails, as saving to a candidate who has not started is a bug:
	 *   no row, { phone, locationId }  → the row, with the rest empty
	 *   a row,  { github }             → the row, its GitHub changed
	 *   no row, { github }             → throws
	 */
	async patch(userId: UserId, patch: Partial<CandidateProfile>): Promise<Candidate> {
		const values = CandidateProfileSchema.partial().parse(patch);
		const now = Date.now();
		const row = await db
			.insertInto("candidates")
			.values((eb) => ({
				userId,
				...values,
				locationId:
					values.locationId ??
					eb.selectFrom("candidates").select("locationId").where("userId", "=", userId),
				createdAt: now,
				updatedAt: now,
			}))
			.onConflict((conflict) =>
				conflict.column("userId").doUpdateSet({ ...values, updatedAt: now }),
			)
			.returningAll()
			.executeTakeFirstOrThrow();
		return CandidateSchema.parse(row);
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
