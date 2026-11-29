/**
 * A published job's tabs: each a link to its page, the one shown marked, and while the page loads,
 * the tab ?tab= asks for open over its own skeleton.
 */
import { renderInEnglish } from "@test/intl";
import { newJobId } from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { JobTabs } from "@/components/applicants/tabs";
import { PublishedTabsSkeleton } from "@/components/jobs/tabs";

/** The address's query in each test. */
const search = vi.hoisted(() => ({ query: "" }));

vi.mock("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(search.query),
}));

/** The job the tabs are of. */
const JOB_ID = newJobId();

/** Each tab's skeleton, named so a test can tell which shows. */
const PANEL_BY_TAB = {
	overview: "job skeleton",
	assessment: "assessment skeleton",
	question: "question skeleton",
};

/** The tabs' skeleton as markup. */
function skeleton(): string {
	return renderInEnglish(<PublishedTabsSkeleton panels={PANEL_BY_TAB} />);
}

beforeEach(() => {
	search.query = "";
});

describe("JobTabs", () => {
	it("links all four tabs of a published job, each to its own page", () => {
		const html = renderInEnglish(<JobTabs jobId={JOB_ID} count={12} current="overview" />);

		expect(html).toContain(`href="/r/jobs/${JOB_ID}"`);
		expect(html).toContain(`href="/r/jobs/${JOB_ID}?tab=assessment"`);
		expect(html).toContain(`href="/r/jobs/${JOB_ID}?tab=question"`);
		expect(html).toContain(`href="/r/jobs/${JOB_ID}/applicants"`);
	});

	it.each([
		["overview", "Overview"],
		["assessment", "Assessment"],
		["question", "Technical question"],
		["applicants", "Applicants"],
	] as const)("marks %s as the page shown, and no other", (current, label) => {
		const html = renderInEnglish(<JobTabs jobId={JOB_ID} count={12} current={current} />);

		expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>${label}`));
		expect(html.match(/aria-current="page"/g)).toHaveLength(1);
	});
});

describe("PublishedTabsSkeleton", () => {
	it("draws all four tabs of a published job", () => {
		const html = skeleton();

		for (const tab of ["Overview", "Assessment", "Technical question", "Applicants"])
			expect(html).toContain(tab);
	});

	it.each([
		["", "Overview", "job skeleton"],
		["tab=assessment", "Assessment", "assessment skeleton"],
		["tab=question", "Technical question", "question skeleton"],
		["tab=unknown", "Overview", "job skeleton"],
	])("with ?%s selects %s over its skeleton, and no other", (query, tab, panel) => {
		search.query = query;
		const html = skeleton();

		expect(html).toMatch(new RegExp(`aria-current="true"[^>]*>${tab}`));
		expect(html).toContain(panel);
		expect(html.match(/ skeleton/g)).toHaveLength(1);
	});
});
