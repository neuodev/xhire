import { ApplicationIdSchema, fraction, points, STAGES } from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";

/**
 * What stops a candidate moving on from a stage, whatever else their score says: a GitHub or a
 * LinkedIn with nothing on it.
 */
export const SCORE_FLAGS = ["empty-github", "empty-linkedin"] as const;

/** A score from 0 to 100 points, as whole hundredths of a point: 87.5 is 8,750. */
const PointsSchema = points.schema({ min: points.zero, max: points(100) });

/** A share from 0 to 1, as whole ten-thousandths: 0.8 is 8,000. */
const FractionSchema = fraction.schema({ min: fraction.zero, max: fraction(1) });

/** What one question came to. */
const ScorePartSchema = z.strictObject({
	/** The question: "experience-relevance". */
	id: z.string(),
	/** How many of the rubric's 100 points it is worth. */
	weight: points.schema({ min: points.fromUnits(1), max: points(100) }),
	/** How good the answer is, from 0 to 1. */
	value: FractionSchema,
});

/**
 * What a stage's score came to for an application (the stage_scores table), all in typed whole numbers
 * (@xhire/common, measures.ts). A flagged candidate scores 0 whatever the rest says:
 *   { stage: "analysis", version: 1, score: 8,750, confidence: 8,000, parts: […], flags: [] }
 *   { stage: "analysis", version: 1, score: 0, confidence: 3,000, parts: […], flags: ["empty-github"] }
 */
export const StageScoreSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	stage: z.enum(STAGES),
	/** The version of the weights that worked it out. */
	version: z.number().int().positive(),
	/** Null when nothing could be read of the candidate. */
	score: PointsSchema.nullable(),
	/** How much of the rubric was answered. */
	confidence: FractionSchema,
	parts: z.array(ScorePartSchema),
	flags: z.array(z.enum(SCORE_FLAGS)),
	createdAt: z.number().int(),
});

export type StageScore = z.infer<typeof StageScoreSchema>;

/** A stage_scores row: a StageScore with its lists as JSON text, read and written through jsonColumn. */
export const StageScoreRowSchema = StageScoreSchema.extend({
	parts: jsonColumn(StageScoreSchema.shape.parts),
	flags: jsonColumn(StageScoreSchema.shape.flags),
});
