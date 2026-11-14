import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { LeaveCompany } from "@/components/members/leave";

/** Leaving the company from settings, as stills. */
const meta = {
	title: "Settings/Leave company",
	component: LeaveCompany,
	/** The App Router, which leaving opens the next company's jobs with. */
	parameters: { nextjs: { appDirectory: true } },
	args: { company: "Xhire", last: false, leaveOrganization: async (): Promise<"done"> => "done" },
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
