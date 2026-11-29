import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import type { DraftTab } from "@/components/jobs/schema";
import { DraftSteps, DraftStepsSkeleton } from "@/components/jobs/steps";

/**
 * A draft job's steps, numbered in the order a recruiter takes them, each open to a click: at each
 * step; with a step that has something to fix, and with every one; and while the page loads.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Jobs/Steps",
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the steps. */
type Story = StoryObj<typeof meta>;

/** The steps open at `start`, moving as they are clicked, `flagged` marked to fix. */
function Steps({ start, flagged = [] }: { start: DraftTab; flagged?: readonly DraftTab[] }) {
	const [current, setCurrent] = useState(start);
	return <DraftSteps current={current} onChange={setCurrent} flagged={flagged} />;
}

/** At the job's step, the first. */
export const AtJob: Story = { render: () => <Steps start="job" /> };

/** At the assessment's step. */
export const AtAssessment: Story = { render: () => <Steps start="assessment" /> };

/** At the technical question's step, the last. */
export const AtQuestion: Story = { render: () => <Steps start="question" /> };

/** The assessment's step has something to fix, its number in red, while the job's is open. */
export const Flagged: Story = { render: () => <Steps start="job" flagged={["assessment"]} /> };

/** Every step has something to fix, the open one too. */
export const EveryStepFlagged: Story = {
	render: () => <Steps start="assessment" flagged={["job", "assessment", "question"]} />,
};

/** The steps while their page loads, the first open. */
export const Loading: Story = { render: () => <DraftStepsSkeleton /> };
