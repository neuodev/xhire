import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ApplicationIdSchema, JobIdSchema } from "@xhire/common";
import { userEvent } from "storybook/test";

import { Commands } from "@/components/dev/commands";
import { SideCommand } from "@/components/dev/side";

/** The job Omar applied to. */
const JOB = JobIdSchema.parse("2b7c9d1e-3f4a-4b5c-8d6e-7f8a9b0c1d2e");

/** Omar's application to it. */
const APPLICATION = ApplicationIdSchema.parse("4d9e1f2a-5b6c-4d7e-8f9a-0b1c2d3e4f5a");

/** The id of the command the recruiter's page registers. */
const AS_CANDIDATE = "view-as-candidate";

/** Opens the palette with ⌘K, as the developer does. */
async function openPalette() {
	await userEvent.keyboard("{Meta>}k{/Meta}");
}

/**
 * The palette command switching sides of an application, development only, on an application's
 * page with the palette open: the recruiter's page offers to view it as the candidate, the
 * candidate's as the recruiter, under Account. Choosing it signs in on the server, which
 * Storybook has none of, so it fails, and the palette says so in a toast. Without the development
 * tools it draws nothing. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Dev/Side",
	component: SideCommand,
	args: { target: { side: "recruiter", jobId: JOB, applicationId: APPLICATION } },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<Commands enabled>
				<Story />
				<div className="h-dvh bg-panel" />
			</Commands>
		),
	],
	play: openPalette,
} satisfies Meta<typeof SideCommand>;

export default meta;

/** A story of the command. */
type Story = StoryObj<typeof meta>;

/** On the recruiter's applicant page: View the application as the candidate. */
export const OnRecruitersPage: Story = {};

/** On the candidate's application page: View the application as the recruiter. */
export const OnCandidatesPage: Story = {
	args: { target: { side: "candidate", applicationId: APPLICATION } },
};

/** Chosen, and the sign-in failed: the toast names the command and says why. */
export const Failed: Story = {
	play: async () => {
		await openPalette();
		const row = document.querySelector<HTMLElement>(`[data-command="${AS_CANDIDATE}"]`);
		if (row === null) throw new Error("The command is not listed");
		await userEvent.click(row);
	},
};
