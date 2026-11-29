import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { fill, format, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("company-invitation", () => {
	it.each(LOCALES)(
		"says who invited them where, with which email to join and within how long, in %s",
		async (locale) => {
			const email = { ...SAMPLES["company-invitation"], locale };
			const copy = MESSAGES[locale].company.invitation;

			const rendered = await renderEmail(email);

			expect(rendered.subject).toBe(fill(copy.subject, email));
			expect(rendered.text).toContain(fill(copy.subject, email));
			expect(rendered.html).toContain(`href="${email.link}"`);
			expect(rendered.text).toContain(fill(copy.action, email));
			expect(rendered.text).toContain(format(locale, copy.note, { days: 7, email: email.email }));
		},
	);
});
