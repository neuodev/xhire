import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES, PLACEHOLDER } from "@/messages";
import { renderEmail } from "@/render";

/** Every template in every locale. */
const EMAILS = LOCALES.flatMap((locale) =>
	Object.values(SAMPLES).map((email) => ({ ...email, locale })),
);

describe("renderEmail", () => {
	it.each(EMAILS)("fills every placeholder in $template ($locale)", async (email) => {
		const { subject, html, text } = await renderEmail(email);
		expect([subject, html, text].join("\n")).not.toMatch(PLACEHOLDER);
	});

	it("renders a plain-text body without tags, keeping the heading's case", async () => {
		const invitation = SAMPLES["assessment-invitation"];
		const { text } = await renderEmail(invitation);
		expect(text).toContain(fill(MESSAGES.en.assessment.invitation.heading, invitation));
		expect(text).not.toMatch(/<[a-z]/i);
	});

	it("throws on an unknown template", async () => {
		// @ts-expect-error a stale name, e.g. from a retried activity
		const rendering = renderEmail({ template: "goodbye", locale: "en", name: "Galal" });
		await expect(rendering).rejects.toThrow('unknown template "goodbye"');
	});
});
