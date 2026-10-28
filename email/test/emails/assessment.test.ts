import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("assessment", () => {
	it.each(LOCALES)(
		"congratulates the candidate, then says the assessment is next and links to it in %s",
		async (locale) => {
			const email = { ...SAMPLES.assessment, locale };
			const { subject, heading, body, open } = MESSAGES[locale].assessment;
			const rendered = await renderEmail(email);
			expect(rendered.subject).toBe(fill(subject, email));
			expect(rendered.text).toContain(fill(heading, email));
			expect(rendered.text).toContain(fill(body, email));
			expect(rendered.html).toContain(`href="${email.link}"`);
			expect(rendered.html).toContain(open);
		},
	);

	it("keeps the link in the plain text, for clients that show no button", async () => {
		const { text } = await renderEmail(SAMPLES.assessment);
		expect(text).toContain(SAMPLES.assessment.link);
	});
});
