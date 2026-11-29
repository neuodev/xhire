import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { Membership, ReceivedInvitation } from "@xhire/db/schemas";

import { AccountMenu, type AccountProps } from "@/components/account";
import { AdminSidebar, CandidateSidebar, RecruiterSidebar } from "@/components/sidebar";

/** A company the recruiter runs. */
const XHIRE: Membership = {
	orgId: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
	orgName: "Xhire",
	role: "admin",
	earlyAccess: true,
};

/** Another the recruiter was invited to. */
const XSOCIAL: Membership = {
	orgId: OrgIdSchema.parse("8b2e3f4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a"),
	orgName: "Xsocial",
	role: "member",
	earlyAccess: true,
};

/** A company whose name runs past the switcher's width. */
const LONG: Membership = {
	orgId: OrgIdSchema.parse("9c3f4a5b-6c7d-4e8f-a0b1-c2d3e4f5a6b7"),
	orgName: "Nile Valley Software Engineering and Consulting Group",
	role: "admin",
	earlyAccess: true,
};

/** Youssef's invitation to Nile Labs, waiting for the recruiter. */
const INVITATION: ReceivedInvitation = {
	id: InvitationIdSchema.parse("5e2a3b4c-5d6e-4f70-8192-a3b4c5d6e7f8"),
	orgId: OrgIdSchema.parse("0d4a5b6c-7d8e-4f90-a1b2-c3d4e5f6a7b8"),
	email: "galal@xhire.net",
	role: "member",
	invitedBy: UserIdSchema.parse("3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c"),
	createdAt: 0,
	expiresAt: 0,
	orgName: "Nile Labs",
	inviter: "Youssef Adel",
};

/** The account signed in, at the sidebar's foot. */
const ACCOUNT: AccountProps = {
	person: { name: "Galal Qassas", email: "galal@xhire.net", imageUrl: null },
	signOut: async () => {},
};

/**
 * Each side's navigation, its current link marked by the page it is on, at the app's default width
 * (192px): the recruiter's, its company switcher at its head and their account at its foot, with
 * and without the way to /admin, with invitations waiting, and a company's long name; the
 * candidate's, signed in; and our team's, a nested link marked rather than the one above it. A
 * signed-out visitor's foot, the ways to sign up or in, is a server component Storybook cannot
 * draw. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Sidebar",
	component: RecruiterSidebar,
	args: {
		staff: false,
		account: ACCOUNT,
		companies: [XHIRE, XSOCIAL],
		current: XHIRE,
		invitations: [],
		switchOrganization: async () => {},
		acceptInvitation: async () => "joined",
		declineInvitation: async () => {},
	},
	parameters: onPage("/r/jobs"),
	decorators: [
		(Story) => (
			<div className="flex h-dvh bg-app [--sidebar-width:192px]">
				<Story />
				<div className="m-2 ms-0 flex-1 rounded-lg bg-panel" />
			</div>
		),
	],
} satisfies Meta<typeof RecruiterSidebar>;

export default meta;

/** A story of the sidebar. */
type Story = StoryObj<typeof meta>;

/** The parameters putting a story on the page at `pathname`. */
function onPage(pathname: string) {
	return { nextjs: { appDirectory: true, navigation: { pathname } } };
}

/** A recruiter on their jobs: Jobs marked, no way to /admin. */
export const Recruiter: Story = {};

/** A recruiter talking to the agent: Agent marked. */
export const RecruiterAgent: Story = { parameters: onPage("/r/agent") };

/** One of our staff on the platform: the way to /admin at the foot of the links. */
export const Staff: Story = { args: { staff: true }, parameters: onPage("/r/billing") };

/** The switcher's menu open over the links. */
export const SwitcherOpen: Story = { args: { defaultOpen: true } };

/** An invitation waiting: a dot on the switcher, and the invitation in its menu. */
export const Invited: Story = { args: { invitations: [INVITATION], defaultOpen: true } };

/** A company's name too long for the switcher, cut short with an ellipsis. */
export const LongName: Story = { args: { companies: [LONG, XHIRE], current: LONG } };

/** A candidate on one of their applications: Applications marked, our logo heading it. */
export const Candidate: Story = {
	parameters: onPage("/c/applications"),
	render: () => <CandidateSidebar foot={<AccountMenu {...ACCOUNT} />} />,
};

/** A candidate on a page none of the links is for: none marked. */
export const CandidateNoneCurrent: Story = {
	parameters: onPage("/c/interviews"),
	render: () => <CandidateSidebar foot={<AccountMenu {...ACCOUNT} />} />,
};

/** Our team on the companies: Companies marked, the way back to the platform at the foot. */
export const Admin: Story = {
	parameters: onPage("/admin"),
	render: () => <AdminSidebar account={ACCOUNT} />,
};

/** Our team on one of the vault's tokens: Tokens marked under Vault, Vault not. */
export const AdminNested: Story = {
	parameters: onPage("/admin/vault/tokens"),
	render: () => <AdminSidebar account={ACCOUNT} />,
};
