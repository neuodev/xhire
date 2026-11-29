import { renderInEnglish } from "@test/intl";
import { newApplicationId, newJobId, route } from "@xhire/common";
import type { ApplicantNeighbours } from "@xhire/db/schemas";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
	ApplicationPager,
	ApplicationPagerSkeleton,
} from "@/components/applicants/application/pager";

/** The address's query in each test. */
const search = vi.hoisted(() => ({ query: "" }));

vi.mock("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(search.query),
}));

/** The job the applications are to. */
const JOB_ID = newJobId();

/** The applications around it. */
const PREVIOUS = newApplicationId();
const NEXT = newApplicationId();

/** The page of an application. */
function pageOf(applicationId: typeof NEXT): string {
	return route("rApplicant", { id: JOB_ID, applicationId });
}

/** The pager, as markup. */
function pager(neighbours: ApplicantNeighbours | null): string {
	return renderInEnglish(<ApplicationPager jobId={JOB_ID} neighbours={neighbours} />);
}

beforeEach(() => {
	search.query = "";
});

describe("ApplicationPager", () => {
	it("shows the applicant's place, with Western digits", () => {
		const html = pager({ previous: PREVIOUS, next: NEXT, place: 1200, total: 3400 });

		expect(html).toContain("1,200 of 3,400");
	});

	it("links both neighbours, tracked and named", () => {
		const html = pager({ previous: PREVIOUS, next: NEXT, place: 2, total: 3 });

		expect(html).toContain(`href="${pageOf(PREVIOUS)}"`);
		expect(html).toContain(`href="${pageOf(NEXT)}"`);
		expect(html).toContain('data-track="application-previous"');
		expect(html).toContain('data-track="application-next"');
		expect(html).toContain('aria-label="Previous applicant"');
		expect(html).toContain('aria-label="Next applicant"');
	});

	it("keeps the tab, its view and the list's filters", () => {
		search.query = "tab=assessment&view=instructions&state=todo";

		const html = pager({ previous: undefined, next: NEXT, place: 1, total: 2 });

		expect(html).toContain(
			`href="${pageOf(NEXT)}?tab=assessment&amp;view=instructions&amp;state=todo"`,
		);
	});

	it("disables a step past the list's end", () => {
		const html = pager({ previous: undefined, next: undefined, place: 1, total: 1 });

		expect(html).not.toContain("<a ");
		expect(html.match(/disabled=""/g)).toHaveLength(2);
	});

	it("shows nothing for an application the list does not hold", () => {
		expect(pager(null)).toBe("");
	});
});

describe("ApplicationPagerSkeleton", () => {
	it("draws the count and the buttons in their shape", () => {
		const html = renderInEnglish(<ApplicationPagerSkeleton />);

		expect(html).toContain("h-4 w-12");
		expect(html).toContain("h-7 w-14");
	});
});
