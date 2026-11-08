// @vitest-environment jsdom
import { renderInEnglish } from "@test/intl";
import type { ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AddressLink, OpenPanel } from "@/components/applicants/application/open";

/** The address's query in each test. */
const search = vi.hoisted(() => ({ query: "" }));

vi.mock("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(search.query),
}));

/** Next's link, which needs its router to call `onNavigate`, called on any click here. */
vi.mock("next/link", () => ({
	default: ({
		href,
		onNavigate,
		prefetch: _prefetch,
		...link
	}: ComponentProps<"a"> & { prefetch: boolean; onNavigate(event: Event): void }) => (
		<a
			{...link}
			href={href}
			onClick={(event) => {
				event.preventDefault();
				onNavigate(new Event("navigate"));
			}}
		/>
	),
}));

/** A panel per part, named so a test can tell which shows. */
const PANELS = {
	"overview/null": "overview panel",
	"assessment/code": "code panel",
	"assessment/instructions": "instructions panel",
};

beforeEach(() => {
	search.query = "";
});

describe("OpenPanel", () => {
	it("shows the overview with nothing in the address", () => {
		expect(renderInEnglish(<OpenPanel panels={PANELS} />)).toContain("overview panel");
	});

	it("shows only the part the address names", () => {
		search.query = "tab=assessment&view=instructions";
		const html = renderInEnglish(<OpenPanel panels={PANELS} />);
		expect(html).toContain("instructions panel");
		expect(html).not.toContain("code panel");
	});

	it("returns the page's scroller to the top when another part opens", async () => {
		const scroller = document.createElement("main");
		const scrollTo = vi.fn();
		scroller.scrollTo = scrollTo;
		const root = createRoot(scroller);

		root.render(<OpenPanel panels={PANELS} />);
		await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));

		search.query = "tab=assessment&view=code";
		root.render(<OpenPanel panels={{ ...PANELS }} />);
		await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(2));
		root.unmount();
	});
});

describe("AddressLink", () => {
	it("is a real link, so a new tab can open it", () => {
		expect(renderInEnglish(<AddressLink href="/r/a?tab=analysis">Analysis</AddressLink>)).toContain(
			'href="/r/a?tab=analysis"',
		);
	});

	it("changes the address in place", async () => {
		const host = document.createElement("div");
		const root = createRoot(host);
		root.render(<AddressLink href="/r/a?tab=analysis">Analysis</AddressLink>);
		await vi.waitFor(() => expect(host.querySelector("a")).not.toBeNull());

		host.querySelector("a")?.click();

		expect(window.location.pathname + window.location.search).toBe("/r/a?tab=analysis");
		root.unmount();
	});
});
