import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("contact-message", () => {
	it.each(LOCALES)(
		"says who wrote, each line of the message, and where a reply goes, in %s",
		async (locale) => {
			const email = { ...SAMPLES["contact-message"], locale };
			const copy = MESSAGES[locale].contact.message;

			const rendered = await renderEmail(email);

			expect(rendered.subject).toBe(fill(copy.subject, email));
			expect(rendered.text).toContain(
				"We're hiring 3 Backend engineers this month.\n\nCan we see a demo?",
			);
			expect(rendered.text).toContain(fill(copy.note, email));
		},
	);
});
