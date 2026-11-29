import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";

import { InvitationLine } from "@/components/invitations/line";

/** Galal's invitation to Xhire, sent to Ahmed. */
const XHIRE: ReceivedInvitation = {
	id: InvitationIdSchema.parse("5e2a3b4c-5d6e-4f70-8192-a3b4c5d6e7f8"),
	orgId: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
	email: "ahmed@xhire.net",
	role: "member",
	invitedBy: UserIdSchema.parse("3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c"),
	createdAt: 0,
	expiresAt: 0,
	orgName: "Xhire",
	inviter: "Galal Mohamed",
};

/** An invitation as the waitlist shows it, under "You're on the waitlist", as stills. */
const meta = {
	title: "Invitations/Line",
	component: InvitationLine,
	args: { invitation: XHIRE, joining: null, onAccept: () => {} },
	decorators: [
		(Story) => (
			<ul className="flex min-h-dvh items-center justify-center bg-panel px-4">
				<Story />
			</ul>
		),
	],
} satisfies Meta<typeof InvitationLine>;

export default meta;

/** A story of the line. */
type Story = StoryObj<typeof meta>;

/** Who invited them where, then Join. */
export const Invited: Story = {};

/** Its sender's account is deleted: only where they are invited, then Join. */
export const UnknownSender: Story = {
	args: { invitation: { ...XHIRE, invitedBy: null, inviter: null } },
};

/** Joining: its Join spins. */
export const Joining: Story = { args: { joining: XHIRE.id } };

/** A company name too long for the page, cut at its end. */
export const LongName: Story = {
	args: {
		invitation: { ...XHIRE, orgName: "Xhire Engineering Talent Partners International Holdings" },
	},
};
