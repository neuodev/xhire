import { renderInEnglish } from "@test/intl";
import { newApplicationId } from "@xhire/common";
import type { AssessmentReport, AssessmentSubmission } from "@xhire/db/schemas";
import { describe, expect, it, vi } from "vitest";

import type { AssessmentView } from "@/components/applicants/application/address";
import {
	ApplicationAssessment,
	ApplicationAssessmentSkeleton,
	type AssessmentRecord,
} from "@/components/applicants/application/assessment";

/** Base UI draws a tooltip only in a browser: here, it always shows. */
vi.mock("@base-ui/react/tooltip", () => {
	const Part = ({ children }: { children: unknown }) => children;
	const Trigger = ({ render }: { render: unknown }) => render;
	return { Tooltip: { Root: Part, Trigger, Portal: Part, Positioner: Part, Popup: Part } };
});

/** A submission on its way, nothing opened or submitted yet. */
const ASSIGNED: AssessmentSubmission = {
	applicationId: newApplicationId(),
	assignedAt: Date.UTC(2026, 9, 23),
	openedAt: null,
	submittedAt: null,
	repositoryUrl: null,
	dormantAt: null,
};

/** A submission received. */
const SUBMITTED: AssessmentSubmission = {
	...ASSIGNED,
	openedAt: Date.UTC(2026, 9, 24),
	submittedAt: Date.UTC(2026, 9, 27),
	repositoryUrl: "https://github.com/galal/rate-limiter",
};

/** A report of every kind of check, with a committed secret. */
const REPORT: AssessmentReport = {
	skipped: null,
	rubric: ["Limits each key", "Refills on time", "Handles Redis going down", "Documents it"],
	summary: {
		tree: {
			files: 18,
			sourceFiles: 9,
			testFiles: 6,
			docsFiles: 1,
			ci: [],
			secrets: [".env.production"],
			dependencyUpdates: false,
			securityPolicy: false,
			truncated: false,
		},
		files: { read: 16, unread: 2 },
		commits: { total: 34, conventional: { level: "most", commits: 30, conventional: 26 } },
		pullRequests: { total: 3, merged: 3 },
		issues: { total: 0, closed: 0 },
	},
	answers: {
		"rubric-1": { met: 0.9, "partly-met": 0.1 },
		"rubric-2": { "partly-met": 0.7, met: 0.3 },
		"rubric-3": { "not-met": 0.8, met: 0.2 },
		"rubric-4": { unclear: 0.6, met: 0.4 },
		structure: { conventional: 0.7, deliberate: 0.3 },
		architecture: { layered: 1 },
		"pull-requests": { focused: 1 },
	},
	prompt: null,
};

/** A report of a submission whose repository could not be read. */
const SKIPPED: AssessmentReport = {
	skipped: "unreadable",
	rubric: [],
	summary: null,
	answers: {},
	prompt: null,
};

/** An evaluated submission. */
const EVALUATED: AssessmentRecord = {
	submission: SUBMITTED,
	report: REPORT,
	title: "Rate limiter",
	instructions: "## Context\n\nLimit how often each key calls.",
	summary: "Clean token bucket, thin on tests.",
};

/** A view of a record, as markup. */
function assessment(
	record: AssessmentRecord,
	view: AssessmentView = "code",
	state: "assigned" | "opened" | "submitted" | "evaluated" | "dormant" = "evaluated",
): string {
	return renderInEnglish(
		<ApplicationAssessment view={view} state={state} record={record} head="/head" />,
	);
}

describe("ApplicationAssessment", () => {
	it("shows the stage's empty state for a job left with no assessment", () => {
		const html = renderInEnglish(
			<ApplicationAssessment view="code" state="assigned" record={null} head="/head" />,
		);
		expect(html).toContain(">Assessment</h1>");
		expect(html).toContain("Assigned");
	});

	it("shows the instructions under their title, beside the rail", () => {
		const html = assessment(EVALUATED, "instructions");
		expect(html).toContain("Rate limiter</h1>");
		expect(html).toContain("Context</h2>");
		expect(html).toContain("How it&#x27;s built");
	});

	it("shows its summary atop the rail, under its title, and none before it is written", () => {
		const html = assessment(EVALUATED, "instructions");
		expect(html).toContain(">Summary</h2>");
		expect(html).toContain("Clean token bucket, thin on tests.");
		expect(assessment({ ...EVALUATED, summary: null }, "instructions")).not.toContain("Summary");
	});

	it("says when there are no instructions", () => {
		const html = assessment({ ...EVALUATED, instructions: null }, "instructions");
		expect(html).toContain(">Instructions</h1>");
		expect(html).toContain("No instructions");
	});

	it("marks each check by Clef's likeliest answer, with every chance on hover", () => {
		const html = assessment(EVALUATED, "instructions");
		expect(html).toContain('aria-label="Met"');
		expect(html).toContain('aria-label="Partly met"');
		expect(html).toContain('aria-label="Not met"');
		expect(html).toContain('aria-label="Can&#x27;t tell"');
		expect(html).toContain("90%");
		expect(html).toContain("Limits each key");
		expect(html).toContain('<ul dir="ltr"');
		expect(html).toContain("1 of 4");
	});

	it("shows how it's built, leaving out what Clef was not asked", () => {
		const html = assessment(EVALUATED, "instructions");
		expect(html).toContain("Standard layout");
		expect(html).toContain("Clear parts");
		expect(html).toContain("Focused and clear");
		expect(html).not.toContain("Issues");
	});

	it("shows the repository's counts and where it is", () => {
		const html = assessment(EVALUATED, "instructions");
		expect(html).toContain("18, including 6 tests");
		expect(html).toContain("Files read");
		expect(html).toContain("16 of 18");
		expect(html).toContain(">34<");
		expect(html).toContain("Oct 27, 2026");
		expect(html).toContain('href="https://github.com/galal/rate-limiter"');
		expect(html).toContain("galal/rate-limiter");
	});

	it("names a committed secret by its path alone", () => {
		const html = assessment(EVALUATED, "instructions");
		expect(html).toContain("May contain secrets");
		expect(html).toContain(".env.production");
	});

	it("leaves the secrets out when there are none", () => {
		const summary = REPORT.summary;
		if (summary === null) throw new Error("the report should have a summary");
		const clean = { ...summary, tree: { ...summary.tree, secrets: [] } };
		const html = assessment(
			{ ...EVALUATED, report: { ...REPORT, summary: clean } },
			"instructions",
		);
		expect(html).not.toContain("May contain secrets");
	});

	it("shows no checks before the evaluation is written", () => {
		const html = assessment({ ...EVALUATED, report: null }, "instructions", "submitted");
		expect(html).not.toContain("Checks");
		expect(html).not.toContain("How it&#x27;s built");
		expect(html).toContain("Oct 27, 2026");
	});

	it("draws the code's panes beside the rail for a submission it could read", () => {
		const html = assessment(EVALUATED);
		expect(html).toContain(">Files</h2>");
		expect(html).toContain("How it&#x27;s built");
	});

	it("says a repository could not be read, leaving out what was not measured", () => {
		const html = assessment({ ...EVALUATED, report: SKIPPED }, "code", "submitted");
		expect(html).toContain("We could not read the repository");
		expect(html).not.toContain("Checks");
		expect(html).not.toContain("Files");
	});

	it.each([
		["assigned", ASSIGNED, "Not opened yet"],
		["opened", { ...ASSIGNED, openedAt: Date.UTC(2026, 9, 24) }, "Opened, not submitted yet"],
		["dormant", { ...ASSIGNED, dormantAt: Date.UTC(2026, 9, 30) }, "No reply to the reminders"],
	] as const)("shows where a %s candidate stands, with the dates", (state, submission, words) => {
		const html = assessment({ ...EVALUATED, submission, report: null }, "code", state);
		expect(html).toContain(">Assessment</h1>");
		expect(html).toContain(words);
		expect(html).toContain("Oct 23, 2026");
		expect(html).not.toContain("Checks");
	});

	it("leaves the link out of a submission with no repository", () => {
		const submission = { ...SUBMITTED, repositoryUrl: null };
		expect(assessment({ ...EVALUATED, submission }, "instructions")).not.toContain("github.com");
	});

	it("leaves out a check Clef did not answer's mark", () => {
		const report = { ...REPORT, rubric: ["Not asked"], answers: {} };
		const html = assessment({ ...EVALUATED, report }, "instructions");
		expect(html).toContain("Not asked");
		expect(html).toContain("0 of 1");
	});

	it("shows the checks' count only with checks", () => {
		const report = { ...REPORT, rubric: [] };
		expect(assessment({ ...EVALUATED, report }, "instructions")).not.toContain("Checks");
	});
});

describe("ApplicationAssessmentSkeleton", () => {
	it("draws a document for instructions", () => {
		expect(renderInEnglish(<ApplicationAssessmentSkeleton view="instructions" />)).toContain(
			'role="status"',
		);
	});

	it("draws the panes for the code", () => {
		const html = renderInEnglish(<ApplicationAssessmentSkeleton view="code" />);
		expect(html).toContain(">Files</h2>");
		expect(html).toContain('role="status"');
	});
});
