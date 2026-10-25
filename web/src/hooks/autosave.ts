"use client";

import { safeAsync } from "@xhire/common";
import { useCallback, useEffect, useRef, useState } from "react";
import type { z } from "zod";

import { useLatest } from "@/hooks/latest";

/**
 * How long a field waits after its last change before it saves: long enough to finish a word,
 * or the number being typed, short enough that it is saved by the time the next field is.
 */
const AUTOSAVE_DELAY_MS = 800;

/**
 * One field's value and what goes with it: its error (the key of its message) and whether it is
 * saving right now. A field's own autosave gives it (useAutosave), or a form saving every field
 * at once (see OnboardingForm).
 */
export type FieldState<T> = {
	value: T;
	onChange(value: T): void;
	error: string | undefined;
	saving: boolean;
};

/** A field saving itself: where it starts, what it accepts, and how it saves. */
type Config<T> = {
	/** The value the field starts from, as saved. */
	initial: T;
	/** What the field accepts; its error messages are what the field shows. */
	schema: z.ZodType<unknown, T>;
	/**
	 * Saves a value the schema accepted. Resolves to the error of what is wrong with it (a phone
	 * another account has, say), or null once it is saved.
	 */
	save(value: T): Promise<string | null>;
	/** The error shown when saving fails outright: the network, or the server. */
	failed: string;
};

/**
 * A field that validates and saves itself, once it has been still for AUTOSAVE_DELAY_MS: typing
 * "Sara" saves once, 800 ms after the "a", while another field saves on its own clock. Only a
 * value the schema accepts is sent; one it rejects shows its error instead, and saves once fixed.
 * A field left mid-wait (the page closed or navigated away) saves at once rather than dropping
 * the change. When it saves again before the last save answered, only the last answer counts: an
 * older "phone taken" never shows over a newer number that went through.
 */
export function useAutosave<T>({ initial, schema, save, failed }: Config<T>): FieldState<T> {
	const [value, setValue] = useState(initial);
	const [error, setError] = useState<string | undefined>(undefined);
	const [saving, setSaving] = useState(false);
	/** The change waiting for its delay to pass, and its timer; null while none waits. */
	const waiting = useRef<{ value: T; timer: ReturnType<typeof setTimeout> } | null>(null);
	/** The number of the latest save, so the answer to an older one is ignored. */
	const latest = useRef(0);
	/** The latest `save`, which a caller may pass anew on every render. */
	const saveLatest = useLatest(save);

	/** Saves the value once the schema accepts it, showing the latest save's answer only. */
	const flush = useCallback(
		async (next: T) => {
			const parsed = schema.safeParse(next);
			if (!parsed.success) return setError(parsed.error.issues.at(0)?.message);
			setError(undefined);

			latest.current += 1;
			const run = latest.current;
			setSaving(true);
			const result = await safeAsync(() => saveLatest.current(next));
			if (run !== latest.current) return;
			setSaving(false);
			setError(answer(result.errored(), result.errored() ? null : result.unwrap(), failed));
		},
		[schema, failed],
	);

	/** The flush the unmount cleanup calls: the latest one. */
	const flushLatest = useLatest(flush);

	/** Shows the value, and restarts the wait before it saves. */
	function onChange(next: T) {
		setValue(next);
		const previous = waiting.current;
		if (previous !== null) clearTimeout(previous.timer);
		const timer = setTimeout(() => {
			waiting.current = null;
			void flush(next);
		}, AUTOSAVE_DELAY_MS);
		waiting.current = { value: next, timer };
	}

	/** Leaving the page saves what was still waiting. */
	useEffect(
		() => () => {
			const pending = waiting.current;
			if (pending === null) return;
			clearTimeout(pending.timer);
			void flushLatest.current(pending.value);
		},
		[],
	);

	return { value, onChange, error, saving };
}

/** Where a form saving itself stands: nothing to save yet, saving, saved, or failed to. */
export type SaveStatus = "idle" | "saving" | "saved" | "failed";

/** Which status a page saving several forms shows: a failure first, then a save under way. */
const SHOWN_FIRST: Record<SaveStatus, number> = { failed: 0, saving: 1, saved: 2, idle: 3 };

/**
 * Where several forms' saves stand together, as one note shows it.
 *   saved, saving, idle → saving;  saved, failed → failed;  idle, idle → idle
 */
export function combined(first: SaveStatus, ...rest: SaveStatus[]): SaveStatus {
	return rest.reduce(
		(shown, status) => (SHOWN_FIRST[status] < SHOWN_FIRST[shown] ? status : shown),
		first,
	);
}

/**
 * A whole form that saves itself, as a Linear issue does: once its values have been still for
 * AUTOSAVE_DELAY_MS after a change, it submits them. `submit` must stay the same function
 * until the values change (useForm's does), so every change restarts the wait and nothing else
 * does. While `paused` (a conflict waiting for the recruiter's pick, say) it waits. Leaving the
 * page mid-wait saves at once; of two saves in flight, only the last one's answer shows.
 */
export function useFormAutosave({
	dirty,
	paused,
	submit,
}: {
	/** Some field changed since the last save. */
	dirty: boolean;
	paused: boolean;
	/** Saves the values; false when they are invalid and stay unsaved. */
	submit(): Promise<boolean>;
}): SaveStatus {
	const [status, setStatus] = useState<SaveStatus>("idle");
	/** A change is waiting for its delay to pass. */
	const waiting = useRef(false);
	/** The number of the latest save, so the answer to an older one is ignored. */
	const latest = useRef(0);
	/**
	 * The latest submit, which the unmount cleanup calls, and whether anything is still unsaved: a
	 * change saved early (before a choice that replaces the values) leaves nothing to save.
	 */
	const submitLatest = useLatest(submit);
	const dirtyLatest = useLatest(dirty);

	/** Submits once the values are still for AUTOSAVE_DELAY_MS, showing the latest save's outcome. */
	useEffect(() => {
		if (!dirty || paused) return;
		waiting.current = true;
		const timer = setTimeout(async () => {
			waiting.current = false;
			latest.current += 1;
			const run = latest.current;
			setStatus("saving");
			const result = await safeAsync(submit);
			if (run !== latest.current) return;
			setStatus(saveStatus(result.errored(), result.errored() ? false : result.unwrap()));
		}, AUTOSAVE_DELAY_MS);
		return () => clearTimeout(timer);
	}, [dirty, paused, submit]);

	/** Leaving the page saves what was still waiting. */
	useEffect(
		() => () => {
			if (waiting.current && dirtyLatest.current) void submitLatest.current();
		},
		[],
	);

	return status;
}

/** Where a finished save leaves the form: failed outright, unsaved for invalid values, or saved. */
function saveStatus(errored: boolean, saved: boolean): SaveStatus {
	if (errored) return "failed";
	if (!saved) return "idle";
	return "saved";
}

/**
 * What a save answered, as the field's error: `failed` when it failed outright, the problem it
 * reported, or none once saved.
 */
function answer(errored: boolean, problem: string | null, failed: string): string | undefined {
	if (errored) return failed;
	if (problem === null) return undefined;
	return problem;
}
