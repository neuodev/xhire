import { renderInEnglish } from "@test/intl";
import {
	newApplicationId,
	newInterviewId,
	newInterviewQuestionId,
	newNoteId,
	newSectionId,
} from "@xhire/common";
import type { Interview, InterviewQuestion, InterviewSection } from "@xhire/db/schemas";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { CallRecord } from "@/applications/interview";
import {
	ApplicationScreening,
	ApplicationScreeningSkeleton,
} from "@/components/applicants/application/screening";

/** Base UI draws a tooltip and a closed row only in a browser: here, they always show. */
vi.mock("@base-ui/react/collapsible", () => {
	const Part = ({ children }: { children: unknown }) => children;
	const Trigger = ({
		children,
		"data-track": track,
	}: {
		children: ReactNode;
		"data-track": string;
	}) => (
		<button type="button" data-track={track}>
			{children}
		</button>
	);
	return { Collapsible: { Root: Part, Trigger, Panel: Part } };
});
vi.mock("@base-ui/react/tooltip", () => {
	const Part = ({ children }: { children: unknown }) => children;
	const Trigger = ({ render }: { render: unknown }) => render;
	return { Tooltip: { Root: Part, Trigger, Portal: Part, Positioner: Part, Popup: Part } };
});

/** When the first question began. */
const STARTED = Date.UTC(2026, 9, 22, 15, 30);

/** A minute, in ms. */
const MINUTE = 60_000;

/** The interview, once it ended. */
const INTERVIEW: Interview = {
	id: newInterviewId(),
	applicationId: newApplicationId(),
	kind: "screening",
	status: "completed",
	plan: "interviews/one/plan.json",
	invitedAt: Date.UTC(2026, 9, 21),
	expiresAt: Date.UTC(2026, 9, 28),
	openedAt: Date.UTC(2026, 9, 22),
	joinedAt: STARTED,
	rejoinedAt: null,
	startedAt: STARTED,
	leftAt: null,
	endedAt: STARTED + 15 * MINUTE,
	endReason: "covered",
	video: null,
};

/** A question of the section, asked one minute in and answered. */
function question(fields: Partial<InterviewQuestion>): InterviewQuestion {
	return {
		id: newInterviewQuestionId(),
		sectionId: newSectionId(),
		position: 0,
		question: "Walk me through the payments rewrite.",
		priority: "must",
		minutes: 3,
		followUps: [],
		listenFor: [],
		code: null,
		truth: null,
		recap: "Led it with two others.",
		heard: [
			{ point: "Gives numbers", shown: true },
			{ point: "Names a trade-off", shown: true },
		],
		status: "done",
		startedAt: STARTED + MINUTE,
		endedAt: STARTED + 2 * MINUTE,
		...fields,
	};
}

/** The section with these questions. */
function section(questions: InterviewQuestion[]): InterviewSection {
	return {
		id: newSectionId(),
		interviewId: INTERVIEW.id,
		name: "resume-walkthrough",
		position: 0,
		questions,
	};
}

/** An interview held in one session, evaluated and summarised. */
const HELD: CallRecord = {
	interview: INTERVIEW,
	sections: [section([question({})])],
	notes: [
		{
			id: newNoteId(),
			interviewId: INTERVIEW.id,
			questionId: newInterviewQuestionId(),
			text: "Rewrite cut settlement time",
			createdAt: STARTED + 2 * MINUTE,
		},
		{
			id: newNoteId(),
			interviewId: INTERVIEW.id,
			questionId: null,
			text: "Calm and in order",
			createdAt: STARTED + 3 * MINUTE,
		},
	],
	sessions: [
		{
			roomSid: "RM_one",
			interviewId: INTERVIEW.id,
			openedAt: STARTED,
			seenAt: STARTED + 15 * MINUTE,
			closeReason: "user-initiated",
		},
	],
	talkedMs: 872_000,
	solutions: [],
	report: {
		skipped: null,
		summary: {
			reason: "covered",
			must: { done: 1, total: 1 },
			talkedMs: 872_000,
			transcripts: { read: 1, lost: 0 },
		},
		answers: {
			experience: { concrete: 0.8, vague: 0.2 },
			"stands-behind-cv": { contradicted: 0.6, "stands-behind": 0.4 },
			"question-1": { answered: 1 },
		},
		prompt: null,
	},
	summary: "Explains the rewrite in numbers.",
};

/** The tab for a record, as markup. */
function screening(record: CallRecord | null, state: "completed" | "invited" = "completed") {
	return renderInEnglish(<ApplicationScreening state={state} record={record} video="/video" />);
}

describe("ApplicationScreening", () => {
	it("shows the stage's picture before the invitation", () => {
		const html = renderInEnglish(
			<ApplicationScreening state="uninvited" record={null} video="/video" />,
		);
		expect(html).toContain(">Screening interview</h1>");
		expect(html).toContain("Not invited");
		expect(html).not.toContain("<aside");
	});

	it("says when the invitation runs out, beside when it was sent and opened", () => {
		const interview = {
			...INTERVIEW,
			status: "invited" as const,
			startedAt: null,
			endedAt: null,
			endReason: null,
		};
		const html = screening({ ...HELD, interview }, "invited");
		expect(html).toContain("The invitation runs out on Oct 28, 2026");
		expect(html).toContain("Oct 21, 2026");
		expect(html).toContain("Oct 22, 2026");
		expect(html).not.toContain("Questions");
	});

	it("says the interview ended before its first question", () => {
		const html = screening({ ...HELD, interview: { ...INTERVIEW, startedAt: null } });
		expect(html).toContain("Ended before the first question");
	});

	it("holds the video's place until it is built, its words centred in the frame", () => {
		const html = screening(HELD);
		expect(html).toContain(">Video</h1>");
		expect(html).toContain("Not ready yet");
		expect(html).toContain("items-center text-center");
	});

	it("lists the questions left to right, as they are in English on either language's page", () => {
		expect(screening(HELD)).toContain('<ul dir="ltr"');
	});

	it("plays the video once it is built, its place gone", () => {
		const html = screening({ ...HELD, interview: { ...INTERVIEW, video: "calls/final.mp4" } });
		expect(html).toContain('src="/video"');
		expect(html).toContain("<video");
		expect(html).not.toContain("Not ready yet");
	});

	it("shows the summary and what Clef found, leaving out each question's own answer", () => {
		const html = screening(HELD);
		expect(html).toContain("Explains the rewrite in numbers.");
		expect(html).toContain("Clear results");
		expect(html).toContain("Contradicted");
		expect(html).toContain("80%");
		expect(html).not.toContain("question-1");
	});

	it("leaves out what is not written yet", () => {
		const html = screening({ ...HELD, report: null, summary: null });
		expect(html).not.toContain("What we found");
		expect(html).not.toContain("Explains the rewrite");
	});

	it("shows how the interview went in the rail", () => {
		const html = screening(HELD);
		expect(html).toContain("Oct 22, 2026");
		expect(html).toContain("14:32 of 15:00");
		expect(html).toContain("Questions covered");
		expect(html).toContain("1 of 1");
	});

	it("leaves out why it ended while it is under way", () => {
		const interview = { ...INTERVIEW, status: "invited" as const, endReason: null, endedAt: null };
		expect(screening({ ...HELD, interview }, "invited")).not.toContain("Ended");
	});

	it("lists a section's questions with when each was asked and its points", () => {
		const html = screening(HELD);
		expect(html).toContain("Career so far");
		expect(html).toContain("1:00");
		expect(html).toContain('title="Walk me through the payments rewrite."');
		expect(html).toContain("2 of 2");
	});

	it("marks an answer that missed a point", () => {
		const heard = [
			{ point: "Gives numbers", shown: true },
			{ point: "Names a trade-off", shown: false },
		];
		const html = screening({ ...HELD, sections: [section([question({ heard })])] });
		expect(html).toContain("1 of 2");
		expect(html).toContain('aria-label="Not shown"');
	});

	it("opens a question on its recap and each listen-for point", () => {
		const html = screening(HELD);
		expect(html).toContain("Led it with two others.");
		expect(html).toContain("Gives numbers");
		expect(html).toContain('aria-label="Shown"');
	});

	it("leaves out a recap and points a question does not have", () => {
		const unrecapped = question({ recap: null, heard: [{ point: "Gives numbers", shown: true }] });
		const heardless = question({ recap: "Led it.", heard: null });
		const html = screening({ ...HELD, sections: [section([unrecapped, heardless])] });
		expect(html).toContain("Gives numbers");
		expect(html).toContain("Led it.");
	});

	it("says where a question with no points stands, and opens only one with something to show", () => {
		const record = {
			...HELD,
			sections: [
				section([
					question({ id: newInterviewQuestionId(), status: "skipped", heard: [] }),
					question({ id: newInterviewQuestionId(), recap: null, heard: [] }),
					question({
						id: newInterviewQuestionId(),
						status: "pending",
						recap: null,
						heard: null,
						startedAt: null,
						endedAt: null,
					}),
				]),
			],
		};
		const html = screening(record);
		expect(html).toContain("Skipped");
		expect(html).toContain("Not asked");
		expect(html.match(/data-track="application-question"/g)).toHaveLength(1);
	});

	it("shows the notes, one about the whole interview as general", () => {
		const html = screening(HELD);
		expect(html).toContain(">Notes<");
		expect(html).toContain("2:00");
		expect(html).toContain("Rewrite cut settlement time");
		expect(html).toContain("General");
		expect(html).toContain("Calm and in order");
	});

	it("leaves the notes out when there are none", () => {
		expect(screening({ ...HELD, notes: [] })).not.toContain(">Notes<");
	});
});

describe("ApplicationScreeningSkeleton", () => {
	it("draws the rail's labels and says it is loading", () => {
		const html = renderInEnglish(<ApplicationScreeningSkeleton />);
		expect(html).toContain('role="status"');
		expect(html).toContain("Date");
	});

	it("draws the questions and the notes, as the tab does", () => {
		const html = renderInEnglish(<ApplicationScreeningSkeleton />);
		expect(html).toContain('<ul dir="ltr"');
		expect(html).toContain("Notes");
	});
});
