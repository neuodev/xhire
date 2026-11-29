import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";

import Verify from "@/emails/auth/verify";
import { MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe("auth-verify-email", () => {
	it.each(LOCALES)("says the code confirms the email, then the code, in %s", async (locale) => {
		const copy = MESSAGES[locale].auth.code["verify-email"];
		const rendered = await renderEmail({ ...SAMPLES["auth-verify-email"], locale });
		expect(rendered.subject).toBe(copy.subject);
		expect(rendered.text).toContain(copy.body);
		expect(rendered.text).toContain("048213");
	});

	it("says how long the code lasts, its minutes counted", async () => {
		const { text } = await renderEmail(SAMPLES["auth-verify-email"]);
		expect(text).toContain("It expires in 10 minutes.");
	});

	it("previews in Arabic, with a sample code", () => {
		expect(Verify.PreviewProps).toEqual({ locale: "ar", code: "048213" });
	});
});
