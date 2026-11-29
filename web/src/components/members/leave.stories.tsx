import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, waitFor } from "storybook/test";

import { LeaveCompany } from "@/components/members/leave";

/** Clicks what is tracked as `track` once it is drawn, in the story or in a dialog's portal. */
async function press(track: string): Promise<void> {
	const element = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-track="${track}"]`);
		if (found === null) throw new Error(`Nothing tracked as ${track} is drawn`);
		return found;
	});
	await userEvent.click(element);
}

/** Opens the dialog asking to leave. */
async function ask(): Promise<void> {
	await press("leave-company");
}

/** Opens the dialog, then leaves. */
async function askAndLeave(): Promise<void> {
	await ask();
	await press("confirm-leave-company");
}

/** Leaving the company from settings, as stills. */
const meta = {
	title: "Settings/Leave company",
	component: LeaveCompany,
	/** The App Router, which leaving opens the next company's jobs with. */
	parameters: { nextjs: { appDirectory: true } },
	args: {
		company: "Xhire",
		last: false,
		leaveOrganization: async (): Promise<"done" | "needs-admin"> => "done",
	},
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-160 px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof LeaveCompany>;

export default meta;

/** A story of the row. */
type Story = StoryObj<typeof meta>;

/** Anyone but the last admin can leave. */
export const Enabled: Story = {};

/** The last admin can't: the icon is off, and the line says why. */
export const LastAdmin: Story = { args: { last: true } };

/** The icon pressed: the dialog asks once, naming the company. */
export const Asking: Story = { play: ask };

/** A company name too long for the dialog's title, which wraps. */
export const LongName: Story = {
	args: { company: "Xhire Engineering Talent Partners International Holdings" },
	play: ask,
};

/** Leaving, on its way: the dialog's action spins. */
export const Leaving: Story = {
	args: { leaveOrganization: () => new Promise(() => {}) },
	play: askAndLeave,
};

/**
 * Refused, as another admin left at once and the recruiter is now the last: the dialog closes,
 * and a toast says why.
 */
export const NeedsAdmin: Story = {
	args: { leaveOrganization: async (): Promise<"needs-admin"> => "needs-admin" },
	play: askAndLeave,
};

/** Leaving failed: a toast says so, and the dialog stays open to try again. */
export const LeaveFailed: Story = {
	args: {
		leaveOrganization: async () => {
			throw new Error("The network is down");
		},
	},
	play: askAndLeave,
};
