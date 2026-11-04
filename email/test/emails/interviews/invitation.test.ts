import { SAMPLES } from "@test/samples";
import { INTERVIEW_KINDS, LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

/** Every language and interview, as `[locale, kind]`. */
const CASES = LOCALES.flatMap((locale) =>
	INTERVIEW_KINDS.map((kind) => [locale, kind] as const),
);

describe("interview-invitation", () => {
	it.each(CASES)(
		"says the job's interview is ready, greets the candidate and links to it, in %s: %s",
		async (locale, kind) => {
			const email = { ...SAMPLES["interview-invitation"], locale, kind };
			const copy = MESSAGES[locale][kind].invitation;

			const rendered = await renderEmail(email);

			expect(rendered.subject).toBe(fill(copy.subject, email));
			// The plain text, as the HTML escapes apostrophes ("You've").
			expect(rendered.text).toContain(fill(copy.subject, email));
			expect(rendered.text).toContain(fill(copy.body, email));
			expect(rendered.html).toContain(`href="${email.link}"`);
			expect(rendered.html).toContain(copy.action);
		},
	);

	it("keeps the link in the plain text, for clients that show no button", async () => {
		const sample = SAMPLES["interview-invitation"];

		const rendered = await renderEmail(sample);

		expect(rendered.text).toContain(sample.link);
	});
});
