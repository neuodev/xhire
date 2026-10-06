import { OrgIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import type { Location } from "@/schemas/locations";
import type { ChosenSkill } from "@/schemas/skills";

export const JOB_STATUSES = ["draft", "open", "closed"] as const;
export const SENIORITIES = ["intern", "junior", "mid", "senior", "lead", "principal"] as const;
export const EMPLOYMENT_TYPES = ["full-time", "part-time", "contract", "internship"] as const;
export const WORKPLACES = ["on-site", "hybrid", "remote"] as const;

// A job's public code: seven base62 characters, as the jobs table checks.
export const JOB_CODE = /^[0-9A-Za-z]{7}$/;

export const JobSchema = z.strictObject({
	id: z.uuid(),
	orgId: OrgIdSchema,
	code: z.string().regex(JOB_CODE),
	createdBy: UserIdSchema,
	status: z.enum(JOB_STATUSES),
	role: z.string().nullable(),
	description: z.string().nullable(),
	seniority: z.enum(SENIORITIES).nullable(),
	employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
	workplace: z.enum(WORKPLACES).nullable(),
	locationId: z.uuid().nullable(),
	assessmentId: z.uuid().nullable(),
	createdAt: z.int(),
	updatedAt: z.int(),
	publishedAt: z.int().nullable(),
	closedAt: z.int().nullable(),
});

export type Job = z.infer<typeof JobSchema>;

// A job with everything it is drafted from: what the job form shows and the MCP tools return.
export type JobDetails = Job & {
	skills: ChosenSkill[];
	location: Location | null;
	assessmentFocus: string | null;
};

// A job as the jobs list shows it: with its skills, in order.
export type ListedJob = Job & { skills: ChosenSkill[] };

// A page of the jobs list, and the id of the job the next page starts at; null after the last.
export type JobPage = { jobs: ListedJob[]; next: string | null };

// The fields our agent drafts. The rest are set by the lifecycle (publish, close).
export const DRAFT_FIELDS = [
	"role",
	"description",
	"seniority",
	"employmentType",
	"workplace",
	"locationId",
	"assessmentId",
] as const;

// The fields a job needs before it can be published. Not its assessment, for now.
export const PUBLISH_FIELDS = [
	"role",
	"description",
	"seniority",
	"employmentType",
	"workplace",
	"locationId",
] as const;

export type JobPatch = Partial<Pick<Job, (typeof DRAFT_FIELDS)[number]>>;

// What a draft still lacks before it can be published.
export type Missing = (typeof PUBLISH_FIELDS)[number] | "skills";

// A whole draft as the recruiter's form saves it: every field (null for undecided), including
// where the job is based, and its skills in order. Its assessment is left as it is.
export type Draft = Required<Omit<JobPatch, "assessmentId">> & {
	skillIds: readonly string[];
};

export type PublishResult =
	| { published: true; job: Job }
	| { published: false; missing: Missing[] };
