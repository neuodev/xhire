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
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { z } from "zod";

import { type SaveStatus, useFormAutosave } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import { chooseAssessment, editAssessment, restoreAssessment } from "@/server/assessments";

/** What publishing found missing on the Assessment tab: an assessment, or a check to grade. */
export type AssessmentMissing = Extract<Missing, "assessmentId" | "rubric">;

/** Whether publishing's finding is the Assessment tab's to fix. */
export function isAssessmentMissing(missing: Missing): missing is AssessmentMissing {
	return missing === "assessmentId" || missing === "rubric";
}

/** The schema of what the recruiter edits, its errors in the page's language. */
function useSchema() {
	const t = useTranslations("assessment.errors");
	return useMemo(() => {
		const required = t("required");
		const text = (max: number) =>
			z
				.string()
				.trim()
				.min(1, required)
				.max(max, t("tooLong", { max: max.toLocaleString("en-US") }));
		return z.strictObject({
			title: text(MAX_ASSESSMENT_TITLE_LENGTH),
			/** Markdown, from the rich-text editor. */
			instructions: text(MAX_INSTRUCTIONS_LENGTH),
			/** Null only for a company's assessment our AI has not generated yet. */
			durationMinutes: z.int().nullable(),
			/** In order; a blank line is dropped when saved. */
			rubric: z.array(z.string().max(MAX_CHECK_LENGTH)).max(MAX_CHECKS),
		});
	}, [t]);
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

/**
 * A draft's assessment, edited by hand: every change saves itself, and the server answers with
 * the assessment as it now stands, the company's own copy after the first edit of ours. Choosing
 * another or restoring ours saves any edit waiting first, so it never lands on the next one, and
 * a save answering after the switch is ignored. What our agent saves comes in through `take`.
 * `ensureJob` is the draft's id, creating it on a new job's page.
 */
export function useAssessment({
	initial,
	ensureJob,
}: {
	initial: Assessment | null;
	ensureJob(): Promise<string>;
}) {
	const [assessment, setAssessment] = useState(initial);
	const [missing, setMissing] = useState<AssessmentMissing | null>(null);
	/** How many times another assessment took this one's place, so a save sent before is ignored. */
	const switches = useRef(0);

	/** The form, saving each change as an edit; a save answering after a switch is dropped. */
	const form = useForm({
		schema: useSchema(),
		defaults: toValues(initial),
		onSubmit: async (values) => {
			const switched = switches.current;
			const saved = await editAssessment(await ensureJob(), toPatch(values, toValues(assessment)));
			if (switched !== switches.current) return;
			setAssessment(saved);
			setMissing(null);
		},
	});
	const dirty = form.dirty.size > 0;
	const status = useFormAutosave({ dirty, paused: false, submit: form.submit });

	/** Saves the edits waiting, as Publish does first; false when they are invalid. */
	async function flush(): Promise<boolean> {
		if (!dirty) return true;
		return form.submit();
	}

	/**
	 * Takes the assessment as saved elsewhere: by our agent, or by choosing or restoring one. The
	 * same one edited fills the fields not being edited; another one starts the form over.
	 */
	function take(next: Assessment | null) {
		setAssessment(next);
		setMissing(null);
		if (isEdited(assessment, next)) return form.merge(toValues(next));
		switches.current += 1;
		form.reset(toValues(next));
	}

	/** Saves what waits, then takes the assessment `act` answers. */
	async function replace(act: (jobId: string) => Promise<Assessment>) {
		await flush();
		take(await act(await ensureJob()));
	}

	return {
		assessment,
		form,
		status,
		/** What publishing found missing here; cleared by the next change. */
		missing,
		setMissing,
		flush,
		take,
		choose: (id: string) => replace((jobId) => chooseAssessment(jobId, id)),
		restore: () => replace(restoreAssessment),
	};
}

/**
 * Whether `next` is `current` as edited since: the same one, or the company's copy an edit made
 * of ours.
 *
 *   ours "a1" → the company's "c1" made of it (basedOn "a1"): edited
 *   the company's "c1" → ours "a1" (restored): another one
 */
function isEdited(current: Assessment | null, next: Assessment | null): boolean {
	if (current === null || next === null) return false;
	return next.id === current.id || next.basedOn === current.id;
}

/** A draft's assessment as it is edited (useAssessment). */
export type DraftAssessment = ReturnType<typeof useAssessment>;

/** Which of two save statuses the page shows: a failure first, then a save under way. */
const SHOWN_FIRST: Record<SaveStatus, number> = { failed: 0, saving: 1, saved: 2, idle: 3 };

/** Where the job's and the assessment's saves stand together. */
export function combined(a: SaveStatus, b: SaveStatus): SaveStatus {
	return SHOWN_FIRST[a] <= SHOWN_FIRST[b] ? a : b;
}
