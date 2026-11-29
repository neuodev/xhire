import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { Invitation, Member } from "@xhire/db/schemas";
import { userEvent, waitFor } from "storybook/test";

import { MemberList, PagedMemberList } from "@/components/members/list";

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
async function done(): Promise<"done" | "needs-admin"> {
	return "done";
}

/** A change that fails, as one does when the network is down. */
async function fail(): Promise<never> {
	throw new Error("The network is down");
}

/** Clicks what is tracked as `track` once it is drawn, in the story or in a menu's portal. */
async function press(track: string): Promise<void> {
	const element = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-track="${track}"]`);
		if (found === null) throw new Error(`Nothing tracked as ${track} is drawn`);
		return found;
	});
	await userEvent.click(element);
}

/** Opens Ahmed's role menu, the first a viewer other than him can change, and makes him a member. */
async function demoteAhmed(): Promise<void> {
	await press("member-role");
	await press("member-role-member");
}

/** Opens Ahmed's role menu, picks Remove from company, then confirms it. */
async function removeAhmed(): Promise<void> {
	await press("member-role");
	await press("remove-member");
	await press("confirm-remove-member");
}

/** Opens the invitation's menu and cancels it. */
async function cancelKarim(): Promise<void> {
	await press("invitation-menu");
	await press("cancel-invitation");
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

/** Changing a role fails: it falls back, and a toast naming the member says so with Try again. */
export const RoleFailed: Story = { args: { setRole: fail }, play: demoteAhmed };

/**
 * Changing a role is refused, as it would leave the company no admin (another admin changed
 * theirs at once): a toast says the company needs one.
 */
export const RoleNeedsAdmin: Story = {
	args: { setRole: async (): Promise<"needs-admin"> => "needs-admin" },
	play: demoteAhmed,
};

/** Ahmed's role menu open: the roles, the current one checked, then Remove from company in red. */
export const RoleMenuOpen: Story = { play: () => press("member-role") };

/** Removing Ahmed fails: a toast naming him says so, and the dialog stays open to try again. */
export const RemoveFailed: Story = { args: { removeMember: fail }, play: removeAhmed };

/** Cancelling the invitation fails: its row comes back, and a toast says so with Try again. */
export const CancelFailed: Story = {
	args: { invitations: [KARIM], cancelInvitation: fail },
	play: cancelKarim,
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

/** A cursor past the first page, as the server hands one with more members after it. */
const NEXT = "eyJjcmVhdGVkQXQiOjF9";

/** A team bigger than a page: a skeleton row at the list's end while the next page is on its way. */
export const LoadingMore: Story = {
	render: ({ members, ...args }) => (
		<PagedMemberList
			first={{ items: members, next: NEXT }}
			loadMembers={() => new Promise(() => {})}
			{...args}
		/>
	),
};
