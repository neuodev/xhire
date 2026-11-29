import { SAMPLES } from "@test/samples";
import { EMAIL_CODE_PURPOSES, LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { format, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

describe.each(LOCALES)("each code email in %s", (locale) => {
	it.each(EMAIL_CODE_PURPOSES)(
		"says what a %s code is for, the code, and when it expires",
		async (purpose) => {
			const email = { ...SAMPLES[`auth-${purpose}` as const], locale };
			const copy = MESSAGES[locale].auth.code;
			const rendered = await renderEmail(email);
			expect(rendered.subject).toBe(copy[purpose].subject);
			expect(rendered.text).toContain(copy[purpose].body);
			expect(rendered.text).toContain(email.code);
			expect(rendered.text).toContain(format(locale, copy.expiry, { minutes: 10 }));
		},
	);
});

describe("a code email", () => {
	it("shows the code in two groups of three, with no space to split a double-click", async () => {
		const { html, text } = await renderEmail(SAMPLES["auth-verify-email"]);
		expect(html).toMatch(/>048<\/span><span style="[^"]*padding-left:12px[^"]*">213</);
		expect(text).toContain("048213");
	});

	it("keeps the code's run left to right, so its groups never swap in Arabic", async () => {
		const { html } = await renderEmail({ ...SAMPLES["auth-verify-email"], locale: "ar" });
		expect(html).toMatch(/<span dir="ltr" style="[^"]*display:inline-block[^"]*"><span>048</);
	});

	it("names no application in the footer, as it is about the account", async () => {
		const { text } = await renderEmail(SAMPLES["auth-verify-email"]);
		expect(text).not.toContain("applied to");
	});
});
