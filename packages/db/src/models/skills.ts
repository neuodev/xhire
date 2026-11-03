import { newSkillId, type OrgId, type SkillId, searchable } from "@xhire/common";
import { type ExpressionBuilder, sql } from "kysely";
import { z } from "zod";

import { db, matchRank, type Tables } from "@/db";
import { allNames, typedName } from "@/schemas/names";
import { type Skill, SkillSchema } from "@/schemas/skills";

/** How many skills a search returns: enough to pick from, few enough to scan. */
const SEARCH_LIMIT = 10;

/**
 * What an organization can use: our catalogue, and the skills it added itself. Without an
 * organization (a candidate), our catalogue only.
 */
export function availableTo(orgId: OrgId | null) {
	return (eb: ExpressionBuilder<Tables, "skills">) => {
		if (orgId === null) return eb("skills.orgId", "is", null);
		return eb.or([eb("skills.orgId", "is", null), eb("skills.orgId", "=", orgId)]);
	};
}

/** Skills as SkillSchema reads them. */
export function selectSkills() {
	return db
		.selectFrom("skills")
		.select([
			"skills.id",
			"skills.kind",
			"skills.orgId",
			"skills.name",
			"skills.aliases",
			"skills.iconUrl",
		]);
}

export class Skills {
	/**
	 * A skill the organization can use; null for an unknown id or another's custom skill. With
	 * orgId null (a candidate), a skill from our catalogue only.
	 */
	async get(orgId: OrgId | null, id: SkillId): Promise<Skill | null> {
		const row = await selectSkills()
			.where("skills.id", "=", id)
			.where(availableTo(orgId))
			.executeTakeFirst();
		return row === undefined ? null : SkillSchema.parse(row);
	}

	/**
	 * The skills matching what the user typed, best first: a match at the start of a name, then
	 * at the start of a word, then anywhere; the shortest name first among equals, so "React"
	 * comes before "React Native". With nothing typed, the skills the organization's jobs ask
	 * for (see recent()). With orgId null (a candidate), our catalogue only, and with nothing
	 * typed, the skills open jobs ask for most (see inDemand()).
	 */
	async search(orgId: OrgId | null, query: string): Promise<Skill[]> {
		const text = searchable(query);
		if (text === "") return this.suggested(orgId);

		const rows = await selectSkills()
			.where(availableTo(orgId))
			.where("skills.search", "like", `%${text}%`)
			.orderBy(matchRank("skills.search", text))
			.orderBy(sql`length(skills.name)`)
			.orderBy("skills.search")
			.limit(SEARCH_LIMIT)
			.execute();
		return z.array(SkillSchema).parse(rows);
	}

	/**
	 * What to offer before anything is typed: the organization's recent skills to a recruiter,
	 * the skills in demand to a candidate.
	 */
	private suggested(orgId: OrgId | null): Promise<Skill[]> {
		if (orgId === null) return this.inDemand();
		return this.recent(orgId);
	}

	/**
	 * The skills the organization's jobs ask for, most recently worked on first: what a
	 * recruiter most likely picks again. None for an organization with no skills on its jobs yet.
	 */
	async recent(orgId: OrgId): Promise<Skill[]> {
		const rows = await selectSkills()
			.innerJoin("jobSkills", "jobSkills.skillId", "skills.id")
			.innerJoin("jobs", "jobs.id", "jobSkills.jobId")
			.where("jobs.orgId", "=", orgId)
			.groupBy("skills.id")
			.orderBy(sql`max(jobs.updated_at)`, "desc")
			.limit(SEARCH_LIMIT)
			.execute();
		return z.array(SkillSchema).parse(rows);
	}

	/**
	 * The catalogue skills the most open jobs ask for, the most asked first, then by name: what
	 * a candidate most likely has, and what is worth listing. With React on three open jobs and
	 * Go on one, React comes first; a skill only drafts or closed jobs ask for is left out. None
	 * while no open job asks for a skill.
	 */
	async inDemand(): Promise<Skill[]> {
		const rows = await selectSkills()
			.innerJoin("jobSkills", "jobSkills.skillId", "skills.id")
			.innerJoin("jobs", "jobs.id", "jobSkills.jobId")
			.where("jobs.status", "=", "open")
			.where(availableTo(null))
			.groupBy("skills.id")
			.orderBy(sql`count(*)`, "desc")
			.orderBy("skills.search")
			.limit(SEARCH_LIMIT)
			.execute();
		return z.array(SkillSchema).parse(rows);
	}

	/**
	 * The skill this text names exactly, by its name or one of its aliases; null when none, or
	 * several, do. With orgId null (a candidate), our catalogue only.
	 */
	async find(orgId: OrgId | null, text: string): Promise<Skill | null> {
		const wanted = searchable(text);
		const matches = (await this.search(orgId, text)).filter((skill) =>
			allNames(skill).some((name) => searchable(name) === wanted),
		);
		const match = matches.at(0);
		if (matches.length !== 1 || match === undefined) return null;
		return match;
	}

	/**
	 * The organization's own skill for a name our catalogue lacks, created on first use: typing
	 * the same name again (in any spelling searchable() treats as one) finds the same row.
	 */
	async add(orgId: OrgId, name: string): Promise<Skill> {
		const typed = name.trim();
		const search = searchable(typed);
		if (search === "") throw new Error("A skill needs a name");

		await db
			.insertInto("skills")
			.values({
				id: newSkillId(),
				kind: "custom",
				orgId,
				name: JSON.stringify(typedName(typed)),
				search,
				iconUrl: null,
				createdAt: Date.now(),
			})
			// SQLite matches this target to the partial index only when its condition reads the same
			// as the index's, literal and all.
			.onConflict((conflict) =>
				conflict.columns(["orgId", "search"]).where("kind", "=", sql.lit("custom")).doNothing(),
			)
			.execute();

		const row = await selectSkills()
			.where("skills.kind", "=", "custom")
			.where("skills.orgId", "=", orgId)
			.where("skills.search", "=", search)
			.executeTakeFirst();
		return SkillSchema.parse(row);
	}
}
