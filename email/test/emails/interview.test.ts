import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("interview", () => {
	it.each(LOCALES)("greets the candidate and links to their interview in %s", async (locale) => {
		const email = { ...SAMPLES.interview, locale };
		const { subject, greeting, start } = MESSAGES[locale].interview;
		const rendered = await renderEmail(email);
		expect(rendered.subject).toBe(subject);
		expect(rendered.html).toContain(fill(greeting, email));
		expect(rendered.html).toContain(`href="${email.link}"`);
		expect(rendered.html).toContain(start);
	});

	it("keeps the link in the plain text, for clients that show no button", async () => {
		const { text } = await renderEmail(SAMPLES.interview);
		expect(text).toContain(SAMPLES.interview.link);
	});
});
