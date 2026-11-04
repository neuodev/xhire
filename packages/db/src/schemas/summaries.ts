import { ApplicationIdSchema, INTERVIEW_KINDS } from "@xhire/common";
import { z } from "zod";

import { ANALYSIS_SOURCES } from "@/schemas/analyses";

/** What each stage found, written for the recruiter to read (the summaries table). */

/** What a summary is of: each source analysis reads, and each interview. */
export const SUMMARY_SUBJECTS = [...ANALYSIS_SOURCES, ...INTERVIEW_KINDS] as const;

/** One summary of an application. */
export const SummarySchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	subject: z.enum(SUMMARY_SUBJECTS),
	/** The version of the prompt that wrote it. */
	version: z.int().positive(),
	text: z.string().min(1),
	/** When it was written, in ms since the epoch. */
	createdAt: z.int(),
});

/** See SummarySchema. */
export type Summary = z.infer<typeof SummarySchema>;
