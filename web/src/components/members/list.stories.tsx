import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { Invitation, Member } from "@xhire/db/schemas";

import { MemberList } from "@/components/members/list";

/** The company's first admin, who views the list unless a story says otherwise. */
const GALAL: Member = {
	userId: UserIdSchema.parse("3f9a1b2c-4d5e-4f6a-8b7c-9d0e1f2a3b4c"),
	email: "galal@xhire.net",
	firstName: "Galal",
	lastName: "Mohamed",
	role: "admin",
	createdAt: 1_761_500_000_000,
};

/** Another admin. */
const AHMED: Member = {
	...GALAL,
	userId: UserIdSchema.parse("5d6e7f8a-9b0c-4d1e-8f2a-3b4c5d6e7f80"),
	email: "ahmed@xhire.net",
	firstName: "Ahmed",
	lastName: "Ghait",
};

/** A member. */
const OMAR: Member = {
	...GALAL,
	userId: UserIdSchema.parse("8b2e3f4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a"),
	email: "omar@xhire.net",
	firstName: "Omar",
	lastName: "Khaled",
	role: "member",
};

/** An invitation waiting, sent by Galal, expiring on Nov 21. */
const KARIM: Invitation = {
	id: InvitationIdSchema.parse("2c4e6a8b-0d1f-4a3c-9e5b-7d9f1b3d5f70"),
	orgId: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
	email: "karim@xhire.net",
	role: "member",
	invitedBy: GALAL.userId,
	createdAt: 1_794_700_000_000,
	expiresAt: 1_795_300_000_000,
};

/** A change that goes through. */
async function done(): Promise<"done"> {
	return "done";
}

/** The company's members in settings, as stills. */
const meta = {
	title: "Settings/Members",
	component: MemberList,
	/** The App Router, which a change refreshes the page with. */
	parameters: { nextjs: { appDirectory: true } },
	args: {
		members: [GALAL, AHMED, OMAR],
		invitations: [],
		me: GALAL.userId,
		admin: true,
		company: "Xhire",
		setRole: done,
		removeMember: async () => {},
		invite: async () => "sent",
		cancelInvitation: async () => {},
	},
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-160 px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof MemberList>;

export default meta;

/** A story of the members. */
type Story = StoryObj<typeof meta>;

/** An admin's view: Invite beside the heading; every other role is a menu; their own is text. */
export const Admin: Story = {};

/** A member's view: no Invite, and every role is text. */
export const MemberView: Story = { args: { me: OMAR.userId, admin: false } };

/** An invitation waiting, after the members: its role a menu resending or cancelling it. */
export const Invited: Story = { args: { invitations: [KARIM] } };

/** An invitation waiting, as a member sees it: its role is text. */
export const InvitedMemberView: Story = {
	args: { invitations: [KARIM], me: OMAR.userId, admin: false },
};

/** A long invited email: it wraps, and the role keeps its place. */
export const LongInvitedEmail: Story = {
	args: {
		invitations: [{ ...KARIM, email: "abdelrahman.mostafa.abdelaziz@xhire.net", role: "admin" }],
	},
};

/** The admin alone in the company. */
export const OnlyYou: Story = { args: { members: [GALAL] } };

/** A long name and email: they wrap, and the role keeps its place. */
export const LongNames: Story = {
	args: {
		members: [
			GALAL,
			{
				...OMAR,
				firstName: "Abdelrahman Mostafa",
				lastName: "Abdelaziz Elsayed",
				email: "abdelrahman.mostafa.abdelaziz@xhire.net",
			},
		],
	},
};
