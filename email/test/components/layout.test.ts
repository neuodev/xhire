import { SAMPLES } from "@test/samples";
import { LOCALES, type Localized } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { renderEmail } from "@/render";

/** Each locale's writing direction. */
const DIRECTION: Localized<string> = { ar: "rtl", en: "ltr" };

describe("Layout", () => {
	it.each(LOCALES)("writes %s in its direction, with its logo", async (locale) => {
		const { html } = await renderEmail({ ...SAMPLES.hello, locale });
		expect(html).toContain(`dir="${DIRECTION[locale]}"`);
		expect(html).toContain(`https://assets.xhire.net/logo/white/${locale}.png`);
	});

	it("inlines every Tailwind class", async () => {
		const { html } = await renderEmail(SAMPLES.hello);
		expect(html).toContain("background-color:rgb(250,250,250)");
		expect(html).not.toContain("class=");
	});
});
