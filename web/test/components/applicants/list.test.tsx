import { renderInEnglish } from "@test/intl";
import { asUserId, newApplicationId, newJobId, newLocationId, type Stage } from "@xhire/common";
import {
	type ApplicantFilters,
	type ApplicantPlace,
	type ApplicantProgress,
	byStage,
	NO_APPLICANT_FILTERS,
} from "@xhire/db/schemas";
import { describe, expect, it, vi } from "vitest";

import { type Display, groupingOf, readDisplay } from "@/components/applicants/display";
import { ApplicantList, type ApplicantRow, StagesSkeleton } from "@/components/applicants/list";
import type { ApplicantsView } from "@/server/applicants";

/** The Worker's bindings and Next's server guard, which the list's actions load; none runs here. */
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("server-only", () => ({}));

/** The job they applied to. */
const JOB_ID = newJobId();

/** The display a recruiter starts with. */
const DISPLAY = readDisplay(undefined);

/** A day, in ms. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** An applicant with this name and stage and state, at it since they applied. */
function row(name: string, progress: Omit<ApplicantProgress, "since">): ApplicantRow {
	const createdAt = Date.UTC(2026, 9, 24);
	return {
		id: newApplicationId(),
		jobId: JOB_ID,
		userId: asUserId("user_2Zgalal"),
		salaryMin: 20000,
		salaryMax: 30000,
		createdAt,
		experienceYears: 6,
		location: {
			id: newLocationId(),
			name: { ar: "Maadi", en: "Maadi" },
			parent: { name: { ar: "Cairo", en: "Cairo" } },
		},
		progress: { ...progress, since: createdAt },
		person: { name, email: "galal@xhire.net", imageUrl: "https://xhire.net/galal.png" },
	};
}

/** The list's first reading of these applicants, in `display`: on one page each, and counted. */
function viewOf(rows: ApplicantRow[], display: Display = DISPLAY): ApplicantsView {
	const at = (stage: Stage) => rows.filter((row) => row.progress.stage === stage);
	const counts = byStage((stage) => at(stage).length);
	if (groupingOf(display) === "none")
		return { counts, grouping: "none", all: { items: rows, next: null } };
	return {
		counts,
		grouping: "stage",
		stages: byStage((stage) => ({ items: at(stage), next: null })),
	};
}

/** The one place the job's applicants live in. */
const CAIRO: ApplicantPlace = { id: newLocationId(), name: { ar: "Cairo", en: "Cairo" } };

/** The list of these applicants, all who applied, in `display` and `filters`, as markup. */
function listOf(
	rows: ApplicantRow[],
	change: Partial<Display> = {},
	filters: Partial<ApplicantFilters> = {},
): string {
	const display = { ...DISPLAY, ...change };
	return renderInEnglish(
		<ApplicantList
			jobId={JOB_ID}
			count={rows.length}
			places={[CAIRO]}
			initial={viewOf(rows, display)}
			filters={{ ...NO_APPLICANT_FILTERS, ...filters }}
			display={display}
			link={null}
		/>,
	);
}

describe("ApplicantList", () => {
	it("groups applicants by stage, the latest first, with each stage's count", () => {
		const html = listOf([
			row("Galal Mohamed", { stage: "analysis", state: "analyzed" }),
			row("Ahmed Ali", { stage: "assessment", state: "evaluated" }),
			row("Omar Khaled", { stage: "assessment", state: "dormant" }),
		]);

		expect(html.indexOf("Assessment</span>")).toBeLessThan(html.indexOf("Candidate analysis"));
		expect(html.indexOf("Ahmed Ali")).toBeLessThan(html.indexOf("Galal Mohamed"));
		expect(html).toMatch(/Assessment<\/span>.*?>2</);
		expect(html).toContain("Evaluated");
		expect(html).toContain("Inactive");
	});

	it("tells screen readers why an applicant stopped", () => {
		const html = listOf([row("Omar Khaled", { stage: "assessment", state: "dormant" })]);

		expect(html).toContain('aria-label="No reply to the assessment&#x27;s reminders."');
	});

	it("counts a stage in full, its next page waiting at its end", () => {
		const first = row("Omar Khaled", { stage: "screening", state: "invited" });
		const html = renderInEnglish(
			<ApplicantList
				jobId={JOB_ID}
				count={120}
				places={[CAIRO]}
				filters={NO_APPLICANT_FILTERS}
				initial={{
					counts: { ...byStage(() => 0), screening: 120 },
					grouping: "stage",
					stages: {
						...byStage(() => ({ items: [], next: null })),
						screening: { items: [first], next: "eyJhZnRlciI6MX0" },
					},
				}}
				display={DISPLAY}
				link={null}
			/>,
		);

		expect(html).toMatch(/Screening interview<\/span>.*?>120</);
		expect(html).toContain("Loading more");
	});

	it("hides a stage no one is at, or shows it saying so when asked", () => {
		const rows = [row("Ahmed Ali", { stage: "screening", state: "invited" })];

		expect(listOf(rows)).toContain("Screening interview");
		expect(listOf(rows)).not.toContain("Technical interview");
		expect(listOf(rows, { empty: true })).toContain("Technical interview");
		expect(listOf(rows, { empty: true })).toContain("No one has reached this stage yet.");
		expect(listOf(rows, { empty: true })).toContain("drawings/technical.svg");
		expect(listOf(rows, { empty: true }, { statuses: ["todo"] })).not.toContain(
			"Technical interview",
		);
	});

	it("shows each filter set as a chip naming its values, and none while nothing is", () => {
		const rows = [row("Ahmed Ali", { stage: "screening", state: "invited" })];
		const html = listOf(rows, {}, { statuses: ["todo", "in-progress"], places: [CAIRO.id] });

		expect(html).toContain("State is");
		expect(html).toMatch(/Waiting on applicant<\/bdi><span[^>]*>\+1</);
		expect(html).toMatch(/Governorate is.*?Cairo<\/bdi>/);
		expect(html.match(/aria-label="Remove filter"/g)).toHaveLength(2);
		expect(listOf(rows)).not.toContain("Remove filter");
	});

	it("says no one matches the filters, with a picture and the button clearing them", () => {
		const html = renderInEnglish(
			<ApplicantList
				jobId={JOB_ID}
				count={3}
				places={[CAIRO]}
				filters={{ ...NO_APPLICANT_FILTERS, statuses: ["stopped"] }}
				initial={viewOf([])}
				display={DISPLAY}
				link={null}
			/>,
		);

		expect(html).toContain("No applicants match these filters</h1>");
		expect(html).toContain('data-track="clear-applicant-filters"');
		expect(html).toContain("Clear filters");
		expect(html).toContain("drawings/unmatched.svg");
	});

	it("lists them all in one list, ungrouped", () => {
		const html = listOf(
			[
				row("Ahmed Ali", { stage: "assessment", state: "evaluated" }),
				row("Galal Mohamed", { stage: "analysis", state: "analyzed" }),
			],
			{ grouping: "none" },
		);

		expect(html).toContain("Ahmed Ali");
		expect(html).toContain("Galal Mohamed");
		expect(html).not.toContain("Candidate analysis");
	});

	it("gives where they live and their years, each while shown", () => {
		const applied = row("Ahmed Ali", { stage: "analysis", state: "reading" });

		expect(listOf([applied])).toContain("Maadi, Cairo, 6 yrs");
		expect(listOf([{ ...applied, experienceYears: null }])).not.toContain("yrs");
		expect(listOf([applied], { properties: ["experience"] })).not.toContain("Maadi");
		expect(listOf([applied], { properties: ["location"] })).not.toContain("yrs");
	});

	it("shows only the properties asked for", () => {
		const applied = row("Ahmed Ali", { stage: "analysis", state: "reading" });
		const html = listOf([applied], { properties: [] });

		expect(html).not.toContain("Analysing");
		expect(html).not.toContain("EGP/month");
		expect(html).not.toContain("<time");
	});

	it("gives time in stage in its largest whole unit, empty before an invitation", () => {
		const applied = row("Ahmed Ali", { stage: "analysis", state: "reading" });
		const at = (since: number | null) =>
			listOf([{ ...applied, progress: { ...applied.progress, since } }], { properties: ["time"] });

		expect(at(Date.now() - 3.5 * DAY_MS)).toContain(">3 days<");
		expect(at(Date.now() - DAY_MS / 4)).toContain(">6 hr<");
		expect(at(Date.now() - DAY_MS / 48)).toContain(">30 min<");
		expect(at(null)).toContain('<span class="w-16 shrink-0"></span>');
	});

	it("lays the board out in a column per stage, the earliest first", () => {
		const html = listOf(
			[
				row("Ahmed Ali", { stage: "assessment", state: "evaluated" }),
				row("Galal Mohamed", { stage: "analysis", state: "analyzed" }),
			],
			{ layout: "columns", grouping: "none" },
		);

		expect(html.indexOf("Galal Mohamed")).toBeLessThan(html.indexOf("Ahmed Ali"));
		expect(html).toContain("Candidate analysis");
		expect(html).toContain("Applied Oct 24");
	});

	it("lists the stages no one is at under Hidden columns only when asked", () => {
		const rows = [row("Ahmed Ali", { stage: "screening", state: "invited" })];
		const asked: Partial<Display> = { layout: "columns", empty: true };
		const html = listOf(rows, asked);

		expect(html.indexOf("Ahmed Ali")).toBeLessThan(html.indexOf("Hidden columns"));
		expect(html.indexOf("Hidden columns")).toBeLessThan(html.indexOf("Technical interview"));
		expect(html).not.toContain("No one has reached this stage yet.");
		expect(listOf(rows, { layout: "columns" })).not.toContain("Hidden columns");
		expect(listOf(rows, asked, { statuses: ["todo"] })).not.toContain("Hidden columns");
	});

	it("shows on a card its place and years, state, and the day they applied, each while asked", () => {
		const applied = row("Ahmed Ali", { stage: "analysis", state: "reading" });
		const card = listOf([applied], { layout: "columns" });
		const all = listOf([applied], { layout: "columns", properties: ["salary", "time"] });
		const none = listOf([applied], { layout: "columns", properties: [] });

		expect(card.indexOf("Maadi, Cairo, 6 yrs")).toBeGreaterThan(card.indexOf("Ahmed Ali"));
		expect(card.indexOf("Analysing")).toBeGreaterThan(card.indexOf("Maadi, Cairo, 6 yrs"));
		expect(card.indexOf("Applied Oct 24")).toBeGreaterThan(card.indexOf("Analysing"));
		expect(all).not.toContain("EGP/month");
		expect(all).not.toMatch(/>\d+ (days?|hr|min)</);
		expect(none).not.toContain("Analysing");
		expect(none).not.toContain("Maadi");
		expect(none).not.toContain("Applied");
	});

	it("says none applied yet with no rows, drawing the job's link, or a padlock once it closed", () => {
		const open = renderInEnglish(
			<ApplicantList
				jobId={JOB_ID}
				count={0}
				places={[]}
				filters={NO_APPLICANT_FILTERS}
				initial={viewOf([])}
				display={DISPLAY}
				link="https://xhire.net/jobs/backend"
			/>,
		);

		expect(listOf([])).toContain("No applicants yet");
		expect(listOf([])).toContain("drawings/closed.svg");
		expect(open).toContain("drawings/open.svg");
	});
});

describe("StagesSkeleton", () => {
	it("draws two stages of lines, and tells screen readers they are loading", () => {
		const html = renderInEnglish(<StagesSkeleton />);

		expect(html).toContain('role="status"');
		expect(html).toContain("Loading applicants");
		expect(html.match(/<li/g)).toHaveLength(5);
	});
});
