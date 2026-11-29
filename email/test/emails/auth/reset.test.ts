import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";

import Reset from "@/emails/auth/reset";
import { MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("auth-reset-password", () => {
	it.each(LOCALES)("says the code sets a new password, then the code, in %s", async (locale) => {
		const copy = MESSAGES[locale].auth.code["reset-password"];
		const rendered = await renderEmail({ ...SAMPLES["auth-reset-password"], locale });
		expect(rendered.subject).toBe(copy.subject);
		expect(rendered.text).toContain(copy.body);
		expect(rendered.text).toContain("048213");
	});

	it("says how long the code lasts, its minutes counted", async () => {
		const { text } = await renderEmail(SAMPLES["auth-reset-password"]);
		expect(text).toContain("It expires in 10 minutes.");
	});

	it("previews in Arabic, with a sample code", () => {
		expect(Reset.PreviewProps).toEqual({ locale: "ar", code: "048213" });
	});
});
