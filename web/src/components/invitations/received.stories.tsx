import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { InvitedBy } from "@/components/invitations/received";

/**
 * Who sent an invitation, as the switcher and onboarding's choice show it under its company, as
 * stills, in a column as narrow as the switcher's menu.
 */
const meta = {
	title: "Invitations/Invited by",
	component: InvitedBy,
	args: { inviter: "Galal Mohamed" },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-4">
				<div className="flex w-48 flex-col">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof InvitedBy>;

export default meta;

/** A story of who sent it. */
type Story = StoryObj<typeof meta>;

/** Their first and last names. */
export const Named: Story = {};

/** A first name alone, as Google sends for some. */
export const FirstNameOnly: Story = { args: { inviter: "Galal" } };

/** A name longer than the column, cut at its end. */
export const LongName: Story = { args: { inviter: "Abdelrahman Mostafa Abdelaziz" } };

/** Their account is deleted: nothing shows. */
export const Unknown: Story = { args: { inviter: null } };
