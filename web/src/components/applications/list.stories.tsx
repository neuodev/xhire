import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ApplicationList, NoApplications } from "@/components/applications/list";
import { LONG_ROLE, sampleApplications } from "@/stories/applications";

/**
 * The candidate's list: a section per stage, the latest first, those holding none as their header
 * alone; while filtering, only the sections holding a match. With no application yet, the page
 * introduces them instead (NoApplications).
 */
const meta = {
	title: "Applications/List",
	component: ApplicationList,
	args: { placed: sampleApplications(), filtered: false },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ApplicationList>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Nothing filtered: four sections, technical and assessment as headers alone. */
export const EveryStage: Story = {};

/** Filtered: only the two sections holding a match. */
export const Filtered: Story = { args: { filtered: true } };

/** A job whose title runs long, cut on its row. */
export const LongTitle: Story = { args: { placed: sampleApplications(LONG_ROLE) } };

/** No application yet: the page's introduction, leading to the jobs. */
export const Empty: Story = { render: () => <NoApplications /> };
