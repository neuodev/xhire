import { type OrgId, OrgIdSchema, type UserId, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { json } from "@/schemas/names";

/** The work a curated assessment mainly tests; everything else it touches goes in its tags. */
export const CATEGORIES = [
	"backend",
	"frontend",
	"full-stack",
	"mobile",
	"devops",
	"security",
	"ai-engineering",
	"ml",
	"deep-learning",
	"nlp",
	"computer-vision",
	"data-science",
	"data-engineering",
	"data-analytics",
] as const;

/** easy fits a junior, medium a mid-level engineer, hard a senior. */
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;

/** Whether one of ours reaches recruiters: only a published one does. */
export const CURATED_STATUSES = ["draft", "published"] as const;

/** One of CURATED_STATUSES. */
export type CuratedStatus = (typeof CURATED_STATUSES)[number];

/** The levels a brief may name itself for. */
const LEVELS = ["junior", "mid", "senior"] as const;

/** What else a curated assessment touches, from one list so search stays consistent. */
export const TAGS = [
	// Interfaces
	"rest-api",
	"graphql",
	"grpc",
	"websockets",
	"cli",
	"web-ui",
	"mobile-ui",
	// Data
	"sql",
	"data-modelling",
	"file-import",
	"etl",
	"streaming",
	"search",
	"caching",
	"analytics",
	"data-visualisation",
	// Backend
	"auth",
	"payments",
	"money",
	"scheduling",
	"background-jobs",
	"queues",
	"rate-limiting",
	"idempotency",
	"concurrency",
	"transactions",
	"event-driven",
	"distributed-systems",
	"real-time",
	"offline-first",
	"notifications",
	"geolocation",
	"time-zones",
	"pagination",
	"validation",
	"observability",
	"performance",
	"third-party-api",
	// Frontend
	"state-management",
	"forms",
	"accessibility",
	"responsive-design",
	"animation",
	// AI and ML
	"llm",
	"rag",
	"agents",
	"tool-calling",
	"prompt-engineering",
	"llm-evaluation",
	"embeddings",
	"fine-tuning",
	"classification",
	"recommendation",
	"forecasting",
	"nlp",
	"computer-vision",
	"deep-learning",
	"mlops",
	"model-evaluation",
	"feature-engineering",
	"time-series",
	// Data science
	"statistics",
	"ab-testing",
	"data-cleaning",
	// DevOps
	"docker",
	"kubernetes",
	"ci-cd",
	"infrastructure-as-code",
	"monitoring",
	"cloud",
	// Quality and security
	"testing",
	"test-plan",
	"e2e-testing",
	"security",
	"encryption",
	// Computing
	"algorithms",
	"graphs",
	"parsing",
	"simulation",
	"game-logic",
] as const;

/**
 * A data file's path in the source repository, kept as is in the assessment's folder:
 * `data/sales.csv`. It must stay in that folder: `/etc/passwd`, `../x.csv` and `data//x.csv` fail.
 */
const DataFileSchema = z
	.string()
	.refine((file) => file.split("/").every((segment) => !["", ".", ".."].includes(segment)));

/** A curated assessment, as its assessment.json holds it and indexing writes it. */
export const CuratedAssessmentSchema = z.strictObject({
	id: z.uuid(),
	title: z.string(),
	/** One sentence: what it asks for and what it tests. */
	focus: z.string(),
	/** Markdown, the task the candidate reads. */
	instructions: z.string(),
	/** Our estimate for an engineer at its difficulty. */
	durationMinutes: z.int().positive(),
	category: z.enum(CATEGORIES),
	difficulty: z.enum(DIFFICULTIES),
	tags: z.array(z.enum(TAGS)),
	/** The levels its brief names; empty when it names none. */
	levels: z.array(z.enum(LEVELS)),
	/** The grader's checks; never shown to the candidate. */
	rubric: z.array(z.string()),
	/** How well it holds up as a take-home, from 1 to 5. */
	quality: z.int().min(1).max(5),
	/** The take-home it was rewritten from. */
	url: z.url(),
	/** The data files the candidate receives; empty when there are none. */
	dataFiles: z.array(DataFileSchema),
});

/** A curated assessment, as its assessment.json holds it. */
export type CuratedAssessment = z.infer<typeof CuratedAssessmentSchema>;

/** A curated assessment to index: its assessment.json, and the folder it sits in. */
export type NewCuratedAssessment = CuratedAssessment & { slug: string };

/** When a row was added and last changed, in milliseconds. */
const timestamps = { createdAt: z.int(), updatedAt: z.int() };

/** An assessment.json's fields, which the rows below reuse. */
const { shape } = CuratedAssessmentSchema;

/**
 * A company's own, made by one of its recruiters: a copy of one of ours (basedOn), or made from
 * scratch, whose content is null until our AI has generated it.
 */
const CompanyRowSchema = z.strictObject({
	id: z.uuid(),
	orgId: OrgIdSchema,
	createdBy: UserIdSchema,
	basedOn: z.uuid().nullable(),
	title: z.string(),
	focus: z.string(),
	instructions: z.string().nullable(),
	durationMinutes: z.int().positive().nullable(),
	slug: z.null(),
	url: z.null(),
	status: z.null(),
	category: shape.category.nullable(),
	difficulty: shape.difficulty.nullable(),
	tags: json(shape.tags).nullable(),
	rubric: json(shape.rubric).nullable(),
	dataFiles: json(shape.dataFiles).nullable(),
	quality: z.null(),
	...timestamps,
});

/**
 * One of ours recruiters choose from; its lists are JSON text. One we wrote has no folder (`slug`)
 * or `url`. Its assessment.json's levels are not kept: its level follows its difficulty.
 */
const PublishedRowSchema = CuratedAssessmentSchema.omit({ levels: true }).extend({
	orgId: z.null(),
	createdBy: z.null(),
	basedOn: z.null(),
	slug: z.string().nullable(),
	url: shape.url.nullable(),
	status: z.literal("published"),
	tags: json(shape.tags),
	rubric: json(shape.rubric),
	dataFiles: json(shape.dataFiles),
	...timestamps,
});

/** One of ours not yet published, or taken back; it may lack what publishing needs. */
const DraftRowSchema = PublishedRowSchema.extend({
	status: z.literal("draft"),
	instructions: shape.instructions.nullable(),
	durationMinutes: shape.durationMinutes.nullable(),
	category: shape.category.nullable(),
	difficulty: shape.difficulty.nullable(),
	quality: shape.quality.nullable(),
});

/** One of ours, published or a draft. */
export const CuratedRowSchema = z.union([PublishedRowSchema, DraftRowSchema]);

/** One of ours, as its row holds it. */
export type CuratedRow = z.infer<typeof CuratedRowSchema>;

/** A row of any kind; each carries only its own columns, as the table's CHECK keeps them. */
export const AssessmentSchema = z.union([CompanyRowSchema, PublishedRowSchema, DraftRowSchema]);

/** An assessment of any kind, as its row holds it. */
export type Assessment = z.infer<typeof AssessmentSchema>;

/** What a list of assessments shows of each; its instructions and rubric are read one by one. */
const SUMMARY = {
	id: true,
	orgId: true,
	createdBy: true,
	title: true,
	focus: true,
	durationMinutes: true,
	category: true,
	difficulty: true,
	tags: true,
	quality: true,
} as const;

/** An assessment in brief; a job keeps one of ours taken back to a draft, so drafts too. */
export const AssessmentSummarySchema = z.union([
	CompanyRowSchema.pick(SUMMARY),
	PublishedRowSchema.pick(SUMMARY),
	DraftRowSchema.pick(SUMMARY),
]);

/** An assessment as the library lists it. */
export type AssessmentSummary = z.infer<typeof AssessmentSummarySchema>;

/** The columns a summary reads. */
export const SUMMARY_COLUMNS = CompanyRowSchema.pick(SUMMARY).keyof().options;

/** Where the curated assessments sit in R2, one folder each by slug. */
export const CURATED_FOLDER = "assessments/curated";

/** A curated assessment's file in R2: assessments/curated/<slug>/<path>. */
export function curatedFile(slug: string, path: string): string {
	return `${CURATED_FOLDER}/${slug}/${path}`;
}

/** The most checks an assessment grades against; our longest rubric has 19. */
export const MAX_CHECKS = 25;

/** The most characters in one check; our longest has 288. */
export const MAX_CHECK_LENGTH = 300;

/** The most characters in an assessment's title. */
export const MAX_ASSESSMENT_TITLE_LENGTH = 120;

/** The most characters in the instructions; our longest has about 9,400. */
export const MAX_INSTRUCTIONS_LENGTH = 20_000;

/** The shortest time an assessment may ask for, in minutes. */
export const MIN_DURATION_MINUTES = 30;

/** The longest time an assessment may ask for, in minutes: 16 hours. */
export const MAX_DURATION_MINUTES = 960;

/**
 * An edit to an assessment: each field it sets replaces what is stored, and those it leaves out are
 * kept. The rubric is replaced whole, in its new order; empty, nothing is graded yet.
 *
 *   { title: "Rate limiter", rubric: ["Returns 429", "Refills at 1 token per second"] }
 */
export const AssessmentPatchSchema = z.strictObject({
	title: z.string().trim().min(1).max(MAX_ASSESSMENT_TITLE_LENGTH).optional(),
	focus: z.string().trim().min(1).optional(),
	instructions: z.string().trim().min(1).max(MAX_INSTRUCTIONS_LENGTH).optional(),
	durationMinutes: z.int().min(MIN_DURATION_MINUTES).max(MAX_DURATION_MINUTES).optional(),
	rubric: z.array(z.string().trim().min(1).max(MAX_CHECK_LENGTH)).max(MAX_CHECKS).optional(),
});

/** A recruiter's edit to an assessment. */
export type AssessmentPatch = z.infer<typeof AssessmentPatchSchema>;

/** A company's assessment to make from scratch; our AI generates its instructions later. */
export type NewAssessment = {
	orgId: OrgId;
	createdBy: UserId;
	title: string;
	focus: string;
	instructions?: string | null;
	durationMinutes?: number | null;
};

/**
 * An admin's edit to one of ours: a recruiter's, plus what only we set. Its text may be emptied,
 * as a draft's is while written; a published one's never is (see Curated.update).
 *   { category: "backend", difficulty: "medium", quality: 4, tags: ["rest-api"] };  { title: "" }
 */
export const CuratedPatchSchema = AssessmentPatchSchema.extend({
	title: z.string().trim().max(MAX_ASSESSMENT_TITLE_LENGTH).optional(),
	focus: z.string().trim().optional(),
	instructions: z.string().trim().max(MAX_INSTRUCTIONS_LENGTH).optional(),
	category: shape.category.optional(),
	difficulty: shape.difficulty.optional(),
	quality: shape.quality.optional(),
	tags: shape.tags.optional(),
});

/** An admin's edit to one of ours. */
export type CuratedPatch = z.infer<typeof CuratedPatchSchema>;

/** What one of ours needs to be published, in the editor's order. */
export const CURATED_REQUIREMENTS = [
	"title",
	"focus",
	"instructions",
	"rubric",
	"category",
	"difficulty",
	"durationMinutes",
	"quality",
] as const;

/** One of CURATED_REQUIREMENTS. */
export type CuratedRequirement = (typeof CURATED_REQUIREMENTS)[number];

/**
 * Whether a requirement's value is missing for publishing: unset, blank text, or no check written.
 *   null → true;  " " → true;  ["", " "] → true;  4 → false;  ["Returns 429"] → false
 */
export function isUnset(value: string | readonly string[] | number | null): boolean {
	if (value === null) return true;
	if (typeof value === "number") return false;
	if (typeof value === "string") return value.trim() === "";
	return value.every((check) => check.trim() === "");
}

/** Publishing one of ours: done, or what it lacks. */
export type CuratedPublishResult =
	| { published: true; assessment: CuratedRow }
	| { published: false; missing: CuratedRequirement[] };

/** One of ours as the admin's list shows it. */
export const CuratedSummarySchema = DraftRowSchema.pick({
	id: true,
	title: true,
	focus: true,
	category: true,
	difficulty: true,
	quality: true,
	updatedAt: true,
}).extend({ status: z.enum(CURATED_STATUSES) });

/** See CuratedSummarySchema. */
export type CuratedSummary = z.infer<typeof CuratedSummarySchema>;

/** The admin's list filters; null for any. */
export type CuratedFilters = {
	query: string;
	status: CuratedStatus | null;
	category: (typeof CATEGORIES)[number] | null;
	difficulty: (typeof DIFFICULTIES)[number] | null;
};

/** The admin's list: the matches, and each status's count. */
export type CuratedList = {
	assessments: CuratedSummary[];
	counts: Record<CuratedStatus, number>;
};

/** Drafts using one of ours, which its edits reach, and published jobs with it or a copy. */
export type CuratedUsage = { drafts: number; published: number };
