import { renderInEnglish } from "@test/intl";
import { newJobId } from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PublishedTabs, PublishedTabsSkeleton } from "@/components/jobs/tabs";

/** The address's query in each test. */
const search = vi.hoisted(() => ({ query: "" }));

vi.mock("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(search.query),
}));

/** The job the tabs are of. */
const JOB_ID = newJobId();

/** Each tab's panel, named so a test can tell which shows. */
const PANELS = {
	overview: "job panel",
	assessment: "assessment panel",
	question: "question panel",
};

/** The tabs' skeleton as markup. */
function skeleton(): string {
	return renderInEnglish(<PublishedTabsSkeleton panels={PANELS} />);
}

/** The tabs as markup. */
function tabs(): string {
	return renderInEnglish(<PublishedTabs jobId={JOB_ID} count={12} panels={PANELS} />);
}

beforeEach(() => {
	search.query = "";
});

describe("PublishedTabs", () => {
	it("links all four tabs of a published job", () => {
		const html = tabs();

		expect(html).toContain(`href="/r/jobs/${JOB_ID}"`);
		expect(html).toContain(`href="/r/jobs/${JOB_ID}?tab=assessment"`);
		expect(html).toContain(`href="/r/jobs/${JOB_ID}?tab=question"`);
		expect(html).toContain(`href="/r/jobs/${JOB_ID}/applicants"`);
	});

	it.each([
		["", "Overview", "job panel"],
		["tab=assessment", "Assessment", "assessment panel"],
		["tab=question", "Technical question", "question panel"],
		["tab=unknown", "Overview", "job panel"],
	])("with ?%s marks %s and shows its panel", (query, tab, panel) => {
		search.query = query;
		const html = tabs();

		expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>${tab}`));
		expect(html).toContain(panel);
	});
});

describe("PublishedTabsSkeleton", () => {
	it("draws all four tabs of a published job", () => {
		const html = skeleton();

		for (const tab of ["Overview", "Assessment", "Technical question", "Applicants"])
			expect(html).toContain(tab);
	});

	it.each([
		["", "Overview", "job panel"],
		["tab=assessment", "Assessment", "assessment panel"],
		["tab=question", "Technical question", "question panel"],
		["tab=unknown", "Overview", "job panel"],
	])("with ?%s selects %s and shows its panel", (query, tab, panel) => {
		search.query = query;
		const html = skeleton();

		expect(html).toMatch(new RegExp(`aria-current="true"[^>]*>${tab}`));
		expect(html).toContain(panel);
	});
});
