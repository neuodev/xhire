import { ApplicationIdSchema, STAGES } from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";

/**
 * What stops a candidate moving on from a stage, whatever else their score says: a GitHub or a
 * LinkedIn with nothing on it.
 */
export const SCORE_FLAGS = ["empty-github", "empty-linkedin"] as const;

/** What one question came to. */
const ScorePartSchema = z.strictObject({
	/** The question: "experience-relevance". */
	id: z.string(),
	/** How many of the rubric's 100 points it is worth. */
	weight: z.number().positive(),
	/** How good the answer is, from 0 to 1. */
	value: z.number().min(0).max(1),
});

/**
 * What a stage's score came to for an application (the stage_scores table). A flagged candidate
 * scores 0 whatever the rest says:
 *   { stage: "analysis", version: 1, score: 87.5, confidence: 0.8, parts: […], flags: [] }
 *   { stage: "analysis", version: 1, score: 0, confidence: 0.3, parts: […], flags: ["empty-github"] }
 */
export const StageScoreSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	stage: z.enum(STAGES),
	/** The version of the weights that worked it out. */
	version: z.number().int().positive(),
	/** From 0 to 100; null when nothing could be read of the candidate. */
	score: z.number().min(0).max(100).nullable(),
	/** From 0 to 1: how much of the rubric was answered. */
	confidence: z.number().min(0).max(1),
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
