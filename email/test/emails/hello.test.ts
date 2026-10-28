import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("hello", () => {
	it.each(LOCALES)("says it is a test and greets the reader by name in %s", async (locale) => {
		const email = { ...SAMPLES.hello, locale };
		const { subject, body } = MESSAGES[locale].hello;
		const rendered = await renderEmail(email);
		expect(rendered.subject).toBe(subject);
		expect(rendered.text).toContain(subject);
		expect(rendered.text).toContain(fill(body, email));
	});
});
