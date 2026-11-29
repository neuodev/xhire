import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
	asApplicationId,
	asInterviewId,
	asInterviewQuestionId,
	asJobId,
	asSectionId,
} from "@xhire/common";
import type { Interview, InterviewSolution } from "@xhire/db/schemas";

import type { TechnicalRecord } from "@/applications/interview";
import {
	ApplicationTechnical,
	ApplicationTechnicalSkeleton,
} from "@/components/applicants/application/technical";
import { VIDEO } from "@/components/landing/assets";

/**
 * An application's Technical tab: the interview, with its coding question and the solutions saved
 * for it before its questions, and a link to the submission it reviewed in the rail; a coding
 * question with no solution saved; an interview with no coding question; one whose assessment was
 * not submitted, so the rail has no link; before the invitation; and the tab while it loads. A
 * question about the code shows where its lines are, the page's head route answered here as not
 * kept (Lines' stories show the lines themselves). Every other state of the interview itself is in
 * Interview's stories, and of the solutions in Solutions'. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Applicants/Application/Technical",
	component: ApplicationTechnical,
	parameters: { nextjs: { appDirectory: true } },
	args: {
		state: "completed",
		record: null,
		video: VIDEO.src("en", "dark"),
		ids: {
			id: asJobId("6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d"),
			applicationId: asApplicationId("0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60"),
		},
		head: "/storybook/technical/head",
		submitted: true,
	},
	beforeEach: answerHead,
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col overflow-y-auto bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ApplicationTechnical>;

export default meta;

/** A story of the tab. */
type Story = StoryObj<typeof meta>;

/** A minute, in ms: 60 × 1,000 = 60,000. */
const MINUTE_MS = 60 * 1000;

/** When the first question began, in ms since the epoch: 3 Nov 2026, 17:00 UTC. */
const STARTED = Date.UTC(2026, 10, 3, 17);

/** The interview the stories show, and its one section. */
const INTERVIEW_ID = asInterviewId("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");
const SECTION = asSectionId("1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a");

/** The time talked from the first question on: 58 minutes 10 seconds, in ms. */
const TALKED_MS = 3_490_000;

/** The answer for a repository not kept. */
const NOT_FOUND = 404;

/**
 * Answers the asked lines' download as not kept, and every other fetch as the browser would, until
 * the story is left.
 */
function answerHead(): () => void {
	const real = globalThis.fetch;
	globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
		const asked = input instanceof Request ? input.url : String(input);
		if (new URL(asked, location.origin).pathname === "/storybook/technical/head")
			return new Response(null, { status: NOT_FOUND });
		return real(input, init);
	};
	return () => {
		globalThis.fetch = real;
	};
}

/** The interview, held and ended once its questions were covered, its video built. */
const INTERVIEW: Interview = {
	id: INTERVIEW_ID,
	applicationId: asApplicationId("0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60"),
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
	endedAt: STARTED + TALKED_MS,
	endReason: "covered",
	video: "calls/final.mp4",
};

/** The simplest solution, judged working. */
const NAIVE: InterviewSolution = {
	interviewId: INTERVIEW_ID,
	approach: "naive",
	language: "python",
	code: [
		"def merge(lists):",
		"    merged = [value for values in lists for value in values]",
		"    return sorted(merged)",
	].join("\n"),
	time: "O(n log n)",
	space: "O(n)",
	status: "working",
	notes: "Reached for sorting first, and said why it is not the best.",
	savedAt: STARTED + 40 * MINUTE_MS,
};

/** The better solution, on a heap, judged incomplete. */
const OPTIMIZED: InterviewSolution = {
	interviewId: INTERVIEW_ID,
	approach: "optimized",
	language: "python",
	code: [
		"import heapq",
		"",
		"def merge(lists):",
		"    heap = [(values[0], i, 0) for i, values in enumerate(lists) if values]",
		"    heapq.heapify(heap)",
		"    merged = []",
		"    while heap:",
		"        value, i, j = heapq.heappop(heap)",
		"        merged.append(value)",
	].join("\n"),
	time: "O(n log k)",
	space: "O(k)",
	status: "incomplete",
	notes: null,
	savedAt: STARTED + 55 * MINUTE_MS,
};

/** An interview held, with a question about the code, and both solutions saved. */
const HELD: TechnicalRecord = {
	interview: INTERVIEW,
	sections: [
		{
			id: SECTION,
			interviewId: INTERVIEW_ID,
			name: "decisions",
			position: 0,
			questions: [
				{
					id: asInterviewQuestionId("3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d"),
					sectionId: SECTION,
					position: 0,
					question: "Why a token bucket rather than a fixed window?",
					priority: "must",
					minutes: 3,
					followUps: [],
					listenFor: [],
					code: { path: "src/limiter.ts", from: 42, to: 67 },
					truth: null,
					recap: "A fixed window lets a burst through at its edge; the bucket smooths it.",
					heard: [
						{ point: "Names the burst at the window's edge", shown: true },
						{ point: "Weighs the cost in Redis", shown: false },
					],
					status: "done",
					startedAt: STARTED + MINUTE_MS,
					endedAt: STARTED + 5 * MINUTE_MS,
				},
			],
		},
	],
	notes: [],
	sessions: [
		{
			roomSid: "RM_one",
			interviewId: INTERVIEW_ID,
			openedAt: STARTED,
			seenAt: STARTED + TALKED_MS,
			closeReason: "user-initiated",
		},
	],
	talkedMs: TALKED_MS,
	solutions: [NAIVE, OPTIMIZED],
	report: null,
	summary:
		"Knows why his limiter is built as it is. Solved the coding question simply, then partway better.",
	question: {
		title: "Merge k sorted lists",
		difficulty: "hard",
		statement: "Merge k sorted lists into one sorted list.",
	},
};

/** Held: the coding question and its solutions, the questions, and the link to the submission. */
export const Held: Story = { args: { record: HELD } };

/** A coding question with no solution saved: the card says so. */
export const NoSolutions: Story = { args: { record: { ...HELD, solutions: [] } } };

/** An interview with no coding question: the questions alone. */
export const NoCodingQuestion: Story = {
	args: { record: { ...HELD, question: null, solutions: [] } },
};

/** No assessment submitted: the rail has no link to it. */
export const NotSubmitted: Story = { args: { record: HELD, submitted: false } };

/** Before the invitation: the stage's picture, and where the applicant stands. */
export const NotInvited: Story = { args: { state: "uninvited", record: null } };

/** The tab while it loads: the video, the coding question and the questions, and the rail. */
export const Loading: Story = { render: () => <ApplicationTechnicalSkeleton /> };
