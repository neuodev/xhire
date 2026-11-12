"use client";

import { type SubmitEvent, useCallback, useMemo, useRef, useState, useTransition } from "react";
import type { z } from "zod";

import { useLatest } from "@/hooks/latest";

/**
 * Form state validated by a zod schema: values, per-field errors (shown once the form has
 * been submitted), and the fields the user changed since the last sync. Values saved by
 * someone else meanwhile, such as our agent, arrive through merge(): untouched fields take
 * them, and a field the user changed keeps their value and records a conflict to resolve.
 */

/**
 * A form's schema, the values it starts from, and how it saves them. A form whose values may start
 * as something other than what is saved (typed, then left) says what is, and a form that need not
 * save what is saved already says what to do instead:
 *   saved { github: "galal" }, submitted { github: "galal" }  → onUnchanged, once valid
 *   saved { github: "galal" }, submitted { github: "omar" }   → onSubmit
 *   no onUnchanged                                            → onSubmit, always
 */
type Config<Schema extends z.ZodObject> = {
	schema: Schema;
	defaults: z.infer<Schema>;
	/** What is saved now, when it is not `defaults`. */
	saved?: z.infer<Schema>;
	onSubmit: (values: z.infer<Schema>) => void | Promise<void>;
	onUnchanged?: (values: z.infer<Schema>) => void;
};

/** Each field's error, by field; a field without one is fine. */
export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** The same value, compared by content: fields hold strings, enums and arrays of records. */
function isEqual(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/** The form: its values, errors, changed fields and conflicts, and the ways to change them. */
export function useForm<Schema extends z.ZodObject>(config: Config<Schema>) {
	type Values = z.infer<Schema>;
	type Field = keyof Values;

	const { schema, onSubmit } = config;
	const fields = useMemo(() => {
		const shape = schema.shape;
		return Object.keys(shape).filter((key): key is Extract<Field, string> => key in shape);
	}, [schema]);

	const [state, setState] = useState<Values>(config.defaults);
	const [errors, setErrors] = useState<FieldErrors<Values>>({});
	const [submitted, setSubmitted] = useState(false);
	const [dirty, setDirty] = useState<ReadonlySet<Field>>(new Set());
	const [conflicts, setConflicts] = useState<Partial<Values>>({});
	/** The values last known to be saved, which merge() compares the server's against. */
	const base = useRef<Values>(config.saved ?? config.defaults);
	/** The values as last rendered, which a save that just answered compares its own against. */
	const latest = useLatest(state);
	/**
	 * The latest onSubmit, which a caller may pass anew on every render: submit stays the same
	 * function until the values change, so an autosave timer waits for the values alone.
	 */
	const useSubmit = useLatest(onSubmit);
	/** The latest onUnchanged, for the same reason. */
	const useUnchanged = useLatest(config.onUnchanged);

	const validate = useCallback(
		(values: Values): FieldErrors<Values> => {
			const result = schema.safeParse(values);
			if (result.success) return {};
			const found: FieldErrors<Values> = {};
			for (const issue of result.error.issues) {
				const field = fields.find((name) => name === issue.path.at(0));
				if (field !== undefined && found[field] === undefined) found[field] = issue.message;
			}
			return found;
		},
		[schema, fields],
	);

	const set = useCallback(
		<K extends Field>(field: K, value: Values[K]) => {
			setState((current) => {
				const next = { ...current, [field]: value };
				if (submitted) setErrors(validate(next));
				return next;
			});
			setDirty((current) => new Set(current).add(field));
		},
		[submitted, validate],
	);

	/**
	 * Takes values just saved elsewhere. Untouched fields follow them; a touched field keeps the
	 * user's value, and becomes a conflict if the saved value changed under it.
	 */
	const merge = useCallback(
		(saved: Values) => {
			setState((current) => {
				const next = { ...current };
				for (const field of fields) if (!dirty.has(field)) next[field] = saved[field];
				return next;
			});
			setConflicts((current) => {
				const next = { ...current };
				for (const field of fields)
					if (dirty.has(field) && !isEqual(saved[field], base.current[field]))
						next[field] = saved[field];
				return next;
			});
			base.current = saved;
		},
		[fields, dirty],
	);

	/** Settles a conflict: "theirs" takes the saved value, "mine" keeps the user's. */
	const resolve = useCallback(
		(field: Field, choice: "theirs" | "mine") => {
			const theirs = conflicts[field];
			if (choice === "theirs" && theirs !== undefined) {
				setState((current) => ({ ...current, [field]: theirs }));
				setDirty((current) => {
					const next = new Set(current);
					next.delete(field);
					return next;
				});
			}
			setConflicts((current) => {
				const next = { ...current };
				delete next[field];
				return next;
			});
		},
		[conflicts],
	);

	/**
	 * True once the values were valid and submitted. A field changed again while they were saving
	 * stays changed, so it saves next.
	 */
	const submit = useCallback(async (): Promise<boolean> => {
		setSubmitted(true);
		const found = validate(state);
		setErrors(found);
		if (Object.keys(found).length > 0) return false;
		const onUnchanged = useUnchanged.current;
		if (onUnchanged !== undefined && isEqual(state, base.current)) {
			onUnchanged(state);
			return true;
		}
		await useSubmit.current(state);
		base.current = state;
		setDirty(
			(current) =>
				new Set([...current].filter((field) => !isEqual(latest.current[field], state[field]))),
		);
		setConflicts({});
		return true;
	}, [state, validate]);

	/**
	 * Whether a submit from the form is under way: validating and saving, then any page it opens
	 * on success. It runs as a transition, and React keeps a transition pending through those it
	 * starts while it runs, a router.push's included, so a form leaving its page stays busy until
	 * the next one shows rather than coming back to life before it goes.
	 */
	const [submitting, startSubmitting] = useTransition();

	const handleSubmit = useCallback(
		(event: SubmitEvent<HTMLFormElement>) => {
			event.preventDefault();
			startSubmitting(async () => {
				await submit();
			});
		},
		[submit],
	);

	/** Errors found elsewhere, e.g. what publishing reports missing. */
	const fail = useCallback((found: FieldErrors<Values>) => {
		setSubmitted(true);
		setErrors(found);
	}, []);

	/** Starts over from these values, as saved: another record took the form's place. */
	const reset = useCallback((values: Values) => {
		setState(values);
		base.current = values;
		setDirty(new Set());
		setConflicts({});
		setErrors({});
		setSubmitted(false);
	}, []);

	return {
		state,
		errors,
		submitted,
		submitting,
		dirty,
		conflicts,
		set,
		merge,
		resolve,
		submit,
		handleSubmit,
		fail,
		reset,
	};
}
