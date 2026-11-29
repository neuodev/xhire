import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
	asApplicationId,
	asInterviewId,
	asInterviewQuestionId,
	asNoteId,
	asSectionId,
} from "@xhire/common";
import type { Interview, InterviewQuestion, InterviewSection } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import type { CallRecord } from "@/applications/interview";
import { InterviewPanel, InterviewSkeleton } from "@/components/applicants/application/interview";
import { VIDEO } from "@/components/landing/assets";

/**
 * What an application's Screening and Technical tabs share: the stage's picture before the
 * invitation; while it runs, once it ran out, or when the interview ended before its first
 * question, with when it was sent and opened; then, once it began, its video (or its place until it
 * is built), its summary and each section's questions, beside a rail of how it went and the
 * interviewer's notes. Questions show every way an answer goes: every point shown, one missed,
 * skipped, not finished, not asked, and one about the submitted code, whose lines are read from
 * the page's head route (answered here as not kept, as Lines' stories show the lines themselves).
 * Also an interview under way, one without notes, long content, and the tab while it loads, with
 * and without its own rail's properties. The tabs' own parts (Clef's findings, the coding question)
 * are in Screening's and Technical's stories. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Interview",
	component: InterviewPanel,
	args: {
		stage: "screening",
		state: "completed",
		record: null,
		video: VIDEO.src("en", "dark"),
		children: null,
	},
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col overflow-y-auto bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof InterviewPanel>;

export default meta;

/** A story of the panel. */
type Story = StoryObj<typeof meta>;

/** A minute, in ms: 60 × 1,000 = 60,000. */
const MINUTE_MS = 60 * 1000;

/** When the first question began, in ms since the epoch: 22 Oct 2026, 15:30 UTC. */
const STARTED = Date.UTC(2026, 9, 22, 15, 30);

/** The interview the stories show. */
const INTERVIEW_ID = asInterviewId("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** Its sections. */
const CAREER = asSectionId("1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a");
const SKILLS = asSectionId("2e3f4a5b-6c7d-4e8f-9a0b-1c2d3e4f5a6b");

/** Where the asked lines are read from: answered as not kept (answerHead). */
const HEAD = "/storybook/interview/head";

/** The answer for a repository not kept. */
const NOT_FOUND = 404;

/** The interview, held and ended once its questions were covered, its video built. */
const INTERVIEW: Interview = {
	id: INTERVIEW_ID,
	applicationId: asApplicationId("0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60"),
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
	endedAt: STARTED + 15 * MINUTE_MS,
	endReason: "covered",
	video: "calls/final.mp4",
};

/** An invitation sent on 21 Oct 2026, running out on 28 Oct, opened on 22 Oct, never started. */
const INVITED: Interview = {
	...INTERVIEW,
	status: "invited",
	joinedAt: null,
	startedAt: null,
	endedAt: null,
	endReason: null,
	video: null,
};

/** A question of the career section, asked `minute` minutes in, answered with every point shown. */
function question(
	id: string,
	minute: number,
	fields: Partial<InterviewQuestion> = {},
): InterviewQuestion {
	return {
		id: asInterviewQuestionId(id),
		sectionId: CAREER,
		position: minute,
		question: "Walk me through the payments rewrite you led at your last job.",
		priority: "must",
		minutes: 3,
		followUps: [],
		listenFor: [],
		code: null,
		truth: null,
		recap: "Led it with two others over six months; cut settlement from two days to two hours.",
		heard: [
			{ point: "Gives numbers", shown: true },
			{ point: "Names a trade-off", shown: true },
		],
		status: "done",
		startedAt: STARTED + minute * MINUTE_MS,
		endedAt: STARTED + (minute + 2) * MINUTE_MS,
		...fields,
	};
}

/** Every way an answer goes, one question each. */
const QUESTIONS: InterviewQuestion[] = [
	question("3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d", 0),
	question("4b5c6d7e-8f9a-4b0c-9d1e-2f3a4b5c6d7e", 3, {
		question: "What would you do differently if you ran it again?",
		recap: "Would move the reconciliation job first; did not say why.",
		heard: [
			{ point: "Gives a reason", shown: false },
			{ point: "Owns a mistake", shown: true },
		],
	}),
	question("5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f", 6, {
		question: "Tell me about a time you disagreed with your manager.",
		recap: null,
		heard: [],
		status: "skipped",
		endedAt: null,
	}),
	question("6d7e8f9a-0b1c-4d2e-9f3a-4b5c6d7e8f9a", 8, {
		question: "How did you hand the system over when you left?",
		recap: "Started on the runbook, then the call ran out of time.",
		heard: null,
		status: "in-progress",
		endedAt: null,
	}),
	question("7e8f9a0b-1c2d-4e3f-8a4b-5c6d7e8f9a0b", 0, {
		question: "Why did you leave?",
		recap: null,
		heard: null,
		status: "pending",
		startedAt: null,
		endedAt: null,
	}),
];

/** A question about the submitted code, answered, with the lines it asked about. */
const ABOUT_CODE = question("8f9a0b1c-2d3e-4f4a-9b5c-6d7e8f9a0b1c", 11, {
	sectionId: SKILLS,
	question: "Why does take() read the bucket before it checks the client?",
	recap: "Said it saves a round trip to Redis.",
	heard: [{ point: "Knows the race", shown: true }],
	code: { path: "src/limiter.ts", from: 42, to: 67 },
});

/** The sections, in order. */
const SECTIONS: InterviewSection[] = [
	{
		id: CAREER,
		interviewId: INTERVIEW_ID,
		name: "resume-walkthrough",
		position: 0,
		questions: QUESTIONS,
	},
	{
		id: SKILLS,
		interviewId: INTERVIEW_ID,
		name: "technical-skills",
		position: 1,
		questions: [ABOUT_CODE],
	},
];

/** An interview held in one call, evaluated and summarised, with a note on a question and one in general. */
const HELD: CallRecord = {
	interview: INTERVIEW,
	sections: SECTIONS,
	notes: [
		{
			id: asNoteId("9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d"),
			interviewId: INTERVIEW_ID,
			questionId: asInterviewQuestionId("3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d"),
			text: "Rewrite cut settlement time",
			createdAt: STARTED + 2 * MINUTE_MS,
		},
		{
			id: asNoteId("0b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e"),
			interviewId: INTERVIEW_ID,
			questionId: null,
			text: "Calm and in order throughout",
			createdAt: STARTED + 14 * MINUTE_MS,
		},
	],
	sessions: [
		{
			roomSid: "RM_one",
			interviewId: INTERVIEW_ID,
			openedAt: STARTED,
			seenAt: STARTED + 15 * MINUTE_MS,
			closeReason: "user-initiated",
		},
	],
	talkedMs: 872_000,
	solutions: [],
	report: null,
	summary:
		"Explains the payments rewrite in numbers and owns its mistakes. Vague on who owned on-call, and did not get to why he left.",
};

/**
 * Answers the asked lines' download as not kept, and every other fetch as the browser would, until
 * the story is left.
 */
function answerHead(): () => () => void {
	return () => {
		const real = globalThis.fetch;
		globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
			const asked = input instanceof Request ? input.url : String(input);
			if (new URL(asked, location.origin).pathname === HEAD)
				return new Response(null, { status: NOT_FOUND });
			return real(input, init);
		};
		return () => {
			globalThis.fetch = real;
		};
	};
}

/** Held: its video, summary and questions, beside how it went and the notes. */
export const Held: Story = { args: { record: HELD } };

/** The technical interview's: a question about the code, with where its lines are. */
export const AboutTheCode: Story = {
	args: {
		stage: "technical",
		record: { ...HELD, interview: { ...INTERVIEW, kind: "technical" } },
		head: HEAD,
	},
	beforeEach: answerHead(),
};

/** Its video not built yet: its place, in the player's shape. */
export const VideoWaiting: Story = {
	args: { record: { ...HELD, interview: { ...INTERVIEW, video: null } } },
};

/** Not summarised yet, with no notes taken: the questions alone, beside how it went. */
export const Unsummarised: Story = { args: { record: { ...HELD, summary: null, notes: [] } } };

/** Under way: no end, and no reason why it ended, in the rail. */
export const UnderWay: Story = {
	args: {
		state: "started",
		record: {
			...HELD,
			interview: { ...INTERVIEW, status: "invited", endedAt: null, endReason: null, video: null },
			summary: null,
		},
	},
};

/** Each reason an interview ends for, in its rail: the candidate left. */
export const CandidateLeft: Story = {
	args: { record: { ...HELD, interview: { ...INTERVIEW, endReason: "candidate-left" } } },
};

/** Out of time. */
export const OutOfTime: Story = {
	args: { record: { ...HELD, interview: { ...INTERVIEW, endReason: "out-of-time" } } },
};

/** The candidate asked to end it. */
export const CandidateAsked: Story = {
	args: { record: { ...HELD, interview: { ...INTERVIEW, endReason: "candidate-asked" } } },
};

/** Long content: long questions, recaps, points and notes, in many questions. */
export const Long: Story = {
	args: {
		record: {
			...HELD,
			summary: Array.from({ length: 3 }, () => HELD.summary).join(" "),
			sections: [
				{
					id: CAREER,
					interviewId: INTERVIEW_ID,
					name: "resume-walkthrough",
					position: 0,
					questions: Array.from({ length: 8 }, (_, index) =>
						question(`1f2a3b4c-5d6e-4f7a-8b9c-0d1e2f3a4b${String(index).padStart(2, "0")}`, index, {
							question:
								"Walk me through the payments rewrite you led at your last job: what it replaced, who worked on it with you, how you moved the traffic over, and what you would do differently if you ran it again today.",
							recap: [
								"Led it with two others over six months, replacing a nightly batch with a stream of events.",
								"Moved the traffic over one merchant at a time behind a flag, and rolled back twice.",
								"Would write the reconciliation job first next time.",
							].join("\n"),
							heard: [
								{ point: "Gives numbers for what changed, before and after", shown: true },
								{ point: "Names a trade-off and why it was worth it", shown: index % 2 === 0 },
								{ point: "Says what he would do differently", shown: true },
							],
						}),
					),
				},
			],
			notes: Array.from({ length: 6 }, (_, index) => ({
				id: asNoteId(`2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c${String(index).padStart(2, "0")}`),
				interviewId: INTERVIEW_ID,
				questionId:
					index === 0 ? null : asInterviewQuestionId("3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d"),
				text: "Answered in numbers, then walked through the rollback in order without being asked.",
				createdAt: STARTED + (index + 1) * MINUTE_MS,
			})),
		},
	},
};

/** Invited: when the invitation runs out, beside when it was sent and opened. */
export const Invited: Story = {
	args: { state: "invited", record: { ...HELD, interview: INVITED } },
};

/** Invited and not opened yet: the rail has only when it was sent. */
export const InvitedUnopened: Story = {
	args: { state: "invited", record: { ...HELD, interview: { ...INVITED, openedAt: null } } },
};

/** The invitation ran out unopened: when it did. */
export const Expired: Story = {
	args: {
		state: "expired",
		record: { ...HELD, interview: { ...INVITED, status: "dormant", openedAt: null } },
	},
};

/** It ended before its first question: that it did. */
export const EndedBeforeFirstQuestion: Story = {
	args: {
		record: {
			...HELD,
			interview: { ...INVITED, status: "completed", endedAt: STARTED, endReason: "candidate-left" },
		},
	},
};

/** Before the invitation: the stage's picture, and where the applicant stands. */
export const NotInvited: Story = { args: { state: "uninvited", record: null } };

/** The tab while it loads: the video, the sections of questions, and the rail. */
export const Loading: Story = { render: () => <InterviewSkeleton>{null}</InterviewSkeleton> };

/** The technical interview's tab while it loads, its link to the submission in the rail. */
function LoadingTechnical() {
	const t = useTranslations("applicants.application.technical");
	return <InterviewSkeleton rail={[t("submission")]}>{null}</InterviewSkeleton>;
}

/** The tab while it loads, with a property of its own in the rail. */
export const LoadingWithRail: Story = { render: () => <LoadingTechnical /> };
