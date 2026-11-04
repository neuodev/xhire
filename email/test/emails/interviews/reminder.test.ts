import { SAMPLES } from "@test/samples";
import { INTERVIEW_KINDS, LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

/** What the candidate may be reminded to do. */
const TYPES = ["start", "resume"] as const;

/** Every language, interview and reminder, as `[locale, kind, type]`. */
const CASES = LOCALES.flatMap((locale) =>
	INTERVIEW_KINDS.flatMap((kind) => TYPES.map((type) => [locale, kind, type] as const)),
);

describe("interview-reminder", () => {
	it.each(CASES)(
		"says what it still needs, and links to it, in %s: %s, %s",
		async (locale, kind, type) => {
			const email = { ...SAMPLES["interview-reminder"], locale, kind, type };
			const copy = MESSAGES[locale][kind].reminder[type];

			const rendered = await renderEmail(email);

			expect(rendered.subject).toBe(fill(copy.subject, email));
			expect(rendered.text).toContain(fill(copy.body, email));
			expect(rendered.html).toContain(`href="${email.link}"`);
			expect(rendered.html).toContain(copy.action);
		},
	);

	it("keeps the link in the plain text, for clients that show no button", async () => {
		const sample = SAMPLES["interview-reminder"];

		const rendered = await renderEmail(sample);

		expect(rendered.text).toContain(sample.link);
	});
});
