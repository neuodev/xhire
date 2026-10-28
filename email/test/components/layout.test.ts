import { SAMPLES } from "@test/samples";
import { LOCALES, type Localized } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

/** Each locale's writing direction. */
const DIRECTION: Localized<string> = { ar: "rtl", en: "ltr" };

describe("Layout", () => {
	it.each(LOCALES)("writes all of %s in its direction, with its logo", async (locale) => {
		const { html } = await renderEmail({ ...SAMPLES.hello, locale });
		const directions = Array.from(html.matchAll(/dir="(\w+)"/g), ([, dir]) => dir);
		expect(new Set(directions)).toEqual(new Set([DIRECTION[locale]]));
		expect(html).toContain(`https://assets.xhire.net/logo/b-${locale}.png`);
	});

	it.each(LOCALES)("names the application in the footer in %s", async (locale) => {
		const email = { ...SAMPLES.assessment, locale };
		const { text } = await renderEmail(email);
		expect(text).toContain(fill(MESSAGES[locale].layout.about, email));
	});

	it("names no application in an email about none", async () => {
		const { text } = await renderEmail(SAMPLES.hello);
		expect(text).not.toContain(fill(MESSAGES.en.layout.about, SAMPLES.assessment));
	});

	it("inlines every Tailwind class", async () => {
		const { html } = await renderEmail(SAMPLES.hello);
		expect(html).toContain("background-color:rgb(250,250,250)");
		expect(html).not.toContain("class=");
	});
});
