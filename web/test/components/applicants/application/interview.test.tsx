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
	InterviewGroup,
	InterviewPanel,
	InterviewSkeleton,
} from "@/components/applicants/application/interview";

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

/** The interview, once it ended because every question was covered. */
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

/** The interview before Galal opened his invitation. */
const INVITED: Interview = {
	...INTERVIEW,
	status: "invited",
	openedAt: null,
	joinedAt: null,
	startedAt: null,
	endedAt: null,
	endReason: null,
};

/** A question asked one minute in, answered with both of its points, with `fields` on top. */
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

/** The section of Galal's career, with these questions. */
function section(questions: InterviewQuestion[]): InterviewSection {
	return {
		id: newSectionId(),
		interviewId: INTERVIEW.id,
		name: "resume-walkthrough",
		position: 0,
		questions,
	};
}

/** An interview held in one session and summarised, with a note on a question and a general one. */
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
	report: null,
	summary: "Explains the rewrite in numbers.",
};

/** The panel for a screening record, as markup, with `options` on top. */
function panel(
	record: CallRecord | null,
	options: {
		state?: "uninvited" | "invited" | "expired" | "completed";
		head?: string;
		properties?: ReactNode;
		children?: ReactNode;
	} = {},
): string {
	return renderInEnglish(
		<InterviewPanel
			stage="screening"
			state={options.state ?? "completed"}
			record={record}
			video="/video"
			head={options.head}
			properties={options.properties}
		>
			{options.children}
		</InterviewPanel>,
	);
}

/** HELD with these questions as its one section. */
function asking(questions: InterviewQuestion[]): CallRecord {
	return { ...HELD, sections: [section(questions)] };
}

describe("InterviewPanel", () => {
	it("shows the stage's picture and where they stand before the invitation", () => {
		const html = panel(null, { state: "uninvited" });
		expect(html).toContain(">Screening interview</h1>");
		expect(html).toContain("Not invited");
		expect(html).not.toContain("<aside");
	});

	it("says when an invitation runs out, beside when it was sent, leaving out its opening", () => {
		const html = panel({ ...HELD, interview: INVITED }, { state: "invited" });
		expect(html).toContain("The invitation runs out on Oct 28, 2026");
		expect(html).toContain("Oct 21, 2026");
		expect(html).not.toContain("Opened");
		expect(html).not.toContain("Questions");
	});

	it("says when an invitation ran out", () => {
		const html = panel({ ...HELD, interview: INVITED }, { state: "expired" });
		expect(html).toContain("The invitation ran out on Oct 28, 2026");
	});

	it("says the interview ended before its first question, on the day it ended", () => {
		const interview = { ...INTERVIEW, startedAt: null, endedAt: Date.UTC(2026, 9, 23) };
		const html = panel({ ...HELD, interview });
		expect(html).toContain("Ended before the first question");
		expect(html).toContain("Oct 22, 2026");
	});

	it("holds the video's place until it is built", () => {
		const html = panel(HELD);
		expect(html).toContain(">Video</h1>");
		expect(html).toContain("Not ready yet");
		expect(html).not.toContain("<video");
	});

	it("plays the video once it is built", () => {
		const html = panel({ ...HELD, interview: { ...INTERVIEW, video: "calls/final.mp4" } });
		expect(html).toContain('<video controls="" preload="metadata" src="/video"');
		expect(html).not.toContain("Not ready yet");
	});

	it("shows the summary, then `children`, then the sections", () => {
		const html = panel(HELD, { children: <p>What Clef found</p> });
		const summary = html.indexOf("Explains the rewrite in numbers.");
		const children = html.indexOf("What Clef found");
		expect(summary).toBeGreaterThan(-1);
		expect(children).toBeGreaterThan(summary);
		expect(html.indexOf("Career so far")).toBeGreaterThan(children);
	});

	it("leaves the summary out until it is written", () => {
		expect(panel({ ...HELD, summary: null })).not.toContain("Explains the rewrite");
	});

	it("shows how the interview went in the rail, then the tab's own properties", () => {
		const html = panel(HELD, { properties: <span>Submission link</span> });
		expect(html).toContain("Oct 22, 2026");
		expect(html).toContain("14:32 of 15:00");
		expect(html).toContain("Questions covered");
		expect(html).toContain("1 of 1");
		expect(html.indexOf("Submission link")).toBeGreaterThan(html.indexOf("1 of 1"));
	});

	it("leaves out why it ended while it is under way", () => {
		const interview = { ...INTERVIEW, endReason: null, endedAt: null };
		expect(panel({ ...HELD, interview })).not.toContain("Questions covered");
	});

	it("lists a section's questions left to right, with when each was asked", () => {
		const html = panel(HELD);
		expect(html).toContain('<ul dir="ltr"');
		expect(html).toContain("Career so far");
		expect(html).toContain("1:00");
		expect(html).toContain('title="Walk me through the payments rewrite."');
	});

	it("marks an answer that showed every point done, with how many on hover", () => {
		const html = panel(HELD);
		expect(html).toContain('aria-label="2 of 2"');
		expect(html).toContain("text-status-done");
	});

	it("marks an answer that missed a point as under way, the point as not shown", () => {
		const heard = [
			{ point: "Gives numbers", shown: true },
			{ point: "Names a trade-off", shown: false },
		];
		const html = panel(asking([question({ heard })]));
		expect(html).toContain('aria-label="1 of 2"');
		expect(html).toContain("text-status-in-progress");
		expect(html).toContain('aria-label="Shown"');
		expect(html).toContain('aria-label="Not shown"');
	});

	it("opens a question on its recap and each listen-for point, in their own words' direction", () => {
		const html = panel(HELD);
		expect(html).toContain("Led it with two others.");
		expect(html).toContain('<li dir="auto"');
		expect(html).toContain("Gives numbers");
	});

	it("leaves out a recap and points a question does not have", () => {
		const unrecapped = question({ recap: null, heard: [{ point: "Gives numbers", shown: true }] });
		const heardless = question({ recap: "Led it.", heard: null });
		const html = panel(asking([unrecapped, heardless]));
		expect(html).toContain("Gives numbers");
		expect(html).toContain("Led it.");
		expect(html.match(/data-track="application-question"/g)).toHaveLength(2);
	});

	it("names where a question without points stands, opening only one with something to show", () => {
		const html = panel(
			asking([
				question({ status: "skipped", heard: [] }),
				question({ status: "in-progress", recap: null, heard: [], endedAt: null }),
				question({ status: "pending", recap: null, heard: null, startedAt: null, endedAt: null }),
			]),
		);
		expect(html).toContain('aria-label="Skipped"');
		expect(html).toContain("text-status-stopped");
		expect(html).toContain('aria-label="Not finished"');
		expect(html).toContain('aria-label="Not asked"');
		expect(html).toContain("text-status-backlog");
		expect(html.match(/data-track="application-question"/g)).toHaveLength(1);
	});

	it("opens a question about code on the lines it asked about, where they are read from", () => {
		const code = { path: "src/limiter.ts", from: 42, to: 67 };
		const html = panel(asking([question({ recap: null, heard: null, code })]), {
			head: "/head",
		});
		expect(html).toContain('data-track="application-question"');
		expect(html).toContain("src/limiter.ts:42-67");
	});

	it("leaves out the lines of a question about code with nowhere to read them from", () => {
		const code = { path: "src/limiter.ts", from: 42, to: 67 };
		const html = panel(asking([question({ code })]));
		expect(html).not.toContain("src/limiter.ts:42-67");
	});

	it("shows the notes, each when it was taken, one about the whole interview as general", () => {
		const html = panel(HELD);
		expect(html).toContain(">Notes<");
		expect(html).toContain("2:00");
		expect(html).toContain("Rewrite cut settlement time");
		expect(html).toContain("General");
		expect(html).toContain("Calm and in order");
	});

	it("leaves the notes out when there are none", () => {
		expect(panel({ ...HELD, notes: [] })).not.toContain(">Notes<");
	});
});

describe("InterviewGroup", () => {
	it("names its part over the card it holds", () => {
		const html = renderInEnglish(
			<InterviewGroup title="Coding question">
				<div>Card</div>
			</InterviewGroup>,
		);
		expect(html).toBe(
			'<section class="flex flex-col gap-2"><h2 class="px-1 text-ui-label text-ink">Coding question</h2><div>Card</div></section>',
		);
	});
});

describe("InterviewSkeleton", () => {
	it("says it is loading, with the rail's labels and the notes, and what `children` draw", () => {
		const html = renderInEnglish(
			<InterviewSkeleton>
				<p>Summary loading</p>
			</InterviewSkeleton>,
		);
		expect(html).toContain('role="status"');
		expect(html).toContain("Date");
		expect(html).toContain("Length");
		expect(html).toContain("Notes");
		expect(html).toContain("Summary loading");
		expect(html.match(/<ul dir="ltr"/g)).toHaveLength(6);
	});

	it("adds the tab's own labels to the rail", () => {
		const html = renderInEnglish(
			<InterviewSkeleton rail={["Submission"]}>
				<p>Coding question loading</p>
			</InterviewSkeleton>,
		);
		expect(html).toContain("Submission");
	});
});
