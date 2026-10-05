import type { OrgId, UserId } from "@xhire/common";
import type { Compilable, ExpressionBuilder } from "kysely";
import { z } from "zod";

import { batch, db, rowid, type Tables } from "@/db";
import { visibleTo } from "@/models/assessments";
import { availableTo as locationAvailableTo, selectLocations } from "@/models/locations";
import { selectSkills, availableTo as skillAvailableTo } from "@/models/skills";
import {
	type Draft,
	type Job,
	type JobDetails,
	type JobPatch,
	JobSchema,
	type Missing,
	PUBLISH_FIELDS,
	type PublishResult,
} from "@/schemas/jobs";
import { type Location, LocationSchema } from "@/schemas/locations";
import { type ChosenSkill, chosenSkill, SkillSchema } from "@/schemas/skills";

const FocusSchema = z.strictObject({ focus: z.string() });

// One organization's job.
type Scope = { orgId: OrgId; id: string };

// The organization's draft with this id.
function isOwnDraft(scope: Scope) {
	return (eb: ExpressionBuilder<Tables, "jobs">) =>
		eb.and({ id: scope.id, orgId: scope.orgId, status: "draft" });
}

// Guards every statement of a batch that writes to a draft: the job exists, belongs to the
// organization, and is still a draft. `where((eb) => eb.exists(ownDraft(scope)))`.
function ownDraft(scope: Scope) {
	return db.selectFrom("jobs").select("id").where(isOwnDraft(scope));
}

// The job's row, on its first write. An id taken by another organization's job stays theirs.
function insertJob(scope: Scope, createdBy: UserId, now: number) {
	return db
		.insertInto("jobs")
		.values({ ...scope, createdBy, createdAt: now, updatedAt: now })
		.onConflict((conflict) => conflict.column("id").doNothing());
}

// The statements replacing a draft's skills, in order, each guarded by ownDraft. A skill the
// organization cannot use is left out.
function replaceSkills(scope: Scope, skillIds: readonly string[]): Compilable[] {
	return [
		db
			.deleteFrom("jobSkills")
			.where("jobId", "=", scope.id)
			.where((eb) => eb.exists(ownDraft(scope))),
		...skillIds.map((skillId, position) =>
			db
				.insertInto("jobSkills")
				.columns(["jobId", "skillId", "position"])
				.expression(
					db
						.selectFrom("skills")
						.select((eb) => [
							eb.val(scope.id).as("jobId"),
							"skills.id",
							eb.val(position).as("position"),
						])
						.where("skills.id", "=", skillId)
						.where(skillAvailableTo(scope.orgId))
						.where((eb) => eb.exists(ownDraft(scope))),
				)
				// The same skill twice keeps its first place.
				.onConflict((conflict) => conflict.columns(["jobId", "skillId"]).doNothing()),
		),
	];
}

export class Jobs {
	// An empty draft, which our agent then fills in with the recruiter.
	async create(orgId: OrgId, createdBy: UserId): Promise<Job> {
		const row = await insertJob({ orgId, id: crypto.randomUUID() }, createdBy, Date.now())
			.returningAll()
			.executeTakeFirst();
		return JobSchema.parse(row);
	}

	// Makes sure the organization has a draft with this id, creating it empty when there is no
	// job with this id yet. A job exists only once something is written to it, so the first
	// write calls this. False when the id is taken by another organization's job, or by a job
	// that is no longer a draft.
	async ensure(orgId: OrgId, createdBy: UserId, id: string): Promise<boolean> {
		const scope = { orgId, id };
		await insertJob(scope, createdBy, Date.now()).execute();
		return (await ownDraft(scope).executeTakeFirst()) !== undefined;
	}

	async get(orgId: OrgId, id: string): Promise<Job | null> {
		const row = await db
			.selectFrom("jobs")
			.selectAll()
			.where("id", "=", id)
			.where("orgId", "=", orgId)
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	// The organization's job with its skills, location and assessment focus. Null when the
	// organization has no job with this id.
	async details(orgId: OrgId, id: string): Promise<JobDetails | null> {
		const job = await this.get(orgId, id);
		if (job === null) return null;

		const [skills, location, assessmentFocus] = await Promise.all([
			this.skills(job.id),
			this.location(job.locationId),
			this.assessmentFocus(orgId, job.assessmentId),
		]);
		return { ...job, skills, location, assessmentFocus };
	}

	// An open job, from any organization: what the public job page shows.
	async getOpen(id: string): Promise<Job | null> {
		const row = await db
			.selectFrom("jobs")
			.selectAll()
			.where("id", "=", id)
			.where("status", "=", "open")
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	// The organization's jobs, newest first.
	async list(orgId: OrgId): Promise<Job[]> {
		const rows = await db
			.selectFrom("jobs")
			.selectAll()
			.where("orgId", "=", orgId)
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		return z.array(JobSchema).parse(rows);
	}

	// Changes a draft's fields; fields the patch leaves out are kept. Null when the
	// organization has no draft with this id, or the location or assessment is not one it can
	// use.
	async update(orgId: OrgId, id: string, patch: JobPatch): Promise<Job | null> {
		const { locationId, assessmentId } = patch;
		const row = await db
			.updateTable("jobs")
			.set({
				role: patch.role,
				description: patch.description,
				seniority: patch.seniority,
				employmentType: patch.employmentType,
				workplace: patch.workplace,
				locationId,
				assessmentId,
				updatedAt: Date.now(),
			})
			.where(isOwnDraft({ orgId, id }))
			.where(canUseLocation(orgId, locationId))
			.where(canUseAssessment(orgId, assessmentId))
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	// A job's skills, in the order the recruiter listed them. Takes only the job's id: the
	// caller has already loaded the job through get() or getOpen(), which scope it.
	async skills(jobId: string): Promise<ChosenSkill[]> {
		const rows = await selectSkills()
			.innerJoin("jobSkills", "jobSkills.skillId", "skills.id")
			.where("jobSkills.jobId", "=", jobId)
			.orderBy("jobSkills.position")
			.execute();
		return z.array(SkillSchema).parse(rows).map(chosenSkill);
	}

	// Replaces a draft's skills, in order. False when the organization has no draft with this
	// id; the skills of a published job are frozen.
	async setSkills(orgId: OrgId, id: string, skillIds: readonly string[]): Promise<boolean> {
		const scope = { orgId, id };
		const [touched] = await batch([
			db.updateTable("jobs").set({ updatedAt: Date.now() }).where(isOwnDraft(scope)),
			...replaceSkills(scope, skillIds),
		]);
		// Every statement is guarded by ownDraft, so the touch's row count says which case it was.
		return touched?.changes === 1;
	}

	// Saves a whole draft in one atomic batch, creating the job if this is its first save: all
	// of it or, for anything but the organization's draft, none of it. False in that case. The
	// draft's assessment is left as it is.
	async saveDraft({
		orgId,
		createdBy,
		id,
		draft,
	}: {
		orgId: OrgId;
		createdBy: UserId;
		id: string;
		draft: Draft;
	}): Promise<boolean> {
		const now = Date.now();
		const scope = { orgId, id };

		const update = db
			.updateTable("jobs")
			.set({
				role: draft.role,
				description: draft.description,
				seniority: draft.seniority,
				employmentType: draft.employmentType,
				workplace: draft.workplace,
				locationId: usableLocation(orgId, draft.locationId),
				updatedAt: now,
			})
			.where(isOwnDraft(scope));

		const queries: Compilable[] = [
			insertJob(scope, createdBy, now),
			update,
			...replaceSkills(scope, draft.skillIds),
		];
		const results = await batch(queries);
		// The job update says whether this was the organization's draft.
		return results.at(queries.indexOf(update))?.changes === 1;
	}

	// Opens a complete draft to candidates. Null when the organization has no draft with
	// this id; otherwise either the published job or what the draft still lacks.
	async publish(orgId: OrgId, id: string): Promise<PublishResult | null> {
		const job = await this.get(orgId, id);
		if (job === null || job.status !== "draft") return null;

		const skills = await this.skills(id);
		// A remote job open anywhere has no location.
		const missing: Missing[] = PUBLISH_FIELDS.filter(
			(key) => job[key] === null && !(key === "locationId" && job.workplace === "remote"),
		);
		if (skills.length === 0) missing.push("skills");
		if (missing.length > 0) return { published: false, missing };

		const now = Date.now();
		const row = await db
			.updateTable("jobs")
			.set({ status: "open", publishedAt: now, updatedAt: now })
			.where(isOwnDraft({ orgId, id }))
			.returningAll()
			.executeTakeFirst();
		// Published by a concurrent call between the read above and this write.
		if (row === undefined) return null;
		return { published: true, job: JobSchema.parse(row) };
	}

	// Stops an open job from taking applications. Null when the organization has no open job
	// with this id.
	async close(orgId: OrgId, id: string): Promise<Job | null> {
		const now = Date.now();
		const row = await db
			.updateTable("jobs")
			.set({ status: "closed", closedAt: now, updatedAt: now })
			.where("id", "=", id)
			.where("orgId", "=", orgId)
			.where("status", "=", "open")
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	private async location(id: string | null): Promise<Location | null> {
		if (id === null) return null;
		// The foreign key guarantees the row.
		const row = await selectLocations().where("locations.id", "=", id).executeTakeFirst();
		return LocationSchema.parse(row);
	}

	private async assessmentFocus(orgId: OrgId, id: string | null): Promise<string | null> {
		if (id === null) return null;
		// update() only links an assessment the organization can see.
		const row = await db
			.selectFrom("assessments")
			.select("focus")
			.where("id", "=", id)
			.where(visibleTo(orgId))
			.executeTakeFirst();
		return FocusSchema.parse(row).focus;
	}
}

// The locations an organization can use with this id: one, or none.
function locationsAvailable(orgId: OrgId, locationId: string) {
	return db
		.selectFrom("locations")
		.select("locations.id")
		.where("locations.id", "=", locationId)
		.where(locationAvailableTo(orgId));
}

// A job may point only at a location its organization can use: ours, or its own.
function canUseLocation(orgId: OrgId, locationId: string | null | undefined) {
	return (eb: ExpressionBuilder<Tables, "jobs">) => {
		if (typeof locationId !== "string") return eb.lit(true);
		return eb.exists(locationsAvailable(orgId, locationId));
	};
}

// The location a save links: the one given if the organization can use it, otherwise none.
function usableLocation(orgId: OrgId, locationId: string | null) {
	if (locationId === null) return null;
	return locationsAvailable(orgId, locationId);
}

// A job may point only at an assessment it can see: its organization's own or the library's.
function canUseAssessment(orgId: OrgId, assessmentId: string | null | undefined) {
	return (eb: ExpressionBuilder<Tables, "jobs">) => {
		if (typeof assessmentId !== "string") return eb.lit(true);
		return eb.exists(
			db
				.selectFrom("assessments")
				.select("id")
				.where("id", "=", assessmentId)
				.where(visibleTo(orgId)),
		);
	};
}
