/**
 * Each email's copy in `ar.json` and `en.json`, one object per template, a stage's grouped under
 * it: `assessment.reminder.start`.
 */
import type { Localized } from "@xhire/common";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

/** Each email's copy by locale, typed by Arabic so `en.json` must have every key. */
export const MESSAGES: Localized<typeof ar> = { ar, en };

/** A `{name}` placeholder. */
export const PLACEHOLDER = /\{(\w+)\}/g;

/**
 * Fills each `{key}` in `message` from `values`, throwing on a missing one.
 *
 * @example
 * fill("Hi {name}", { name: "Galal" }); // "Hi Galal"
 * fill("Hi {name}", {}); // throws
 */
export function fill(message: string, values: Readonly<Record<string, string>>): string {
	return message.replace(PLACEHOLDER, (_, key: string) => {
		if (!Object.hasOwn(values, key)) throw new Error(`"${message}" needs a value for {${key}}`);
		return values[key];
	});
}
