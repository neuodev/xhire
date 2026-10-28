import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("interview", () => {
	it.each(LOCALES)(
		"says the job's interview is ready, greets the candidate and links to it in %s",
		async (locale) => {
			const email = { ...SAMPLES.interview, locale };
			const { subject, body, start } = MESSAGES[locale].interview;
			const rendered = await renderEmail(email);
			expect(rendered.subject).toBe(fill(subject, email));
			// The plain text, as the HTML escapes apostrophes ("You've").
			expect(rendered.text).toContain(fill(subject, email));
			expect(rendered.text).toContain(fill(body, email));
			expect(rendered.html).toContain(`href="${email.link}"`);
			expect(rendered.html).toContain(start);
		},
	);

	it("keeps the link in the plain text, for clients that show no button", async () => {
		const { text } = await renderEmail(SAMPLES.interview);
		expect(text).toContain(SAMPLES.interview.link);
	});
});
