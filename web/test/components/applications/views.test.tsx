import { application, interview } from "@test/application";
import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import type { View } from "@/applications/view";
import { type ApplicationFilters, NO_APPLICATION_FILTERS } from "@/components/applications/query";
import { ApplicationViews } from "@/components/applications/views";

/** The moment the applications are read at, in ms, before EXPIRES_AT. */
const NOW = 1_000;

/** The job invited to screening. */
const INVITED_ROLE = "Backend Engineer";

/** The job still under analysis. */
const ANALYZING_ROLE = "Frontend Engineer";

/** `base` with its job's role set. */
function withRole(role: string, base = application()) {
	return { ...base, job: { ...base.job, role } };
}

/** An application under analysis and one invited to screening, as markup. */
function viewsOf({
	filters = NO_APPLICATION_FILTERS,
	view = "list",
}: {
	filters?: ApplicationFilters;
	view?: View;
} = {}): string {
	const invited = withRole(INVITED_ROLE, application({ screening: interview() }));
	return renderInEnglish(
		<ApplicationViews
			applications={[withRole(ANALYZING_ROLE), invited]}
			now={NOW}
			initial={view}
			filters={filters}
		/>,
	);
}

/** A filter on status alone, keeping the application invited to screening. */
const TODO = { stages: [], statuses: ["todo"] } satisfies ApplicationFilters;

describe("ApplicationViews", () => {
	it("draws a lane per stage, the earliest first, those holding none included", () => {
		const html = viewsOf({ view: "columns" });

		expect(html).toMatch(/Candidate analysis<\/span>.*?>1</);
		expect(html).toMatch(/Screening interview<\/span>.*?>1</);
		expect(html).toMatch(/Assessment<\/span>.*?>0</);
		expect(html).toMatch(/Technical interview<\/span>.*?>0</);
		expect(html.indexOf(INVITED_ROLE)).toBeLessThan(html.indexOf("Assessment"));
	});

	it("heads a section per stage in the list, the latest first, those holding none included", () => {
		const html = viewsOf();

		expect(html).toMatch(/Technical interview<\/span>.*?>0</);
		expect(html).toMatch(/Assessment<\/span>.*?>0</);
		expect(html.indexOf("Technical interview")).toBeLessThan(html.indexOf(INVITED_ROLE));
		expect(html.indexOf(INVITED_ROLE)).toBeLessThan(html.indexOf(ANALYZING_ROLE));
	});

	it("shows only the stages holding a match while filtering, in either view", () => {
		const board = viewsOf({ view: "columns", filters: TODO });
		const list = viewsOf({ filters: TODO });

		expect(board).toContain("Screening interview");
		expect(board).not.toContain("Candidate analysis");
		expect(board).not.toContain("Technical interview");
		expect(list).toContain("Screening interview");
		expect(list).not.toContain("Technical interview");
	});

	it("offers no display menu, in either view", () => {
		expect(viewsOf({ view: "columns" })).not.toContain('aria-label="Display"');
		expect(viewsOf()).not.toContain('aria-label="Display"');
	});

	it("offers the filter button, and shows no chip while none is set", () => {
		const html = viewsOf();

		expect(html).toContain('data-track="filter-application"');
		expect(html).toContain(ANALYZING_ROLE);
		expect(html).toContain(INVITED_ROLE);
		expect(html).not.toContain("Stage is");
	});

	it("shows only what the filters keep, each set as a chip", () => {
		const html = viewsOf({ filters: { stages: ["screening"], statuses: ["todo"] } });

		expect(html).toContain(INVITED_ROLE);
		expect(html).not.toContain(ANALYZING_ROLE);
		expect(html).toContain("Stage is");
		expect(html).toMatch(/State is.*?To do<\/bdi>/);
		expect(html).toContain('data-track="add-application-filter"');
		expect(html.match(/aria-label="Remove filter"/g)).toHaveLength(2);
	});

	it("says none matches, with the picture and the button clearing the filters", () => {
		const html = viewsOf({ filters: { stages: ["technical"], statuses: [] } });

		expect(html).toContain("No applications match these filters");
		expect(html).toContain("drawings/unmatched.svg");
		expect(html).toContain('data-track="clear-application-filters"');
		expect(html).toContain("Clear filters");
	});
});
