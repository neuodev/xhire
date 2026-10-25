"use client";

import {
	type Assessment,
	type AssessmentPatch,
	MAX_ASSESSMENT_TITLE_LENGTH,
	MAX_CHECK_LENGTH,
	MAX_CHECKS,
	MAX_INSTRUCTIONS_LENGTH,
	type Missing,
} from "@xhire/db/schemas";
import { useMemo } from "react";
import { z } from "zod";

import { useLinked, useText } from "@/hooks/linked";
import { chooseAssessment, editAssessment, restoreAssessment } from "@/server/assessments";

/** What publishing found missing on the Assessment tab: an assessment, or a check to grade. */
export type AssessmentMissing = Extract<Missing, "assessmentId" | "rubric">;

/** Whether publishing's finding is the Assessment tab's to fix. */
export function isAssessmentMissing(missing: Missing): missing is AssessmentMissing {
	return missing === "assessmentId" || missing === "rubric";
}

/** The schema of what the recruiter edits, its errors in the page's language. */
function useSchema() {
	const text = useText();
	return useMemo(
		() =>
			z.strictObject({
				title: text(MAX_ASSESSMENT_TITLE_LENGTH),
				/** Markdown, from the rich-text editor. */
				instructions: text(MAX_INSTRUCTIONS_LENGTH),
				/** Null only for a company's assessment our AI has not generated yet. */
				durationMinutes: z.int().nullable(),
				/** In order; a blank line is dropped when saved. */
				rubric: z.array(z.string().max(MAX_CHECK_LENGTH)).max(MAX_CHECKS),
			}),
		[text],
	);
}

/** What the recruiter edits, as the form holds it. */
type AssessmentValues = z.infer<ReturnType<typeof useSchema>>;

/** The assessment as the form shows it; empty while the job has none. */
function toValues(assessment: Assessment | null): AssessmentValues {
	if (assessment === null)
		return { title: "", instructions: "", durationMinutes: null, rubric: [] };
	return {
		title: assessment.title,
		instructions: assessment.instructions === null ? "" : assessment.instructions,
		durationMinutes: assessment.durationMinutes,
		rubric: assessment.rubric === null ? [] : assessment.rubric,
	};
}

/**
 * The edit the values make to the assessment as saved: only the fields that changed, the blank
 * checks left out. A field left as stored is never sent, so a curated one longer than a recruiter
 * may set (MAX_DURATION_MINUTES) still saves a new title.
 *
 *   title "Rate limiter", checks ["Returns 429", " "] over "API rate limiter", ["Returns 429"]
 *     → { title: "Rate limiter" }
 */
function toPatch(values: AssessmentValues, saved: AssessmentValues): AssessmentPatch {
	const rubric = values.rubric.map((check) => check.trim()).filter((check) => check !== "");
	const patch: AssessmentPatch = {};
	if (values.title !== saved.title) patch.title = values.title;
	if (values.instructions !== saved.instructions) patch.instructions = values.instructions;
	if (values.durationMinutes !== null && values.durationMinutes !== saved.durationMinutes)
		patch.durationMinutes = values.durationMinutes;
	if (rubric.join("\n") !== saved.rubric.join("\n")) patch.rubric = rubric;
	return patch;
}

/** A draft's assessment, edited by hand as useLinked describes. */
export function useAssessment({
	initial,
	ensureJob,
}: {
	initial: Assessment | null;
	ensureJob(): Promise<string>;
}) {
	return useLinked<Assessment, ReturnType<typeof useSchema>, AssessmentPatch, AssessmentMissing>({
		initial,
		schema: useSchema(),
		toValues,
		toPatch,
		edit: editAssessment,
		choose: chooseAssessment,
		restore: restoreAssessment,
		ensureJob,
	});
}

/** A draft's assessment as it is edited (useAssessment). */
export type DraftAssessment = ReturnType<typeof useAssessment>;
