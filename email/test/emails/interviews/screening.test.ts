import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("screening-invitation", () => {
	it.each(LOCALES)(
		"says the job's interview is ready, greets the candidate and links to it in %s",
		async (locale) => {
			const email = { ...SAMPLES["screening-invitation"], locale };
			const { subject, body, start } = MESSAGES[locale].screening;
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
		const sample = SAMPLES["screening-invitation"];
		const { text } = await renderEmail(sample);
		expect(text).toContain(sample.link);
	});
});
