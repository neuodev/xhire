import { z } from "zod";

/** The sources screening reads, each scored by its own algorithm in docs/algorithm/. */
export const SCREENING_SOURCES = ["linkedin", "cv", "github"] as const;

/** LinkedIn's criteria (docs/algorithm/linkedin.md, "The scorecard"). */
export const LINKEDIN_CRITERIA = [
	"experience-relevance",
	"accomplishments",
	"stability",
	"completeness",
	"recommendations",
	"activity",
] as const;

/** LinkedIn's red flags (docs/algorithm/linkedin.md, "Red flags"). */
export const LINKEDIN_FLAGS = [
	"new-profile",
	"job-hopping",
	"gap",
	"silent-profile",
	"low-effort-photo",
	"experience-mismatch",
] as const;

/**
 * Why a LinkedIn earned no score: the candidate gave none, we could not read it, or it had too
 * little on it (fewer than 50 points available).
 */
export const LINKEDIN_SILENCES = ["no-linkedin", "unreadable", "too-little"] as const;

/**
 * One criterion of the scorecard, as the recruiter sees it: what we found and how much it
 * weighs. Its points are weight × share: 35 × 0.8 = 28.
 */
const CriterionSchema = z.strictObject({
	criterion: z.enum(LINKEDIN_CRITERIA),
	weight: z.number().int().positive(),
	/** From 0 to 1; null when there was nothing to read, so its weight left the total. */
	share: z.number().min(0).max(1).nullable(),
	/**
	 * The option that fits best, such as "same-role", "duties" or "36-months-or-more"; null
	 * when skipped.
	 */
	finding: z.string().nullable(),
});

/**
 * A red flag, with the facts behind it: { from: "2021-04", to: "2022-01", months: 9 } for a
 * gap.
 */
const FlagSchema = z.strictObject({
	flag: z.enum(LINKEDIN_FLAGS),
	facts: z.record(z.string(), z.union([z.string(), z.number()])),
});

/** One recommendation and what it is worth: its quality times the cap its relationship sets. */
const RecommendationSchema = z.strictObject({
	/** Null when LinkedIn does not name them. */
	writer: z.string().nullable(),
	relationship: z.string(),
	quality: z.string(),
	worth: z.number().min(0).max(1),
});

export const LinkedinReportSchema = z.strictObject({
	silence: z.enum(LINKEDIN_SILENCES).nullable(),
	criteria: z.array(CriterionSchema),
	flags: z.array(FlagSchema),
	recommendations: z.array(RecommendationSchema),
	/**
	 * Clef's probability for every option of every question it answered, by question id:
	 * { "experience-relevance": { "same-role": 0.4, "same-role-junior": 0.6, … } }.
	 */
	answers: z.record(z.string(), z.record(z.string(), z.number())),
	/** Everything we read, exactly as Clef read it; empty when nothing was read. */
	read: z.string(),
});

export type LinkedinReport = z.infer<typeof LinkedinReportSchema>;

/**
 * What screening one source of an application found. Only LinkedIn is screened so far, so the
 * report is LinkedIn's; the CV's and GitHub's join it as a union on `source`.
 */
export const ScreeningSchema = z.strictObject({
	applicationId: z.uuid(),
	source: z.enum(SCREENING_SOURCES),
	version: z.number().int().positive(),
	/**
	 * Out of 100; null when the source gave too little to score fairly, high or low, and the
	 * report's `silence` says why.
	 */
	score: z.number().int().min(0).max(100).nullable(),
	report: LinkedinReportSchema,
	createdAt: z.number().int(),
});

export type Screening = z.infer<typeof ScreeningSchema>;
