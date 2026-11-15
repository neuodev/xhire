import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { OrgIdSchema } from "@xhire/common";
import type { Membership } from "@xhire/db/schemas";

import { RecruiterSidebar } from "@/components/sidebar";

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

/**
 * The recruiter's sidebar on their jobs, as stills, at the app's default width (192px), the
 * company switcher at its head and their account at its foot.
 */
const meta = {
	title: "Sidebar/Recruiter",
	component: RecruiterSidebar,
	args: {
		staff: false,
		account: {
			person: { name: "Galal Qassas", email: "galal@xhire.net", imageUrl: null },
			signOut: async () => {},
		},
		companies: [XHIRE, XSOCIAL],
		current: XHIRE,
		invitations: [],
		switchOrganization: async () => {},
		acceptInvitation: async () => "joined",
		declineInvitation: async () => {},
	},
	parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/r/jobs" } } },
	decorators: [
		(Story) => (
			<div className="flex h-dvh bg-app [--sidebar-width:192px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof RecruiterSidebar>;

export default meta;

/** A story of the sidebar. */
type Story = StoryObj<typeof meta>;

/** A recruiter on their jobs. */
export const Recruiter: Story = {};

/** One of our staff: the way to /admin at the foot. */
export const Staff: Story = { args: { staff: true } };

/** The switcher's menu open over the links. */
export const SwitcherOpen: Story = { args: { defaultOpen: true } };
