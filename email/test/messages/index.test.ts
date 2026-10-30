import type { Locale } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES, PLACEHOLDER } from "@/messages";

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
			Array.from(message.matchAll(PLACEHOLDER), ([, name]) => name).sort(),
		]),
	);
}

describe("MESSAGES", () => {
	it("has the same keys and placeholders in both languages", () => {
		expect(placeholders("en")).toEqual(placeholders("ar"));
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
