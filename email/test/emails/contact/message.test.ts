import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { toSubjectName } from "@/emails/contact/message";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

/** A message from /contact, as support gets it (src/emails/contact/message.tsx). */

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

	it("keeps a name with line breaks on the subject's one line", async () => {
		const email = { ...SAMPLES["contact-message"], name: "Galal\r\nBcc: list@example.com" };

		const rendered = await renderEmail(email);

		expect(rendered.subject).toBe(
			fill(MESSAGES[email.locale].contact.message.subject, { name: "Galal Bcc: list@example.com" }),
		);
	});
});

describe("toSubjectName", () => {
	it.each([
		["Galal Mohamed", "Galal Mohamed"],
		["Galal\r\nBcc: list@example.com", "Galal Bcc: list@example.com"],
		["\tGalal\u0000 Mohamed\n", "Galal Mohamed"],
		["Galal \u0085Mohamed", "Galal Mohamed"],
	])("writes %j as %j", (name, subject) => {
		expect(toSubjectName(name)).toBe(subject);
	});
});
