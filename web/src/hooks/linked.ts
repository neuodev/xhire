"use client";

import type { AssessmentId, JobId, QuestionId } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { z } from "zod";

import { useFormAutosave } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";

/** What a draft links and its recruiter edits in place: its assessment, or its question. */
type Linked =
	| { id: AssessmentId; basedOn: AssessmentId | null }
	| { id: QuestionId; basedOn: QuestionId | null };

/**
 * A required text of at most `max` characters, trimmed, its errors in the page's language: a
 * linked row's title or text, as its form checks it.
 */
export function useText() {
	const t = useTranslations("assessment.errors");
	return useCallback(
		(max: number) =>
			z
				.string()
				.trim()
				.min(1, t("required"))
				.max(max, t("tooLong", { max: max.toLocaleString("en-US") })),
		[t],
	);
}

/**
 * What a draft links, edited by hand: every change saves itself, and the server answers with it as
 * it now stands, the company's own copy after the first edit of ours. Choosing another or
 * restoring ours saves any edit waiting first, so it never lands on the next one, and a save
 * answering after the switch is ignored. What our agent saves comes in through `take`.
 * `ensureJob` is the draft's id, creating it on a new job's page.
 */
export function useLinked<Row extends Linked, Schema extends z.ZodObject, Patch, Missing>({
	initial,
	schema,
	toValues,
	toPatch,
	edit,
	choose,
	restore,
	ensureJob,
}: {
	initial: Row | null;
	schema: Schema;
	/** The row as the form shows it; empty while the draft has none. */
	toValues(row: Row | null): z.infer<Schema>;
	/** The edit the values make to the row as saved: only what changed. */
	toPatch(values: z.infer<Schema>, saved: z.infer<Schema>): Patch;
	edit(jobId: JobId, patch: Patch): Promise<Row>;
	choose(jobId: JobId, id: Row["id"]): Promise<Row>;
	restore(jobId: JobId): Promise<Row>;
	ensureJob(): Promise<JobId>;
}) {
	const [current, setCurrent] = useState(initial);
	const [missing, setMissing] = useState<Missing | null>(null);
	/** How many times another row took this one's place, so a save sent before is ignored. */
	const switches = useRef(0);

	/** The form, saving each change as an edit; a save answering after a switch is dropped. */
	const form = useForm({
		schema,
		defaults: toValues(initial),
		onSubmit: async (values) => {
			const switched = switches.current;
			const saved = await edit(await ensureJob(), toPatch(values, toValues(current)));
			if (switched !== switches.current) return;
			setCurrent(saved);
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
	 * Takes the row as saved elsewhere: by our agent, or by choosing or restoring one. The same one
	 * edited fills the fields not being edited; another one starts the form over.
	 */
	function take(next: Row | null) {
		setCurrent(next);
		setMissing(null);
		if (isEdited(current, next)) return form.merge(toValues(next));
		switches.current += 1;
		form.reset(toValues(next));
	}

	/** Saves what waits, then takes the row `act` answers. */
	async function replace(act: (jobId: JobId) => Promise<Row>) {
		await flush();
		take(await act(await ensureJob()));
	}

	return {
		current,
		form,
		status,
		/** What publishing found missing here; cleared by the next change. */
		missing,
		setMissing,
		flush,
		take,
		choose: (id: Row["id"]) => replace((jobId) => choose(jobId, id)),
		restore: () => replace(restore),
	};
}

/**
 * Whether `next` is `current` as edited since: the same one, or the company's copy an edit made
 * of ours.
 *
 *   ours "a1" → the company's "c1" made of it (basedOn "a1"): edited
 *   the company's "c1" → ours "a1" (restored): another one
 */
function isEdited(current: Linked | null, next: Linked | null): boolean {
	if (current === null || next === null) return false;
	return next.id === current.id || next.basedOn === current.id;
}
