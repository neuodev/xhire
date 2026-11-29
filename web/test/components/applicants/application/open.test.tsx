// @vitest-environment jsdom
import { renderInEnglish } from "@test/intl";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AddressLink, OpenPart, useAddress } from "@/components/applicants/application/open";

/** The address's query in each test. */
const search = vi.hoisted(() => ({ query: "" }));

vi.mock("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(search.query),
}));

beforeEach(() => {
	search.query = "";
});

/** The address's part, as text, so a test reads what useAddress gives. */
function Shown() {
	const address = useAddress();
	return `${address.tab}/${address.view}`;
}

describe("useAddress", () => {
	it("reads the part the query names", () => {
		search.query = "tab=assessment&view=instructions";
		expect(renderInEnglish(<Shown />)).toBe("assessment/instructions");
	});

	it("opens on the overview with nothing in the query", () => {
		expect(renderInEnglish(<Shown />)).toBe("overview/null");
	});
});

describe("AddressLink", () => {
	it("is a plain link to the part, so the server reads it, and a new tab can open it", () => {
		const html = renderInEnglish(<AddressLink href="/r/a?tab=analysis">Analysis</AddressLink>);
		expect(html).toContain('href="/r/a?tab=analysis"');
	});

	it("keeps the filters of the list it was opened from, not the part open", () => {
		search.query = "tab=screening&state=todo";
		const html = renderInEnglish(<AddressLink href="/r/a?tab=analysis">Analysis</AddressLink>);
		expect(html).toContain('href="/r/a?tab=analysis&amp;state=todo"');
	});
});

describe("OpenPart", () => {
	it("shows its part, in no box of its own", () => {
		const html = renderInEnglish(<OpenPart>code panel</OpenPart>);
		expect(html).toContain('class="contents"');
		expect(html).toContain("code panel");
	});

	it("returns the page's scroller to the top each time another part opens", async () => {
		const scroller = document.createElement("main");
		const scrollTo = vi.fn();
		scroller.scrollTo = scrollTo;
		const root = createRoot(scroller);

		root.render(<OpenPart key="overview/null">overview panel</OpenPart>);
		await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));
		expect(scrollTo).toHaveBeenCalledWith({ top: 0 });

		root.render(<OpenPart key="assessment/code">code panel</OpenPart>);
		await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(2));
		root.unmount();
	});
});
