import type { Locale } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES, PLACEHOLDER } from "@/messages";

/**
 * Each message's placeholders in `locale`'s copy, by `template.key`, sorted since a translation
 * may reorder them.
 *
 * @example
 * placeholders("en")["assessment.body"]; // ["company", "name"]
 */
function placeholders(locale: Locale) {
	const copy: Record<string, Record<string, string>> = MESSAGES[locale];
	return Object.fromEntries(
		Object.entries(copy).flatMap(([template, messages]) =>
			Object.entries(messages).map(([key, message]) => [
				`${template}.${key}`,
				Array.from(message.matchAll(PLACEHOLDER), ([, name]) => name).sort(),
			]),
		),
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
