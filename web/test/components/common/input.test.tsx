import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Input, PrefixedInput, showsArabic } from "@/components/common/input";

/** A word in Arabic, escaped as no Arabic is written in code. */
const ARABIC = "تبرع";

/** The class lifting Arabic to the input's middle. */
const LIFT = "pb-[0.2em]";

/** The markup, under the translations its save's mark reads. */
function render(element: ReactElement): string {
	return renderToStaticMarkup(
		<NextIntlClientProvider
			locale="en"
			messages={{ autosave: { note: { saving: "Saving", saved: "Saved" } } }}
		>
			{element}
		</NextIntlClientProvider>,
	);
}

describe("showsArabic", () => {
	it("reads the value while there is one", () => {
		expect(showsArabic(ARABIC, "5,000")).toBe(true);
		expect(showsArabic("english", ARABIC)).toBe(false);
		expect(showsArabic("5,000", ARABIC)).toBe(false);
	});

	it("reads the placeholder while it is empty, and nothing when there is none", () => {
		expect(showsArabic("", ARABIC)).toBe(true);
		expect(showsArabic(undefined, ARABIC)).toBe(true);
		expect(showsArabic("", "5,000")).toBe(false);
		expect(showsArabic("", undefined)).toBe(false);
	});
});

describe("Input", () => {
	it("lifts Arabic to the middle, and leaves English and digits where they are", () => {
		expect(render(<Input readOnly value={ARABIC} />)).toContain(LIFT);
		expect(render(<Input readOnly value="english" />)).not.toContain(LIFT);
		expect(render(<Input readOnly value="" placeholder="5,000" />)).not.toContain(LIFT);
	});

	it("gives its line the input's full height, in each look", () => {
		expect(render(<Input />)).toContain("h-8 leading-8");
		expect(render(<Input look="property" />)).toContain("h-9 leading-9");
		expect(render(<Input look="pill" />)).toContain("h-11 leading-11");
	});
});

describe("PrefixedInput", () => {
	it("shows the fixed part before the field, left to right whatever the page's direction", () => {
		const html = render(
			<PrefixedInput prefix="github.com/" id="github" defaultValue="ahmed-ali" />,
		);

		expect(html).toContain('dir="ltr"');
		expect(html.indexOf("github.com/")).toBeLessThan(html.indexOf("<input"));
		expect(html).toContain('id="github"');
		expect(html).toContain('value="ahmed-ali"');
	});

	it("is one label around both, so a click on the fixed part writes in the field", () => {
		const html = render(<PrefixedInput prefix="github.com/" />);

		expect(html.startsWith("<label")).toBe(true);
		expect(html.endsWith("</label>")).toBe(true);
	});

	it("shows its save's mark while it saves, and none otherwise", () => {
		expect(render(<PrefixedInput prefix="github.com/" saving />)).toContain("Saving");
		expect(render(<PrefixedInput prefix="github.com/" saving={false} />)).not.toContain("Saving");
	});
});
