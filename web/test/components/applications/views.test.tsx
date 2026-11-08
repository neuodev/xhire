import { application, interview } from "@test/application";
import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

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

/** An application under analysis and one invited to screening, under `filters`, as markup. */
function viewsOf(filters: ApplicationFilters = NO_APPLICATION_FILTERS): string {
	const invited = withRole(INVITED_ROLE, application({ screening: interview() }));
	return renderInEnglish(
		<ApplicationViews
			applications={[withRole(ANALYZING_ROLE), invited]}
			now={NOW}
			initial="list"
			filters={filters}
		/>,
	);
}

describe("ApplicationViews", () => {
	it("offers the filter button, and shows no chip while none is set", () => {
		const html = viewsOf();

		expect(html).toContain('data-track="filter-application"');
		expect(html).toContain(ANALYZING_ROLE);
		expect(html).toContain(INVITED_ROLE);
		expect(html).not.toContain("Stage is");
	});

	it("shows only what the filters keep, each set as a chip", () => {
		const html = viewsOf({ stages: ["screening"], statuses: ["todo"] });

		expect(html).toContain(INVITED_ROLE);
		expect(html).not.toContain(ANALYZING_ROLE);
		expect(html).toContain("Stage is");
		expect(html).toMatch(/State is.*?To do<\/bdi>/);
		expect(html).toContain('data-track="add-application-filter"');
		expect(html.match(/aria-label="Remove filter"/g)).toHaveLength(2);
	});

	it("says none matches, with the picture and the button clearing the filters", () => {
		const html = viewsOf({ stages: ["technical"], statuses: [] });

		expect(html).toContain("No applications match these filters");
		expect(html).toContain("drawings/unmatched.svg");
		expect(html).toContain('data-track="clear-application-filters"');
		expect(html).toContain("Clear filters");
	});
});
