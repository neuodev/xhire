import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PrefixedInput } from "@/components/common/input";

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
