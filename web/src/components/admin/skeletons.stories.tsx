import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CompanyTabSkeleton } from "@/components/admin/skeletons";

/**
 * A company's tab in /admin while it loads, in its shape, under the navbar and chips, which stay:
 * its members beside the early access card, its usage, and its transactions beside the credit
 * card. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Company skeletons",
	component: CompanyTabSkeleton,
	args: { tab: "members" },
	argTypes: { tab: { control: "inline-radio", options: ["members", "usage", "transactions"] } },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CompanyTabSkeleton>;

export default meta;

/** A story of the skeletons. */
type Story = StoryObj<typeof meta>;

/** The members loading, the early access switch on its way. */
export const Members: Story = {};

/** What the company spent loading: a row per job and stage. */
export const Usage: Story = { args: { tab: "usage" } };

/** The transactions loading, the credit's figures on their way. */
export const Transactions: Story = { args: { tab: "transactions" } };
