import { renderInEnglish } from "@test/intl";
import { newApplicationId, newJobId } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { describe, expect, it, vi } from "vitest";

import type { Flag, Overview, Step } from "@/applications/overview";
import {
	ApplicationOverview,
	ApplicationOverviewSkeleton,
	type StageSummaries,
} from "@/components/applicants/application/overview";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

/** The application the links lead to. */
const IDS = { id: newJobId(), applicationId: newApplicationId() };

/** Analysed, assigned the assessment, passed over for the interviews. */
const STATES: StageStates = {
	analysis: "analyzed",
	screening: null,
	assessment: "assigned",
	technical: null,
};

/** A stage with nothing to say. */
const NOTHING: Step = { at: null, facts: [] };

/** Oct 24, 2026, noon UTC, in ms. */
const OCT_24 = Date.UTC(2026, 9, 24, 12);

/** An overview with `steps` and `flags` over nothing. */
function overview(steps: Partial<Overview["steps"]>, flags: readonly Flag[] = []): Overview {
	return {
		steps: {
			analysis: NOTHING,
			screening: NOTHING,
			assessment: NOTHING,
			technical: NOTHING,
			...steps,
		},
		flags,
	};
}

/** No summary written yet. */
const UNWRITTEN: StageSummaries = {
	analysis: { cv: null, linkedin: null, github: null },
	screening: null,
	assessment: null,
	technical: null,
};

/** The overview, as markup. */
function render(value: Overview, summaries: StageSummaries = UNWRITTEN): string {
	return renderInEnglish(
		<ApplicationOverview ids={IDS} overview={value} states={STATES} summaries={summaries} />,
	);
}

describe("ApplicationOverview", () => {
	it("words each stage's facts and date, its name opening its tab", () => {
		const html = render(
			overview({
				analysis: {
					at: OCT_24,
					facts: [
						{ kind: "seniority", level: "senior" },
						{ kind: "flags", count: 1 },
						{ kind: "activity", level: "weekly" },
					],
				},
				screening: {
					at: OCT_24,
					facts: [
						{ kind: "length", seconds: 872 },
						{ kind: "questions", done: 11, total: 12 },
						{ kind: "notes", count: 4 },
					],
				},
				assessment: {
					at: OCT_24,
					facts: [
						{ kind: "title", title: "Rate limiter" },
						{ kind: "checks", met: 6, total: 8 },
					],
				},
			}),
		);
		expect(html).toContain("Senior, 1 flag, Weekly on GitHub");
		expect(html).toContain("14:32 long, 11 of 12 questions, 4 notes");
		expect(html).toContain("Rate limiter, 6 of 8 checks");
		expect(html).toContain("Oct 24");
		expect(html).toContain("?tab=technical");
	});

	it("says where the applicant stands in a stage without facts", () => {
		const html = render(overview({}));
		expect(html).toContain(">Analysed</p>");
		expect(html).toContain(">No activity</p>");
	});

	it("shows each stage's summary, a source's under its name opening its view", () => {
		const html = render(overview({}), {
			...UNWRITTEN,
			analysis: { cv: null, linkedin: "Employers agree.", github: null },
			assessment: "Clean token bucket, thin on tests.",
		});
		expect(html).toContain("?tab=analysis&amp;view=linkedin");
		expect(html).toContain(">LinkedIn</a>");
		expect(html).toContain("Employers agree.");
		expect(html).toContain("Clean token bucket, thin on tests.");
		expect(html).not.toContain("view=cv");
	});

	it("shows no flags section without any", () => {
		expect(render(overview({}))).not.toContain("Flags");
	});

	it("words every flag and links it to where it was found", () => {
		const html = render(
			overview({}, [
				{
					kind: "gap",
					details: { from: "2021-04", to: "2022-01", months: 9 },
					found: { tab: "analysis", view: "linkedin" },
				},
				{
					kind: "committed-secret",
					details: { path: ".env.production" },
					found: { tab: "assessment", view: "code" },
				},
			]),
		);
		expect(html).toContain("Flags");
		expect(html).toContain("No role listed, Apr 2021 to Jan 2022, 9 months");
		expect(html).toContain("?tab=analysis&amp;view=linkedin");
		expect(html).toContain("LinkedIn");
		expect(html).toContain(".env.production");
		expect(html).toContain("?tab=assessment");
		expect(html).toContain(">Assessment</span>");
	});
});

describe("ApplicationOverviewSkeleton", () => {
	it("names each stage while it loads", () => {
		const html = renderInEnglish(<ApplicationOverviewSkeleton />);
		expect(html).toContain("Candidate analysis");
		expect(html).toContain("Technical interview");
	});
});
