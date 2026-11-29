import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { NewJob } from "@/components/jobs/create";

/**
 * The way to start a job, the jobs' primary action: at the navbar's size (sm, 24px), and at the
 * app's 28px on the jobs' empty page. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Jobs/New job",
	component: NewJob,
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof NewJob>;

export default meta;

/** A story of the button. */
type Story = StoryObj<typeof meta>;

/** In the jobs' navbar, at the header's size. */
export const Navbar: Story = { args: { size: "sm" } };

/** On the jobs' empty page, at the app's size. */
export const EmptyPage: Story = {};
