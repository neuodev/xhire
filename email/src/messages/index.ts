/**
 * Each email's copy in `ar.json` and `en.json`, one object per template, a stage's grouped under
 * it: `assessment.reminder.start`.
 */
import type { Locale, Localized } from "@xhire/common";
import { IntlMessageFormat } from "intl-messageformat";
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

/**
 * Formats an ICU message in `locale`, for one that counts: each plural picks its form by its
 * count, as Arabic has six (zero, one, two, few for 3 to 10, many for 11 to 99, other), and `#`
 * prints the count in Western digits whatever the language (-u-nu-latn). Throws on a missing
 * value, as `fill` does.
 *
 * @example
 * format("en", "in {minutes, plural, one {# minute} other {# minutes}}", { minutes: 10 }); // "in 10 minutes"
 * format("en", "in {minutes, plural, one {# minute} other {# minutes}}", { minutes: 1 }); // "in 1 minute"
 * format("ar", copy.expiry, { minutes: 10 }); // Arabic's "few" form, with "10" in Western digits
 */
export function format(
	locale: Locale,
	message: string,
	values: Readonly<Record<string, string | number>>,
): string {
	/** Plain text formats to one string, rich text to parts: either joined, as an email's text. */
	const parts = [new IntlMessageFormat(message, `${locale}-u-nu-latn`).format<string>(values)];
	return parts.flat().join("");
}
