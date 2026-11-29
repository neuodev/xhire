import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asCvId } from "@xhire/common";

import type { AssessmentReach, InterviewReach } from "@/applications/progress";
import { Timeline, TimelineSkeleton } from "@/components/applications/timeline";

/**
 * Where a candidate's application to a job stands, on its own page: each stage with what happens
 * in it, the ones done checked, the current one marked. One story per point the application can
 * be at: candidate analysis reading it; the screening interview open, started, run out or done;
 * the assessment open or in review; the technical interview open, started, run out or done; a CV
 * whose name is long; and the stages while the page loads. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Applications/Timeline",
	component: Timeline,
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="max-w-xl p-6">
				<Story />
			</div>
		),
	],
	args: {
		sent: {
			appliedAt: Date.UTC(2026, 9, 8, 11, 37),
			cvId: asCvId("3e7a1c9b-5d2f-4a8e-b6c4-1f0d9e8a7b6c"),
			cvName: "galal-ahmed-cv.pdf",
		},
		screening: { standing: "not-invited" },
		assessment: { standing: "not-invited" },
		technical: { standing: "not-invited" },
	},
} satisfies Meta<typeof Timeline>;

export default meta;

/** A story of the timeline. */
type Story = StoryObj<typeof meta>;

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the screening interview's invitation was sent: 10 Oct 2026, 15:00 UTC. */
const INVITED_AT = Date.UTC(2026, 9, 10, 15);

/** When an invitation runs out: a week after it was sent, 7 × 86,400,000 ms later. */
const EXPIRES_AT = INVITED_AT + 7 * DAY_MS;

/** The screening interview, open and not started. */
const SCREENING_OPEN: InterviewReach = {
	standing: "open",
	expiresAt: EXPIRES_AT,
	href: "#screening",
	started: false,
};

/** The screening interview, held two days after the invitation. */
const SCREENING_DONE: InterviewReach = { standing: "completed", endedAt: INVITED_AT + 2 * DAY_MS };

/** The assessment, submitted four days after the screening interview. */
const SUBMITTED_AT = INVITED_AT + 6 * DAY_MS;

/** The assessment, once it passed its review. */
const ASSESSMENT_PASSED: AssessmentReach = { standing: "passed", submittedAt: SUBMITTED_AT };

/** The technical interview, open from the day after the assessment passed. */
const TECHNICAL_OPEN: InterviewReach = {
	standing: "open",
	expiresAt: SUBMITTED_AT + 8 * DAY_MS,
	href: "#technical",
	started: false,
};

/** Candidate analysis reading the application, nothing invited yet. */
export const Analysing: Story = {};

/** The screening interview open: the way to start it, until when it runs. */
export const ScreeningOpen: Story = { args: { screening: SCREENING_OPEN } };

/** The screening interview stopped before it finished: the way to continue it. */
export const ScreeningStarted: Story = {
	args: { screening: { ...SCREENING_OPEN, started: true } },
};

/** The screening interview's invitation ran out before it was held. */
export const ScreeningRanOut: Story = {
	args: { screening: { standing: "dormant", expiresAt: EXPIRES_AT } },
};

/** The screening interview held, waiting to hear back. */
export const ScreeningDone: Story = { args: { screening: SCREENING_DONE } };

/** The assessment open: the way into it. */
export const AssessmentOpen: Story = {
	args: { screening: SCREENING_DONE, assessment: { standing: "open", href: "#assessment" } },
};

/** The assessment submitted, in review. */
export const AssessmentInReview: Story = {
	args: {
		screening: SCREENING_DONE,
		assessment: { standing: "in-review", submittedAt: SUBMITTED_AT },
	},
};

/** The assessment passed, the technical interview open: the way to start it. */
export const TechnicalOpen: Story = {
	args: { screening: SCREENING_DONE, assessment: ASSESSMENT_PASSED, technical: TECHNICAL_OPEN },
};

/** The technical interview stopped before it finished: the way to continue it. */
export const TechnicalStarted: Story = {
	args: {
		screening: SCREENING_DONE,
		assessment: ASSESSMENT_PASSED,
		technical: { ...TECHNICAL_OPEN, started: true },
	},
};

/** The technical interview's invitation ran out before it was held. */
export const TechnicalRanOut: Story = {
	args: {
		screening: SCREENING_DONE,
		assessment: ASSESSMENT_PASSED,
		technical: { standing: "dormant", expiresAt: SUBMITTED_AT + 8 * DAY_MS },
	},
};

/** Every stage done, the technical interview held. */
export const Done: Story = {
	args: {
		screening: SCREENING_DONE,
		assessment: ASSESSMENT_PASSED,
		technical: { standing: "completed", endedAt: SUBMITTED_AT + 3 * DAY_MS },
	},
};

/** A CV whose file name is long, wrapping in the first stage's line. */
export const LongCvName: Story = {
	args: {
		sent: {
			appliedAt: Date.UTC(2026, 9, 8, 11, 37),
			cvId: asCvId("3e7a1c9b-5d2f-4a8e-b6c4-1f0d9e8a7b6c"),
			cvName: "galal-ahmed-senior-backend-engineer-cv-updated-october-2026-final-version.pdf",
		},
	},
};

/** The stages while the application loads. */
export const Loading: Story = { render: () => <TimelineSkeleton /> };
