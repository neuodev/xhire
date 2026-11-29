import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { AdminSidebar, CandidateSidebar, RecruiterSidebar } from "@/components/sidebar";

/**
 * Each side's navigation, its current link marked by the page it is on: the recruiter's, with and
 * without the way to /admin; the candidate's; and our team's, a nested link marked rather than
 * the one above it. Clerk's company switcher and user menu draw nothing in Storybook (its
 * stand-in, .storybook/clerk.tsx, signed in as a sample candidate), so a signed-out visitor's
 * ways to sign up or in do not show here. Languages and themes come from the toolbar; the sidebar
 * keeps the width it was dragged to.
 */
const meta = {
	title: "Sidebar",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-dvh bg-app">
				<Story />
				<div className="m-2 ms-0 flex-1 rounded-lg bg-panel" />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the sidebar. */
type Story = StoryObj<typeof meta>;

/** The parameters putting a story on the page at `pathname`. */
function onPage(pathname: string) {
	return { nextjs: { appDirectory: true, navigation: { pathname } } };
}

/** A recruiter on a job's page: Jobs marked, no way to /admin. */
export const Recruiter: Story = {
	parameters: onPage("/r/jobs/6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d"),
	render: () => <RecruiterSidebar admin={false} />,
};

/** A recruiter talking to the agent: Agent marked. */
export const RecruiterAgent: Story = {
	parameters: onPage("/r/agent"),
	render: () => <RecruiterSidebar admin={false} />,
};

/** One of our admins on the platform: the way to /admin at the foot of the links. */
export const RecruiterAdmin: Story = {
	parameters: onPage("/r/billing"),
	render: () => <RecruiterSidebar admin />,
};

/** A candidate on one of their applications: Applications marked, our logo heading it. */
export const Candidate: Story = {
	parameters: onPage("/c/applications"),
	render: () => <CandidateSidebar />,
};

/** A candidate on a page none of the links is for: none marked. */
export const CandidateNoneCurrent: Story = {
	parameters: onPage("/c/interviews"),
	render: () => <CandidateSidebar />,
};

/** Our team on the companies: Companies marked, the way back to the platform at the foot. */
export const Admin: Story = {
	parameters: onPage("/admin"),
	render: () => <AdminSidebar />,
};

/** Our team on the vault's tokens: the nested link marked, not the vault above it. */
export const AdminNested: Story = {
	parameters: onPage("/admin/vault/tokens"),
	render: () => <AdminSidebar />,
};

/** Our team on the blog's publishing tokens: those marked, not the blog, whose posts match too. */
export const AdminBlogTokens: Story = {
	parameters: onPage("/admin/blog/tokens"),
	render: () => <AdminSidebar />,
};
