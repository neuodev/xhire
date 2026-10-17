import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("hello", () => {
	it.each(LOCALES)("greets the reader by name in %s", async (locale) => {
		const email = { ...SAMPLES.hello, locale };
		const { subject, greeting } = MESSAGES[locale].hello;
		const rendered = await renderEmail(email);
		expect(rendered.subject).toBe(subject);
		expect(rendered.html).toContain(fill(greeting, email));
	});
});
