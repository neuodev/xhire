import type { Locale } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, format, MESSAGES } from "@/messages";

/**
 * A message's argument: a plain `{name}`, or an ICU one, `{minutes, plural, …}`, by its name.
 *   "in {minutes, plural, one {# minute} other {# minutes}} for {email}" → minutes, email
 */
const ARGUMENT = /\{(\w+)[,}]/g;

/**
 * Every message in a copy object, however deep, by its dotted key.
 *
 * @example
 * messagesOf({ assessment: { reminder: { start: { body: "Hi {name}" } } } });
 * // [["assessment.reminder.start.body", "Hi {name}"]]
 */
function messagesOf(copy: object, prefix = ""): [string, string][] {
	return Object.entries(copy).flatMap(([key, value]) => {
		const path = prefix === "" ? key : `${prefix}.${key}`;
		if (typeof value === "string") return [[path, value]];
		return messagesOf(value, path);
	});
}

/**
 * Each message's placeholders in `locale`'s copy, by its dotted key, sorted since a translation
 * may reorder them.
 *
 * @example
 * placeholders("en")["assessment.invitation.body"]; // ["company", "role"]
 */
function placeholders(locale: Locale) {
	return Object.fromEntries(
		messagesOf(MESSAGES[locale]).map(([key, message]) => [
			key,
			Array.from(message.matchAll(ARGUMENT), ([, name]) => name).sort(),
		]),
	);
}

describe("MESSAGES", () => {
	it("has the same keys and placeholders in both languages", () => {
		expect(placeholders("en")).toEqual(placeholders("ar"));
	});
});

describe("format", () => {
	/** A plural with Arabic's forms for 3 to 10 and 11 to 99, its words in English. */
	const MINUTES =
		"in {minutes, plural, one {a minute} two {two minutes} few {# few} many {# many} other {# other}}";

	it("picks each plural's form by its count, as the language counts", () => {
		expect(format("ar", MINUTES, { minutes: 1 })).toBe("in a minute");
		expect(format("ar", MINUTES, { minutes: 2 })).toBe("in two minutes");
		expect(format("ar", MINUTES, { minutes: 10 })).toBe("in 10 few");
		expect(format("ar", MINUTES, { minutes: 11 })).toBe("in 11 many");
		expect(format("en", MINUTES, { minutes: 10 })).toBe("in 10 other");
	});

	it("prints counts in Western digits in Arabic too, and fills plain values", () => {
		expect(
			format("ar", "{days, plural, other {# days}} for {email}", {
				days: 1000,
				email: "omar@xhire.net",
			}),
		).toBe("1,000 days for omar@xhire.net");
	});

	it("throws on a value it needs and is not given", () => {
		expect(() => format("en", MINUTES, {})).toThrow();
	});
});

describe("fill", () => {
	it("fills every placeholder", () => {
		expect(fill("Hi {name}, start at {link}", { name: "Galal", link: "https://xhire.net" })).toBe(
			"Hi Galal, start at https://xhire.net",
		);
	});

	it("throws on a placeholder without a value", () => {
		expect(() => fill("Hi {name}", {})).toThrow('"Hi {name}" needs a value for {name}');
	});
});
