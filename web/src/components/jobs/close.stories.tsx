import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { JobIdSchema } from "@xhire/common";
import { userEvent } from "storybook/test";

import { CloseJob } from "@/components/jobs/close";

/** The open job the button closes. */
const JOB = JobIdSchema.parse("2b7c9d1e-3f4a-4b5c-8d6e-7f8a9b0c1d2e");

/**
 * Closing an open job, in the job's navbar at the header's size (sm, 24px): the button, and the
 * dialog it opens to ask first, as a job closed can't be reopened. Confirming calls the server,
 * which Storybook has none of. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Jobs/Close",
	component: CloseJob,
	args: { jobId: JOB },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex justify-end bg-panel p-3">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CloseJob>;

export default meta;

/** A story of the button. */
type Story = StoryObj<typeof meta>;

/** The button in the navbar, the dialog closed. */
export const Button: Story = {};

/** The dialog asking whether to close the job, opened from the button. */
export const Asking: Story = {
	play: async ({ canvasElement }) => {
		const button = canvasElement.querySelector<HTMLElement>('[data-track="close-job"]');
		if (button === null) throw new Error("The close button is not drawn");
		await userEvent.click(button);
	},
};
