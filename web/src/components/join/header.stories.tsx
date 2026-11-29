import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { Membership, ReceivedInvitation } from "@xhire/db/schemas";

import type { AccountProps } from "@/components/account";
import { JoinHeader } from "@/components/join/header";
import type { SwitcherProps } from "@/components/organizations/switcher";

/** The company the recruiter runs, let in from the waitlist. */
const XHIRE: Membership = {
	orgId: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
	orgName: "Xhire",
	role: "admin",
	earlyAccess: true,
};

/** The company they just set up with New company, waiting on the waitlist. */
const XSOCIAL: Membership = {
	orgId: OrgIdSchema.parse("8b2e3f4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a"),
	orgName: "Xsocial",
	role: "admin",
	earlyAccess: false,
};

/** Youssef's invitation to Zeta, waiting. */
const INVITATION: ReceivedInvitation = {
	id: InvitationIdSchema.parse("6f3b4c5d-6e7f-4081-92a3-b4c5d6e7f809"),
	orgId: OrgIdSchema.parse("9c3f4a5b-6c7d-4e8f-a09b-1c2d3e4f5a6b"),
	email: "galal@xhire.net",
	role: "member",
	invitedBy: UserIdSchema.parse("3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c"),
	createdAt: 0,
	expiresAt: 0,
	orgName: "Zeta",
	inviter: "Youssef Adel",
};

/** In Xhire and Xsocial, this browser in Xsocial, which waits. */
const SWITCHER: SwitcherProps = {
	companies: [XHIRE, XSOCIAL],
	current: XSOCIAL,
	invitations: [],
	switchOrganization: async () => {},
	acceptInvitation: async () => "joined",
	declineInvitation: async () => {},
};

/** Galal, signed in, with no photo. */
const ACCOUNT: AccountProps = {
	person: { name: "Galal Qassas", email: "galal@xhire.net", imageUrl: null },
	signOut: async () => {},
};

/** The waitlist's head for a recruiter waiting there, as stills, across the page's top. */
const meta = {
	title: "Join/Header",
	component: JoinHeader,
	args: { switcher: SWITCHER, account: ACCOUNT },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-canvas">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof JoinHeader>;

export default meta;

/** A story of the head. */
type Story = StoryObj<typeof meta>;

/** In a company that waits, with another let in: the switcher at the start, the account at the end. */
export const Waiting: Story = {};

/** The switcher open: Xhire to go back to, Xsocial checked, and no New company. */
export const SwitcherOpen: Story = { args: { switcher: { ...SWITCHER, defaultOpen: true } } };

/** In one company alone, which waits: the switcher has nowhere else to go, and sign-out stays. */
export const OneCompany: Story = {
	args: { switcher: { ...SWITCHER, companies: [XSOCIAL], defaultOpen: true } },
};

/** The account open, below it: who is signed in, then Sign out. */
export const AccountOpen: Story = { args: { account: { ...ACCOUNT, defaultOpen: true } } };

/** An invitation waiting: the dot on the company icon, and the invitation in the open menu. */
export const Invited: Story = {
	args: { switcher: { ...SWITCHER, invitations: [INVITATION], defaultOpen: true } },
};

/** No name yet: the email in its place. */
export const NoName: Story = {
	args: { account: { ...ACCOUNT, person: { ...ACCOUNT.person, name: null } } },
};

/** Names longer than their room: the account's cut at 192px, the company's at its end. */
export const LongNames: Story = {
	args: {
		switcher: {
			...SWITCHER,
			current: { ...XSOCIAL, orgName: "Xsocial Engineering Talent Partners International" },
		},
		account: {
			...ACCOUNT,
			person: { ...ACCOUNT.person, name: "Abdelrahman Mostafa Abdelaziz" },
		},
	},
};
