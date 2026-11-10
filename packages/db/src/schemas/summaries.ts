/** What each stage found, in words, for the recruiter (the summaries table). */
import { ApplicationIdSchema, INTERVIEW_KINDS, LOCALES } from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { ANALYSIS_SOURCES } from "@/schemas/analyses";

/** What a summary is of: each source analysis reads, the assessment, and each interview. */
export const SUMMARY_SUBJECTS = [...ANALYSIS_SOURCES, "assessment", ...INTERVIEW_KINDS] as const;

/** One summary of an application. */
export const SummarySchema = z.strictObject({
	/** The application it summarises. */
	applicationId: ApplicationIdSchema,
	/** What of the application it summarises. */
	subject: z.enum(SUMMARY_SUBJECTS),
	/** The version of the prompt that wrote it. */
	version: z.int().positive(),
	/** What the recruiter reads, in each language it was written in: { ar: "…", en: "…" }. */
	textByLocale: jsonColumn(z.partialRecord(z.enum(LOCALES), z.string().min(1))),
	/** When it was written, in ms since the epoch. */
	createdAt: z.int(),
});

/** See SummarySchema. */
export type Summary = z.infer<typeof SummarySchema>;
