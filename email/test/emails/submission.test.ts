import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("submission", () => {
	it.each(LOCALES)(
		"confirms the assessment was received, greets the candidate and links to it in %s",
		async (locale) => {
			const email = { ...SAMPLES.submission, locale };
			const { subject, body, view } = MESSAGES[locale].submission;
			const rendered = await renderEmail(email);
			expect(rendered.subject).toBe(fill(subject, email));
			// The plain text, as the HTML escapes apostrophes ("it's").
			expect(rendered.text).toContain(fill(subject, email));
			expect(rendered.text).toContain(fill(body, email));
			expect(rendered.html).toContain(`href="${email.link}"`);
			expect(rendered.html).toContain(view);
		},
	);

	it("keeps the link in the plain text, for clients that show no button", async () => {
		const { text } = await renderEmail(SAMPLES.submission);
		expect(text).toContain(SAMPLES.submission.link);
	});
});
