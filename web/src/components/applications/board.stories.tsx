import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ApplicationBoard } from "@/components/applications/board";
import { LONG_ROLE, sampleApplications } from "@/stories/applications";

/**
 * The candidate's board: every stage's lane, those holding none included; while filtering, only
 * the lanes holding a match.
 */
const meta = {
	title: "Applications/Board",
	component: ApplicationBoard,
	args: { placed: sampleApplications(), filtered: false },
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ApplicationBoard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Nothing filtered: four lanes, assessment and technical empty. */
export const EveryStage: Story = {};

/** Filtered: only the two lanes holding a match. */
export const Filtered: Story = { args: { filtered: true } };

/** A job whose title runs long, cut on its card. */
export const LongTitle: Story = { args: { placed: sampleApplications(LONG_ROLE) } };
