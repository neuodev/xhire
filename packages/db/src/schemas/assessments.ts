/**
 * Assessments, the take-homes candidates do, of two kinds: curated, ours, which every company
 * chooses from, and custom, a company's own, usually a recruiter's edited copy of a curated one.
 * Both are rows of the one assessments table, told apart by `kind`; this file holds their schemas,
 * the library's assessment.json, the edits recruiters and our admins make, and the submissions
 * candidates make for one, and what evaluating each found.
 */

import { ApplicationIdSchema, AssessmentIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";
import { ConventionalCommitsSchema, judgement, TreeSummarySchema } from "@/schemas/analyses";
import { json } from "@/schemas/names";

/** The work an assessment mainly tests; everything else it touches goes in its tags. */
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

/** An assessment's kind: curated, ours, for every company; custom, a company's own. */
export const ASSESSMENT_KINDS = ["curated", "custom"] as const;

/** One of ASSESSMENT_KINDS. */
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number];

/** Whether a curated assessment reaches recruiters: only a published one does. */
export const CURATED_STATUSES = ["draft", "published"] as const;

/** One of CURATED_STATUSES. */
export type CuratedStatus = (typeof CURATED_STATUSES)[number];

/** The levels a brief may name itself for. */
const LEVELS = ["junior", "mid", "senior"] as const;

/** What else an assessment touches, from one list so search stays consistent. */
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

/** Minutes in an hour: an assessment's time is whole hours, kept in minutes. */
export const MINUTES_PER_HOUR = 60;

/** The shortest time an assessment may ask for, in minutes: 1 hour. */
export const MIN_DURATION_MINUTES = 60;

/** The longest time an assessment may ask for, in minutes: 20 hours. */
export const MAX_DURATION_MINUTES = 1200;

/** A time in minutes, as whole hours from 1 to 20: 240 passes; 270, 0 and 1260 fail. */
const DurationSchema = z
	.int()
	.min(MIN_DURATION_MINUTES)
	.max(MAX_DURATION_MINUTES)
	.multipleOf(MINUTES_PER_HOUR);

/**
 * A curated assessment as the library keeps it, in its folder's assessment.json, which indexing
 * reads.
 */
export const AssessmentFileSchema = z.strictObject({
	id: AssessmentIdSchema,
	title: z.string(),
	/** One sentence: what it asks for and what it tests. */
	focus: z.string(),
	/** Markdown, the task the candidate reads. */
	instructions: z.string(),
	/** Our estimate for an engineer at its difficulty. */
	durationMinutes: DurationSchema,
	category: z.enum(CATEGORIES),
	difficulty: z.enum(DIFFICULTIES),
	tags: z.array(z.enum(TAGS)),
	/**
	 * The levels its brief names; empty when it names none. Not indexed: its level follows its
	 * difficulty.
	 */
	levels: z.array(z.enum(LEVELS)),
	/** The grader's checks; never shown to the candidate. */
	rubric: z.array(z.string()),
	/** How well it holds up as a take-home, from 1 to 5. */
	quality: z.int().min(1).max(5),
	/** The take-home it was rewritten from; null for one with no public source. */
	url: z.url().nullable(),
});

/** A curated assessment as its assessment.json holds it. */
export type AssessmentFile = z.infer<typeof AssessmentFileSchema>;

/**
 * A curated assessment to index: its assessment.json and the folder it sits in. It goes in
 * published, so it needs all a published one does: no empty text, and at least one check.
 */
export const NewCuratedAssessmentSchema = AssessmentFileSchema.extend({
	slug: z.string().min(1),
	title: z.string().min(1),
	focus: z.string().min(1),
	instructions: z.string().min(1),
	rubric: z.array(z.string()).min(1),
});

/** See NewCuratedAssessmentSchema. */
export type NewCuratedAssessment = z.infer<typeof NewCuratedAssessmentSchema>;

/** An assessment.json's fields, which the rows below reuse. */
const shape = AssessmentFileSchema.shape;

/**
 * What an assessment holds whatever its kind, each field unset (null) until written; its lists
 * are JSON text, [] when empty.
 */
const content = {
	id: AssessmentIdSchema,
	title: z.string(),
	focus: z.string(),
	instructions: shape.instructions.nullable(),
	durationMinutes: shape.durationMinutes.nullable(),
	category: shape.category.nullable(),
	difficulty: shape.difficulty.nullable(),
	tags: json(shape.tags),
	rubric: json(shape.rubric),
	/** When it was added, in milliseconds. */
	createdAt: z.int(),
	/** When it last changed, in milliseconds. */
	updatedAt: z.int(),
};

/**
 * A curated assessment not yet published, or taken back: it may lack what publishing needs. One
 * we wrote has no folder (`slug`), one with no public source no `url`; the columns of a custom one
 * are null.
 */
const CuratedDraftSchema = z.strictObject({
	...content,
	kind: z.literal("curated"),
	status: z.literal("draft"),
	slug: z.string().nullable(),
	url: shape.url,
	quality: shape.quality.nullable(),
	orgId: z.null(),
	createdBy: z.null(),
	basedOn: z.null(),
});

/** A curated assessment recruiters choose from, with all they need. */
const CuratedPublishedSchema = CuratedDraftSchema.extend({
	status: z.literal("published"),
	instructions: shape.instructions,
	durationMinutes: shape.durationMinutes,
	category: shape.category,
	difficulty: shape.difficulty,
	quality: shape.quality,
});

/** A curated assessment, ours: published, or a draft. */
export const CuratedAssessmentSchema = z.discriminatedUnion("status", [
	CuratedPublishedSchema,
	CuratedDraftSchema,
]);

/** A curated assessment, as its row holds it. */
export type CuratedAssessment = z.infer<typeof CuratedAssessmentSchema>;

/**
 * A custom assessment, a company's own, made by one of its recruiters: a copy of a curated one
 * (`basedOn`), or made from scratch. The columns of a curated one are null.
 */
export const CustomAssessmentSchema = z.strictObject({
	...content,
	kind: z.literal("custom"),
	status: z.null(),
	slug: z.null(),
	url: z.null(),
	quality: z.null(),
	orgId: OrgIdSchema,
	createdBy: UserIdSchema,
	basedOn: AssessmentIdSchema.nullable(),
});

/** A custom assessment, as its row holds it. */
export type CustomAssessment = z.infer<typeof CustomAssessmentSchema>;

/** An assessment of either kind, as its row holds it, as the models keep each kind. */
export const AssessmentSchema = z.discriminatedUnion("kind", [
	CuratedAssessmentSchema,
	CustomAssessmentSchema,
]);

/** An assessment of either kind. */
export type Assessment = z.infer<typeof AssessmentSchema>;

/** What a list of assessments shows of each; its instructions and rubric are read one by one. */
const SUMMARY = {
	id: true,
	kind: true,
	title: true,
	focus: true,
	durationMinutes: true,
	category: true,
	difficulty: true,
	tags: true,
	quality: true,
} as const;

/** An assessment in brief; a job keeps a curated one taken back to a draft, so drafts too. */
export const AssessmentSummarySchema = z.union([
	CuratedPublishedSchema.pick(SUMMARY),
	CuratedDraftSchema.pick(SUMMARY),
	CustomAssessmentSchema.pick(SUMMARY),
]);

/** An assessment as the library lists it. */
export type AssessmentSummary = z.infer<typeof AssessmentSummarySchema>;

/** The columns a summary reads. */
export const SUMMARY_COLUMNS = CustomAssessmentSchema.pick(SUMMARY).keyof().options;

/** The most checks an assessment grades against; our longest rubric has 19. */
export const MAX_CHECKS = 25;

/** The most characters in one check; our longest has 288. */
export const MAX_CHECK_LENGTH = 300;

/** The most characters in an assessment's title. */
export const MAX_ASSESSMENT_TITLE_LENGTH = 120;

/** The most characters in the instructions; our longest has about 9,400. */
export const MAX_INSTRUCTIONS_LENGTH = 20_000;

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
	durationMinutes: DurationSchema.optional(),
	rubric: z.array(z.string().trim().min(1).max(MAX_CHECK_LENGTH)).max(MAX_CHECKS).optional(),
});

/** A recruiter's edit to an assessment. */
export type AssessmentPatch = z.infer<typeof AssessmentPatchSchema>;

/** A custom assessment to make from scratch; its instructions and time may come later. */
export const NewCustomAssessmentSchema = z.strictObject({
	orgId: OrgIdSchema,
	createdBy: UserIdSchema,
	title: z.string(),
	focus: z.string(),
	instructions: shape.instructions.nullish(),
	durationMinutes: shape.durationMinutes.nullish(),
});

/** See NewCustomAssessmentSchema. */
export type NewCustomAssessment = z.infer<typeof NewCustomAssessmentSchema>;

/**
 * An admin's edit to a curated assessment: a recruiter's, plus what only we set. Its text may be
 * emptied, as a draft's is while written; a published one's never is (see Curated.update).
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

/** An admin's edit to a curated assessment. */
export type CuratedPatch = z.infer<typeof CuratedPatchSchema>;

/** What a curated assessment needs to be published, in the editor's order. */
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

/** Publishing a curated assessment: done, or what it lacks. */
export type CuratedPublishResult =
	| { published: true; assessment: CuratedAssessment }
	| { published: false; missing: CuratedRequirement[] };

/** A curated assessment as the admin's list shows it, a draft or published. */
export const CuratedSummarySchema = CuratedDraftSchema.pick({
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

/** Drafts using a curated one, which its edits reach, and published jobs with it or a copy. */
export type CuratedUsage = { drafts: number; published: number };

/**
 * A public GitHub repository's address, as a submission keeps it, its owner and name captured:
 *   "https://github.com/galal/rate-limiter" → valid
 *   "https://github.com/galal", "https://github.com/galal/x.git", "github.com/galal/x" → invalid
 */
export const GITHUB_REPOSITORY =
	/^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)(?<!\.git)$/;

/** The largest repository a candidate can submit, in MB. */
export const MAX_REPOSITORY_MB = 200;

/**
 * A candidate's submission for their job's assessment (the assessment_submissions table), one per
 * application, from the moment it is assigned until they submit. Times are in ms since the epoch.
 */
export const AssessmentSubmissionSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	/** When the engine assigned it to them. */
	assignedAt: z.int(),
	/** When they first opened it; null until then. */
	openedAt: z.int().nullable(),
	/** When their repository was accepted; null until then. */
	submittedAt: z.int().nullable(),
	/** The public GitHub repository they submitted: https://github.com/galal/rate-limiter. */
	repositoryUrl: z.string().regex(GITHUB_REPOSITORY).nullable(),
	/** When the reminders gave up on them; null while they are not dormant. */
	dormantAt: z.int().nullable(),
});

export type AssessmentSubmission = z.infer<typeof AssessmentSubmissionSchema>;

/**
 * What the candidate reads of their job's assessment: its title, its instructions (Markdown) and
 * the time it asks for, in minutes; never its checks. Instructions and time are null while unset.
 */
export const AssignedAssessmentSchema = z.strictObject({
	title: z.string(),
	instructions: z.string().nullable(),
	durationMinutes: z.int().nullable(),
});

export type AssignedAssessment = z.infer<typeof AssignedAssessmentSchema>;

/** What a submission is graded against: the instructions the candidate read, and the checks. */
export const GradingSchema = z.strictObject({
	instructions: shape.instructions.nullable(),
	rubric: json(shape.rubric),
});

export type Grading = z.infer<typeof GradingSchema>;

/** Why a submission's evaluation was skipped: its archive holds no repository. */
export const ASSESSMENT_SKIP_REASONS = ["unreadable"] as const;

/** A count of what our code measured. */
const CountSchema = z.int().nonnegative();

/**
 * What our code measured on a submission, never Clef: its whole tree, how many of its files Clef
 * read, its latest commits' format, and its history's counts.
 */
const SubmissionSummarySchema = z.strictObject({
	/** What its whole tree says of how it is kept. */
	tree: TreeSummarySchema,
	files: z.strictObject({
		/** Files Clef read whole. */
		read: CountSchema,
		/** Readable files left out for room. */
		unread: CountSchema,
	}),
	commits: z.strictObject({
		/** All the commits on its default branch. */
		total: CountSchema,
		/** The format of the latest commits Clef read, not all of them. */
		conventional: ConventionalCommitsSchema,
	}),
	/** All its pull requests, and how many were merged. */
	pullRequests: z.strictObject({ total: CountSchema, merged: CountSchema }),
	/** All its issues, and how many are closed. */
	issues: z.strictObject({ total: CountSchema, closed: CountSchema }),
});

/**
 * The ids of what Clef is asked about how a submission is built, as its report's `answers` key
 * them: the engine asks and scores them (assessment/questions.ts, scoring/assessment.ts), the
 * recruiter's page and tools read them, in the order declared here. Each rubric check is asked
 * about apart (rubric-n).
 *   answers["pull-requests"] → { focused: 0.6, mixed: 0.4 }
 */
export const SUBMISSION_QUESTIONS = {
	structure: "structure",
	architecture: "architecture",
	testing: "testing",
	errorHandling: "error-handling",
	security: "security",
	docs: "docs",
	commits: "commits",
	pullRequests: "pull-requests",
	issues: "issues",
} as const;

/**
 * Everything evaluating a submission found, with no score. Empty, with summary and prompt null,
 * when it was not read (skipped).
 *
 *   rubric   the checks as Clef was asked them, in order: rubric-1 is the first
 *   answers  Clef's answers by question id: rubric-n, security, …, issues
 *   prompt   the key of the text Clef read
 */
export const AssessmentReportSchema = z.strictObject({
	skipped: z.enum(ASSESSMENT_SKIP_REASONS).nullable(),
	rubric: z.array(z.string()),
	summary: SubmissionSummarySchema.nullable(),
	...judgement,
});

export type AssessmentReport = z.infer<typeof AssessmentReportSchema>;

/** What evaluating an application's submission found (the assessment_evaluations table). */
export const AssessmentEvaluationSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	/** The version of the evaluation that wrote the report. */
	version: z.int().positive(),
	report: AssessmentReportSchema,
	createdAt: z.int(),
});

export type AssessmentEvaluation = z.infer<typeof AssessmentEvaluationSchema>;
