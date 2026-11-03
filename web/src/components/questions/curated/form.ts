"use client";

import { type QuestionId, route, safeAsync } from "@xhire/common";
import {
	CURATED_QUESTION_REQUIREMENTS,
	type CuratedQuestionPatch,
	CuratedQuestionPatchSchema,
	type CuratedQuestionRequirement,
	isUnset,
	MAX_QUESTION_TITLE_LENGTH,
	MAX_SOLUTION_LENGTH,
	MAX_STATEMENT_LENGTH,
	QUESTION_DIFFICULTIES,
} from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";

import { combined, useFormAutosave } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import { useLoaded } from "@/hooks/loaded";
import {
	type CuratedQuestionView,
	createCuratedQuestion,
	getCuratedSolution,
	publishCuratedQuestion,
	removeCuratedQuestion,
	unpublishCuratedQuestion,
	updateCuratedQuestion,
} from "@/server/questions/curated";

/**
 * Text up to `max` characters, its error in the page's language. The same function across
 * renders, so the schemas built from it are too, and autosave waits for the values alone.
 */
function useText() {
	const t = useTranslations("assessment.errors");
	return useCallback(
		(max: number) => z.string().max(max, t("tooLong", { max: max.toLocaleString("en-US") })),
		[t],
	);
}

/**
 * The schema of what an admin edits of one of ours, but its solution. A published one is live, so
 * its title and statement are never emptied; a draft's may be, while it is written.
 */
function useSchema(published: boolean) {
	const required = useTranslations("job.form")("required");
	const text = useText();
	return useMemo(() => {
		/** Text a published one keeps, a draft's as it is. */
		const kept = (schema: z.ZodString) => (published ? schema.trim().min(1, required) : schema);
		return z.strictObject({
			title: kept(text(MAX_QUESTION_TITLE_LENGTH)),
			/** Markdown, from the rich-text editor. */
			statement: kept(text(MAX_STATEMENT_LENGTH)),
			difficulty: z.enum(QUESTION_DIFFICULTIES).nullable(),
			tags: z.array(z.string()),
		});
	}, [published, required, text]);
}

/** What an admin edits, but the solution, as the form holds it. */
type Values = z.infer<ReturnType<typeof useSchema>>;

/** The fields an edit may change, as Values names them. */
const FIELDS = ["title", "statement", "difficulty", "tags"] as const;

/** One of ours as the form shows it; empty for a new one. */
function toValues(row: CuratedQuestionView | null): Values {
	if (row === null) return { title: "", statement: "", difficulty: null, tags: [] };
	const { title, statement, difficulty, tags } = row;
	return { title, statement, difficulty, tags };
}

/**
 * The edit the values make to what is saved: the fields that changed. An unset difficulty is
 * never sent, as nothing clears one.
 *   title "Two Sum II" over "Two Sum", tags as saved → { title: "Two Sum II" }
 */
function toPatch(values: Values, saved: Values): CuratedQuestionPatch {
	const changed = FIELDS.filter(
		(field) =>
			values[field] !== null && JSON.stringify(values[field]) !== JSON.stringify(saved[field]),
	);
	return CuratedQuestionPatchSchema.parse(
		Object.fromEntries(changed.map((field) => [field, values[field]])),
	);
}

/**
 * The solution's form, apart from the rest as it is the largest part (up to about 137,000
 * characters): one opened from the list loads it the first time `open` is called, as its section
 * scrolls into view; a new one starts it empty. It saves through `write`, as the rest does.
 */
function useSolution(id: QuestionId | null, write: (patch: CuratedQuestionPatch) => Promise<void>) {
	const text = useText();
	const [asked, setAsked] = useState(false);
	const [opened, setOpened] = useState(id === null);
	const loaded = useLoaded(asked ? id : null, () => solutionOf(id));
	const form = useForm({
		schema: useMemo(() => z.strictObject({ solution: text(MAX_SOLUTION_LENGTH) }), [text]),
		defaults: { solution: "" },
		onSubmit: write,
	});
	const status = useFormAutosave({
		dirty: form.dirty.size > 0,
		paused: false,
		submit: form.submit,
	});

	/** Puts the solution loaded in the form, once, before its editor shows; none is an empty one. */
	const { reset } = form;
	useEffect(() => {
		if (opened || loaded.status !== "ready") return;
		reset({ solution: loaded.value === null ? "" : loaded.value });
		setOpened(true);
	}, [opened, loaded, reset]);

	/** Asks for the solution: the same function across renders, for the effect calling it. */
	const open = useCallback(() => setAsked(true), []);

	return { form, status, opened, failed: loaded.status === "failed", open };
}

/** One of ours' solution; none for a new one, as nothing loads it. */
async function solutionOf(id: QuestionId | null): Promise<string | null> {
	if (id === null) return null;
	return getCuratedSolution(id);
}

/**
 * One of ours, edited by an admin: every change saves itself, live at once on a published one. A
 * new one (`initial` null) has no row until its first save with something in it, which creates the
 * draft and moves the page to its address; a save made meanwhile waits for it. What Publish finds
 * missing shows on each field until it is filled.
 */
export function useCuratedQuestion(initial: CuratedQuestionView | null) {
	const required = useTranslations("job.form")("required");
	const [row, setRow] = useState(initial);
	const [missing, setMissing] = useState<CuratedQuestionRequirement[]>([]);
	const published = row?.status === "published";

	/** The row as saved, or its creation under way; null until a new one's first save. */
	const created = useRef<Promise<CuratedQuestionView> | null>(
		initial === null ? null : Promise.resolve(initial),
	);

	/** Writes the patch: a new one's first creates the draft, and the page moves to its address. */
	async function write(patch: CuratedQuestionPatch): Promise<void> {
		const pending = created.current;
		if (pending !== null)
			return setRow(await updateCuratedQuestion({ id: (await pending).id, patch }));
		const creating = createCuratedQuestion(patch);
		created.current = creating;
		const made = await safeAsync(() => creating);
		if (made.errored()) {
			created.current = null;
			throw made.error();
		}
		const draft = made.unwrap();
		window.history.replaceState(null, "", route("adminQuestion", { id: draft.id }));
		setRow(draft);
	}

	const form = useForm({
		schema: useSchema(published),
		defaults: toValues(initial),
		onSubmit: async (values) => {
			const patch = toPatch(values, toValues(row));
			if (Object.keys(patch).length > 0) await write(patch);
		},
	});
	const solution = useSolution(initial === null ? null : initial.id, write);
	const status = combined(
		useFormAutosave({ dirty: form.dirty.size > 0, paused: false, submit: form.submit }),
		solution.status,
	);

	/** A field's error: the form's, else that publishing needs it while it still lacks it. */
	function errorOf(field: keyof Values): string | undefined {
		const found = form.errors[field];
		if (found !== undefined) return found;
		const requirement = missing.find((each) => each === field);
		if (requirement !== undefined && isUnset(form.state[requirement])) return required;
		return undefined;
	}

	/** Saves what waits in either form; false when some of it is invalid and stays unsaved. */
	async function flush(): Promise<boolean> {
		const saved = await Promise.all([
			form.dirty.size === 0 || form.submit(),
			solution.form.dirty.size === 0 || solution.form.submit(),
		]);
		return saved.every(Boolean);
	}

	/**
	 * Saves what waits, then publishes; what it lacks shows on its fields instead. A new one with
	 * nothing written lacks everything.
	 */
	async function publish() {
		if (!(await flush())) return;
		const pending = created.current;
		if (pending === null) return setMissing([...CURATED_QUESTION_REQUIREMENTS]);
		const result = await publishCuratedQuestion((await pending).id);
		if (!result.published) return setMissing(result.missing);
		setRow(result.question);
		setMissing([]);
	}

	/** Takes it back to a draft; the jobs using it keep it. */
	async function unpublish() {
		if (row !== null) setRow(await unpublishCuratedQuestion(row.id));
	}

	/**
	 * Deletes the draft; false when a job started using it since. What waits saves first, so
	 * leaving the page sends nothing to the draft once it is gone.
	 */
	async function remove(): Promise<boolean> {
		if (row === null) return false;
		await flush();
		return removeCuratedQuestion(row.id);
	}

	return { row, form, solution, status, published, errorOf, publish, unpublish, remove };
}

/** One of ours as its editor edits it (useCuratedQuestion). */
export type Editing = ReturnType<typeof useCuratedQuestion>;
