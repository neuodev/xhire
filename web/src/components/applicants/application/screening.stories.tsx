import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
	asApplicationId,
	asInterviewId,
	asInterviewQuestionId,
	asNoteId,
	asSectionId,
} from "@xhire/common";
import type { Interview, ScreeningReport } from "@xhire/db/schemas";

import type { CallRecord } from "@/applications/interview";
import {
	ApplicationScreening,
	ApplicationScreeningSkeleton,
} from "@/components/applicants/application/screening";
import { VIDEO } from "@/components/landing/assets";

/**
 * An application's Screening tab: the interview, with what Clef found of it as a whole between its
 * summary and its questions; held and not evaluated yet; an evaluation that found nothing to read;
 * before the invitation; and the tab while it loads. Every other state of the interview itself is
 * in Interview's stories. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Screening",
	component: ApplicationScreening,
	args: { state: "completed", record: null, video: VIDEO.src("en", "dark") },
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col overflow-y-auto bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ApplicationScreening>;

export default meta;

/** A story of the tab. */
type Story = StoryObj<typeof meta>;

/** A minute, in ms: 60 × 1,000 = 60,000. */
const MINUTE_MS = 60 * 1000;

/** When the first question began, in ms since the epoch: 22 Oct 2026, 15:30 UTC. */
const STARTED = Date.UTC(2026, 9, 22, 15, 30);

/** The interview the stories show, and its one section. */
const INTERVIEW_ID = asInterviewId("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");
const SECTION = asSectionId("1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a");

/** The time talked from the first question on: 14 minutes 32 seconds, in ms. */
const TALKED_MS = 872_000;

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

/** What evaluating it found: an answer to each of the screening's questions. */
const REPORT: ScreeningReport = {
	skipped: null,
	summary: {
		reason: "covered",
		must: { done: 2, total: 2 },
		talkedMs: TALKED_MS,
		transcripts: { read: 1, lost: 0 },
	},
	answers: {
		experience: { concrete: 0.8, vague: 0.2 },
		ownership: { own: 0.7, mixed: 0.3 },
		"technical-depth": { working: 0.55, deep: 0.45 },
		"ai-judgement": { critical: 0.6, uncritical: 0.4 },
		collaboration: { specific: 0.9, general: 0.1 },
		"problem-solving": { reasoned: 0.75, reactive: 0.25 },
		"stands-behind-cv": { "stands-behind": 0.7, wavered: 0.3 },
	},
	prompt: null,
};

/** An interview held in one call, evaluated and summarised. */
const HELD: CallRecord = {
	interview: INTERVIEW,
	sections: [
		{
			id: SECTION,
			interviewId: INTERVIEW_ID,
			name: "resume-walkthrough",
			position: 0,
			questions: [
				{
					id: asInterviewQuestionId("3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d"),
					sectionId: SECTION,
					position: 0,
					question: "Walk me through the payments rewrite you led at your last job.",
					priority: "must",
					minutes: 3,
					followUps: [],
					listenFor: [],
					code: null,
					truth: null,
					recap:
						"Led it with two others over six months; cut settlement from two days to two hours.",
					heard: [
						{ point: "Gives numbers", shown: true },
						{ point: "Names a trade-off", shown: true },
					],
					status: "done",
					startedAt: STARTED + MINUTE_MS,
					endedAt: STARTED + 4 * MINUTE_MS,
				},
				{
					id: asInterviewQuestionId("4b5c6d7e-8f9a-4b0c-9d1e-2f3a4b5c6d7e"),
					sectionId: SECTION,
					position: 1,
					question: "Why are you looking to move now?",
					priority: "must",
					minutes: 2,
					followUps: [],
					listenFor: [],
					code: null,
					truth: null,
					recap: "Wants to own a product end to end, which his team does not.",
					heard: [{ point: "Says what he wants next", shown: true }],
					status: "done",
					startedAt: STARTED + 5 * MINUTE_MS,
					endedAt: STARTED + 7 * MINUTE_MS,
				},
			],
		},
	],
	notes: [
		{
			id: asNoteId("9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d"),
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
	talkedMs: TALKED_MS,
	solutions: [],
	report: REPORT,
	summary:
		"Explains the payments rewrite in numbers and stands behind his CV. Wants to own a product.",
};

/** Evaluated: the summary, then what Clef found, then the questions. */
export const Evaluated: Story = { args: { record: HELD } };

/** Held and not evaluated yet: no summary or findings, the questions alone. */
export const NotEvaluated: Story = { args: { record: { ...HELD, report: null, summary: null } } };

/** An evaluation with nothing to read: no findings. */
export const NothingFound: Story = {
	args: {
		record: {
			...HELD,
			report: { ...REPORT, skipped: "no-transcript", answers: {} },
			summary: null,
		},
	},
};

/** Before the invitation: the stage's picture, and where the applicant stands. */
export const NotInvited: Story = { args: { state: "uninvited", record: null } };

/** The tab while it loads: the video, its summary and findings, and the rail. */
export const Loading: Story = { render: () => <ApplicationScreeningSkeleton /> };
