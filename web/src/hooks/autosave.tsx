"use client";

import { safe } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import type { z } from "zod";

import { ToastAction } from "@/components/common/toaster";
import { useLatest } from "@/hooks/latest";

/**
 * How long a field waits after its last change before it saves: long enough to finish a word,
 * or the number being typed, short enough that it is saved by the time the next field is.
 */
const AUTOSAVE_DELAY_MS = 800;

/**
 * How long a field shows it has just saved (its check) before it goes quiet again: long enough
 * to be seen, short enough that a form of many fields is not left full of checks.
 */
const SAVED_SHOWN_MS = 2000;

/**
 * One field's value and what goes with it: its error (the key of its message), whether it is
 * saving right now, and whether it has just saved (for SAVED_SHOWN_MS, or until it changes again).
 * A field's own autosave gives it (useAutosave), or a form saving every field at once (see
 * OnboardingForm).
 */
export type FieldState<T> = {
	value: T;
	onChange(value: T): void;
	error: string | undefined;
	saving: boolean;
	saved: boolean;
};

/** A field saving itself: where it starts, what it accepts, and how it saves. */
type Config<T> = {
	/** The value the field starts from, as saved. */
	initial: T;
	/** What the field accepts; its error messages are what the field shows. */
	schema: z.ZodType;
	/**
	 * Saves a value the schema accepted. Resolves to the error of what is wrong with it (a phone
	 * another account has, say), or null once it is saved.
	 */
	save(value: T): Promise<string | null>;
	/** What the toast says when saving fails outright (the network, or the server): "We couldn't save the company." */
	failed: string;
};

/**
 * A field that validates and saves itself, once it has been still for AUTOSAVE_DELAY_MS: typing
 * "Galal" saves once, 800 ms after the "l", while another field saves on its own clock. Only a
 * value the schema accepts is sent; one it rejects shows its error instead, and saves once fixed.
 * A field left mid-wait (the page closed or navigated away) saves at once rather than dropping
 * the change. When it saves again before the last save answered, only the last answer counts: an
 * older "phone taken" never shows over a newer number that went through. A save that went through
 * shows as saved for SAVED_SHOWN_MS, or until the next change. A save that fails outright says so
 * in a toast whose Try again saves the same value; the next save closes it.
 */
export function useAutosave<T>({ initial, schema, save, failed }: Config<T>): FieldState<T> {
	const t = useTranslations("autosave");
	const [value, setValue] = useState(initial);
	const [error, setError] = useState<string | undefined>(undefined);
	const [saving, setSaving] = useState(false);
	const { saved, showSaved, hideSaved } = useSavedMark();
	/** The id of the field's failure toast, so it shows once however often saving fails. */
	const toastId = useId();
	/** The change waiting for its delay to pass, and its timer; null while none waits. */
	const waiting = useRef<{ value: T; timer: ReturnType<typeof setTimeout> } | null>(null);
	/** The number of the latest save, so the answer to an older one is ignored. */
	const latest = useRef(0);
	/** The latest `save`, which a caller may pass anew on every render. */
	const saveLatest = useLatest(save);

	/** Says saving failed outright in the field's toast, whose Try again saves the same value. */
	const showFailed = useCallback(
		(next: T) => {
			const retryButton = (
				<ToastAction track="retry-autosave" onClick={() => void flushLatest.current(next)}>
					{t("retry")}
				</ToastAction>
			);
			toast.error(failed, { id: toastId, action: retryButton });
		},
		[failed, t, toastId],
	);

	/**
	 * Saves the value once the schema accepts it, closing the field's failure toast, and shows the
	 * latest save's answer only.
	 */
	const flush = useCallback(
		async (next: T) => {
			const parsed = schema.safeParse(next);
			if (!parsed.success) return setError(parsed.error.issues.at(0)?.message);
			setError(undefined);
			toast.dismiss(toastId);

			latest.current += 1;
			const run = latest.current;
			setSaving(true);
			const result = await safe(() => saveLatest.current(next));
			if (run !== latest.current) return;
			setSaving(false);
			if (result.errored()) return showFailed(next);
			const problem = result.unwrap();
			if (problem !== null) return setError(problem);
			showSaved();
		},
		[schema, toastId, showFailed, showSaved],
	);

	/** The flush the unmount cleanup calls: the latest one. */
	const flushLatest = useLatest(flush);

	/** Shows the value, no longer saved, and restarts the wait before it saves. */
	function onChange(next: T) {
		setValue(next);
		hideSaved();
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

	return { value, onChange, error, saving, saved };
}

/**
 * Whether a field has just saved: shown (showSaved) for SAVED_SHOWN_MS, then quiet again, or at
 * once on hideSaved (the field changed). A new save restarts the wait; leaving the page drops it.
 */
function useSavedMark() {
	const [saved, setSaved] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	/** Stops the wait for the mark to go, if one is running. */
	const stop = useCallback(() => {
		if (timer.current !== null) clearTimeout(timer.current);
		timer.current = null;
	}, []);

	/** Shows the mark, going again after SAVED_SHOWN_MS. */
	const showSaved = useCallback(() => {
		stop();
		setSaved(true);
		timer.current = setTimeout(() => setSaved(false), SAVED_SHOWN_MS);
	}, [stop]);

	/** Hides the mark at once. */
	const hideSaved = useCallback(() => {
		stop();
		setSaved(false);
	}, [stop]);

	/** Leaving the page drops the wait. */
	useEffect(() => stop, [stop]);

	return { saved, showSaved, hideSaved };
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
			const result = await safe(submit);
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
