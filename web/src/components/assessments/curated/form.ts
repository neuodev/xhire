"use client";

import { route, safeAsync } from "@xhire/common";
import {
	CATEGORIES,
	CURATED_REQUIREMENTS,
	type CuratedAssessment,
	type CuratedPatch,
	CuratedPatchSchema,
	type CuratedRequirement,
	DIFFICULTIES,
	isUnset,
	MAX_ASSESSMENT_TITLE_LENGTH,
	MAX_INSTRUCTIONS_LENGTH,
	TAGS,
} from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { z } from "zod";

import { useFormAutosave } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import {
	createCurated,
	publishCurated,
	removeCurated,
	unpublishCurated,
	updateCurated,
} from "@/server/assessments/curated";

/**
 * The schema of what an admin edits of a curated assessment, its errors in the page's language. A
 * published one is live, so its text and checks are never emptied; a draft's may be, while written.
 */
function useSchema(published: boolean) {
	const t = useTranslations();
	return useMemo(() => {
		const required = t("job.form.required");

		/** Text up to `max` characters. */
		const text = (max: number) =>
			z.string().max(max, t("assessment.errors.tooLong", { max: max.toLocaleString("en-US") }));

		/** Text a published one keeps, a draft's as it is. */
		const kept = (schema: z.ZodString) => (published ? schema.trim().min(1, required) : schema);

		return z.strictObject({
			title: kept(text(MAX_ASSESSMENT_TITLE_LENGTH)),
			focus: kept(z.string()),
			/** Markdown, from the rich-text editor. */
			instructions: kept(text(MAX_INSTRUCTIONS_LENGTH)),
			/** In order; a blank check is dropped when saved. */
			rubric: z
				.array(z.string())
				.refine((checks) => !published || checks.some((check) => check.trim() !== ""), required),
			category: z.enum(CATEGORIES).nullable(),
			difficulty: z.enum(DIFFICULTIES).nullable(),
			durationMinutes: z.int().nullable(),
			quality: z.int().nullable(),
			tags: z.array(z.enum(TAGS)),
		});
	}, [t, published]);
}

/** What an admin edits, as the form holds it. */
type Values = z.infer<ReturnType<typeof useSchema>>;

/** A curated assessment as the form shows it; empty for a new one. */
function toValues(row: CuratedAssessment | null): Values {
	if (row === null)
		return {
			title: "",
			focus: "",
			instructions: "",
			rubric: [],
			category: null,
			difficulty: null,
			durationMinutes: null,
			quality: null,
			tags: [],
		};
	const {
		title,
		focus,
		instructions,
		rubric,
		category,
		difficulty,
		durationMinutes,
		quality,
		tags,
	} = row;
	return {
		title,
		focus,
		instructions: instructions === null ? "" : instructions,
		rubric,
		category,
		difficulty,
		durationMinutes,
		quality,
		tags,
	};
}

/**
 * The edit the values make to what is saved: the fields that changed, blank checks left out. An
 * unset select is never sent, as nothing clears one.
 *   title "Rate limiter" over "Limiter", checks ["Returns 429", " "] over ["Returns 429"]
 *   → { title: "Rate limiter" }
 */
function toPatch(values: Values, saved: Values): CuratedPatch {
	const rubric = values.rubric.map((check) => check.trim()).filter((check) => check !== "");
	const next: Values = { ...values, rubric };
	const changed = CuratedPatchSchema.keyof().options.filter(
		(field) => next[field] !== null && JSON.stringify(next[field]) !== JSON.stringify(saved[field]),
	);
	return CuratedPatchSchema.parse(Object.fromEntries(changed.map((field) => [field, next[field]])));
}

/**
 * A curated assessment, edited by an admin: every change saves itself, live at once on a published
 * one. A new one (`initial` null) has no row until its first save with something in it, which
 * creates the draft and moves the page to its address; a save made meanwhile waits for it. What
 * Publish finds missing shows on each field until it is filled.
 */
export function useCurated(initial: CuratedAssessment | null) {
	const t = useTranslations("job.form");
	const [row, setRow] = useState(initial);
	const [missing, setMissing] = useState<CuratedRequirement[]>([]);
	const published = row?.status === "published";

	/** The row as saved, or its creation under way; null until a new one's first save. */
	const created = useRef<Promise<CuratedAssessment> | null>(
		initial === null ? null : Promise.resolve(initial),
	);

	/** Writes the patch: a new one's first creates the draft, and the page moves to its address. */
	async function write(patch: CuratedPatch): Promise<CuratedAssessment> {
		const pending = created.current;
		if (pending !== null) return updateCurated({ id: (await pending).id, patch });
		const creating = createCurated(patch);
		created.current = creating;
		const made = await safeAsync(() => creating);
		if (made.errored()) {
			created.current = null;
			throw made.error();
		}
		const draft = made.unwrap();
		window.history.replaceState(null, "", route("adminAssessment", { id: draft.id }));
		return draft;
	}

	const form = useForm({
		schema: useSchema(published),
		defaults: toValues(initial),
		onSubmit: async (values) => {
			const patch = toPatch(values, toValues(row));
			if (Object.keys(patch).length > 0) setRow(await write(patch));
		},
	});
	const status = useFormAutosave({
		dirty: form.dirty.size > 0,
		paused: false,
		submit: form.submit,
	});

	/** A field's error: the form's, else that publishing needs it while it still lacks it. */
	function errorOf(field: keyof Values): string | undefined {
		const found = form.errors[field];
		if (found !== undefined) return found;
		const requirement = missing.find((each) => each === field);
		if (requirement !== undefined && isUnset(form.state[requirement])) return t("required");
		return undefined;
	}

	/**
	 * Saves what waits, then publishes; what it lacks shows on its fields instead. A new one with
	 * nothing written lacks everything.
	 */
	async function publish() {
		if (form.dirty.size > 0 && !(await form.submit())) return;
		const pending = created.current;
		if (pending === null) return setMissing([...CURATED_REQUIREMENTS]);
		const result = await publishCurated((await pending).id);
		if (!result.published) return setMissing(result.missing);
		setRow(result.assessment);
		setMissing([]);
	}

	/** Takes it back to a draft; the jobs using it keep it. */
	async function unpublish() {
		if (row !== null) setRow(await unpublishCurated(row.id));
	}

	/**
	 * Deletes the draft; false when a job started using it since. What waits saves first, so
	 * leaving the page sends nothing to the draft once it is gone.
	 */
	async function remove(): Promise<boolean> {
		if (row === null) return false;
		if (form.dirty.size > 0) await form.submit();
		return removeCurated(row.id);
	}

	return { row, form, status, published, errorOf, publish, unpublish, remove };
}

/** A curated assessment as its editor edits it (useCurated). */
export type Editing = ReturnType<typeof useCurated>;
