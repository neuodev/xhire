import {
	AssessmentIdSchema,
	type JobId,
	JobIdSchema,
	LocationIdSchema,
	OrgIdSchema,
	QuestionIdSchema,
	type SkillId,
	SkillIdSchema,
	UserIdSchema,
} from "@xhire/common";
import { z } from "zod";

import type { JobApplicationState } from "@/schemas/applications";
import type { Location } from "@/schemas/locations";
import type { ChosenSkill } from "@/schemas/skills";

/**
 * Everything in D1 the job workflow needs to rebuild its Temporal state after a restart, as
 * Jobs.readFullState reads it in one query: each of the job's applications, read as its own workflow
 * reads it, so the two can only agree on how far a candidate has got, with what keeps the job and it in
 * step.
 */
export type JobFullState = { applications: JobApplicationState[] };

export const JOB_STATUSES = ["draft", "open", "closed"] as const;
export const SENIORITIES = ["intern", "junior", "mid", "senior", "lead", "principal"] as const;
export const EMPLOYMENT_TYPES = ["full-time", "part-time", "contract", "internship"] as const;
export const WORKPLACES = ["on-site", "hybrid", "remote"] as const;

/** A job's public code: seven base62 characters, as the jobs table checks. */
export const JOB_CODE = /^[0-9A-Za-z]{7}$/;

export const JobSchema = z.strictObject({
	id: JobIdSchema,
	orgId: OrgIdSchema,
	code: z.string().regex(JOB_CODE),
	createdBy: UserIdSchema,
	status: z.enum(JOB_STATUSES),
	role: z.string().nullable(),
	description: z.string().nullable(),
	seniority: z.enum(SENIORITIES).nullable(),
	employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
	workplace: z.enum(WORKPLACES).nullable(),
	locationId: LocationIdSchema.nullable(),
	assessmentId: AssessmentIdSchema.nullable(),
	questionId: QuestionIdSchema.nullable(),
	createdAt: z.int(),
	updatedAt: z.int(),
	publishedAt: z.int().nullable(),
	closedAt: z.int().nullable(),
});

export type Job = z.infer<typeof JobSchema>;

/** A job with everything it is drafted from: what the job form shows and the MCP tools return. */
export type JobDetails = Job & {
	skills: ChosenSkill[];
	location: Location | null;
	assessmentFocus: string | null;
};

/** A job as the jobs list shows it: with its skills, in order. */
export type ListedJob = Job & { skills: ChosenSkill[] };

/** A page of the jobs list, and the id of the job the next page starts at; null after the last. */
export type JobPage = { jobs: ListedJob[]; next: JobId | null };

/** The most places, and the most skills, a candidate can filter the open jobs by at once. */
export const MAX_FILTER_PLACES = 10;
export const MAX_FILTER_SKILLS = 10;

/**
 * What a candidate narrows the open jobs to. Within a filter any value chosen will do; across
 * filters every one set must hold; an empty filter leaves that side open. So
 * { seniorities: ["mid", "senior"], workplaces: ["remote"], skillIds: [react, go] } keeps the
 * remote jobs for a mid or senior asking for React or Go, at any employment type, anywhere. A
 * place keeps the jobs there and, for a governorate, in its districts: Cairo keeps a job in
 * Nasr City.
 */
export const OpeningFiltersSchema = z.strictObject({
	seniorities: z.array(z.enum(SENIORITIES)),
	employmentTypes: z.array(z.enum(EMPLOYMENT_TYPES)),
	workplaces: z.array(z.enum(WORKPLACES)),
	locationIds: z.array(LocationIdSchema).max(MAX_FILTER_PLACES),
	skillIds: z.array(SkillIdSchema).max(MAX_FILTER_SKILLS),
});

export type OpeningFilters = z.infer<typeof OpeningFiltersSchema>;

/** Every open job. */
export const NO_FILTERS: OpeningFilters = {
	seniorities: [],
	employmentTypes: [],
	workplaces: [],
	locationIds: [],
	skillIds: [],
};

/** The fields a draft sets. The rest are set by the lifecycle (publish, close). */
export const DRAFT_FIELDS = [
	"role",
	"description",
	"seniority",
	"employmentType",
	"workplace",
	"locationId",
	"assessmentId",
	"questionId",
] as const;

/** The fields a job needs before it can be published. */
export const PUBLISH_FIELDS = [
	"role",
	"description",
	"seniority",
	"employmentType",
	"workplace",
	"locationId",
	"assessmentId",
	"questionId",
] as const;

export type JobPatch = Partial<Pick<Job, (typeof DRAFT_FIELDS)[number]>>;

/** What a draft still lacks before it can be published: a field, its skills, or a check to grade. */
export type Missing = (typeof PUBLISH_FIELDS)[number] | "skills" | "rubric";

/**
 * A whole draft as the recruiter's form saves it: every field (null for undecided), including
 * where the job is based, and its skills in order. Its assessment and question are left as they
 * are.
 */
export type Draft = Required<Omit<JobPatch, "assessmentId" | "questionId">> & {
	skillIds: readonly SkillId[];
};

export type PublishResult =
	| { published: true; job: Job }
	| { published: false; missing: Missing[] };
