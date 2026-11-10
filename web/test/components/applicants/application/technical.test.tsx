import { renderInEnglish } from "@test/intl";
import {
	newApplicationId,
	newInterviewId,
	newInterviewQuestionId,
	newJobId,
	newSectionId,
} from "@xhire/common";
import type { Interview, InterviewSolution } from "@xhire/db/schemas";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { TechnicalRecord } from "@/applications/interview";
import {
	ApplicationTechnical,
	ApplicationTechnicalSkeleton,
} from "@/components/applicants/application/technical";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

/** Base UI draws a tooltip and a closed row only in a browser: here, they always show. */
vi.mock("@base-ui/react/collapsible", () => {
	const Part = ({ children }: { children: unknown }) => children;
	const Trigger = ({ children }: { children: ReactNode }) => (
		<button type="button">{children}</button>
	);
	return { Collapsible: { Root: Part, Trigger, Panel: Part } };
});
vi.mock("@base-ui/react/tooltip", () => {
	const Part = ({ children }: { children: unknown }) => children;
	const Trigger = ({ render }: { render: unknown }) => render;
	return { Tooltip: { Root: Part, Trigger, Portal: Part, Positioner: Part, Popup: Part } };
});

/** The application the rail's link leads to. */
const IDS = { id: newJobId(), applicationId: newApplicationId() };

/** When the first question began. */
const STARTED = Date.UTC(2026, 10, 3, 17);

/** The interview, once it ended. */
const INTERVIEW: Interview = {
	id: newInterviewId(),
	applicationId: IDS.applicationId,
	kind: "technical",
	status: "completed",
	plan: "interviews/one/plan.json",
	invitedAt: Date.UTC(2026, 10, 1),
	expiresAt: Date.UTC(2026, 10, 8),
	openedAt: STARTED,
	joinedAt: STARTED,
	rejoinedAt: null,
	startedAt: STARTED,
	leftAt: null,
	endedAt: STARTED + 3_490_000,
	endReason: "covered",
	video: null,
};

/** The simplest solution, saved with nothing judged. */
const SOLUTION: InterviewSolution = {
	interviewId: INTERVIEW.id,
	approach: "naive",
	language: "python",
	code: "def merge(lists): pass",
	time: null,
	space: null,
	status: null,
	notes: null,
	savedAt: STARTED,
};

/** An interview held, with a question about the code and a solution saved. */
const HELD: TechnicalRecord = {
	interview: INTERVIEW,
	sections: [
		{
			id: newSectionId(),
			interviewId: INTERVIEW.id,
			name: "decisions",
			position: 0,
			questions: [
				{
					id: newInterviewQuestionId(),
					sectionId: newSectionId(),
					position: 0,
					question: "Why a token bucket?",
					priority: "must",
					minutes: 3,
					followUps: [],
					listenFor: [],
					code: { path: "src/limiter.ts", from: 42, to: 67 },
					truth: null,
					recap: null,
					heard: null,
					status: "pending",
					startedAt: null,
					endedAt: null,
				},
			],
		},
	],
	notes: [],
	sessions: [],
	talkedMs: 3_490_000,
	solutions: [SOLUTION],
	report: null,
	summary: null,
	question: { title: "Merge k sorted lists", difficulty: "hard", statement: "Merge them." },
};

/** The tab for a record, as markup. */
function technical(record: TechnicalRecord | null, submitted = true) {
	return renderInEnglish(
		<ApplicationTechnical
			state="completed"
			record={record}
			video="/video"
			ids={IDS}
			head="/head"
			submitted={submitted}
		/>,
	);
}

describe("ApplicationTechnical", () => {
	it("shows the stage's picture before the invitation", () => {
		const html = technical(null);
		expect(html).toContain(">Technical interview</h1>");
		expect(html).not.toContain("Coding question");
	});

	it("says it ended before its first question", () => {
		const html = technical({ ...HELD, interview: { ...INTERVIEW, startedAt: null } });
		expect(html).toContain(">Technical interview</h1>");
		expect(html).toContain("Ended before the first question");
	});

	it("shows the coding question and how hard it is", () => {
		const html = technical(HELD);
		expect(html).toContain("Coding question");
		expect(html).toMatch(/<header dir="ltr"[\s\S]*?<h3[^>]*>Merge k sorted lists/);
		expect(html).toContain("Hard");
		expect(html).toContain("def merge(lists): pass");
	});

	it("leaves out the coding question for an interview with none", () => {
		expect(technical({ ...HELD, question: null })).not.toContain("Coding question");
	});

	it("names its sections and opens a question on where its lines are", () => {
		const html = technical(HELD);
		expect(html).toContain(">Technical decisions</h2>");
		expect(html).toContain("src/limiter.ts:42-67");
	});

	it("measures its length against the technical interview's time", () => {
		expect(technical(HELD)).toContain("58:10 of 60:00");
	});

	it("links to the submission in the rail", () => {
		const html = technical(HELD);
		expect(html).toContain("Submission");
		expect(html).toContain('data-track="application-submission"');
		expect(html).toContain("tab=assessment");
	});

	it("has no link before an assessment was submitted", () => {
		expect(technical(HELD, false)).not.toContain("Submission");
	});
});

describe("ApplicationTechnicalSkeleton", () => {
	it("draws the rail's labels and says it is loading", () => {
		const html = renderInEnglish(<ApplicationTechnicalSkeleton />);
		expect(html).toContain('role="status"');
		expect(html).toContain("Length");
	});

	it("draws the coding question, the questions and the whole rail, as the tab does", () => {
		const html = renderInEnglish(<ApplicationTechnicalSkeleton />);
		expect(html).toContain("Coding question");
		expect(html).toContain("<header");
		expect(html).toContain('<ul dir="ltr"');
		expect(html).toContain("Submission");
		expect(html).toContain("Notes");
	});
});
