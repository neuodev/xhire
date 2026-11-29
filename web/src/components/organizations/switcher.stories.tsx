import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { Membership, ReceivedInvitation } from "@xhire/db/schemas";
import { userEvent, waitFor } from "storybook/test";

import { OrganizationSwitcher } from "@/components/organizations/switcher";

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

/** Youssef's invitation to Xsocial, waiting. */
const INVITATION: ReceivedInvitation = {
	id: InvitationIdSchema.parse("6f3b4c5d-6e7f-4081-92a3-b4c5d6e7f809"),
	orgId: XSOCIAL.orgId,
	email: "galal@xhire.net",
	role: "member",
	invitedBy: UserIdSchema.parse("3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c"),
	createdAt: 0,
	expiresAt: 0,
	orgName: "Xsocial",
	inviter: "Youssef Adel",
};

/** A company whose name is longer than the sidebar. */
const LONG_NAMED: Membership = {
	orgId: OrgIdSchema.parse("9c3f4a5b-6c7d-4e8f-a09b-1c2d3e4f5a6b"),
	orgName: "Xhire Engineering Talent Partners",
	role: "member",
	earlyAccess: true,
};

/**
 * The sidebar's company switcher, as stills, in a head like the sidebar's (Frame in sidebar.tsx:
 * 8px down, 44px high, 12px in, 192px wide, the app's narrowest), closed or with its menu open.
 */
const meta = {
	title: "Organizations/Switcher",
	component: OrganizationSwitcher,
	args: {
		companies: [XHIRE],
		current: XHIRE,
		invitations: [],
		switchOrganization: async () => {},
		acceptInvitation: async () => "joined",
		declineInvitation: async () => {},
	},
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="h-64 w-48 bg-app">
				<div className="mt-2 flex h-11 items-center px-3">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof OrganizationSwitcher>;

export default meta;

/** A story of the switcher. */
type Story = StoryObj<typeof meta>;

/** One company, closed. */
export const OneCompany: Story = {};

/** Several companies, closed, in the second the recruiter joined. */
export const SeveralCompanies: Story = {
	args: { companies: [XHIRE, XSOCIAL, LONG_NAMED], current: XSOCIAL },
};

/** A name longer than the sidebar, cut at its end. */
export const LongName: Story = { args: { companies: [LONG_NAMED, XHIRE], current: LONG_NAMED } };

/** Open with one company: New company alone under it. */
export const OpenOneCompany: Story = { args: { defaultOpen: true } };

/**
 * Open with three: the current one checked, and each name beside its initial, a Latin one on an
 * Arabic page too, the long one cut at its end.
 */
export const OpenSeveralCompanies: Story = {
	args: { companies: [XHIRE, XSOCIAL, LONG_NAMED], defaultOpen: true },
};

/** An invitation waiting, closed: the dot on the company icon. */
export const Invited: Story = { args: { invitations: [INVITATION] } };

/**
 * An invitation waiting, open: its company and sender, Join and decline, between the companies and
 * New company.
 */
export const OpenInvited: Story = { args: { invitations: [INVITATION], defaultOpen: true } };

/** Open on the waitlist, in two companies: no New company, as its company would wait too. */
export const OpenOnWaitlist: Story = {
	args: {
		companies: [XHIRE, { ...XSOCIAL, earlyAccess: false }],
		current: { ...XSOCIAL, earlyAccess: false },
		newCompany: false,
		defaultOpen: true,
	},
};

/** Open, an invitation from a deleted account waiting: its company alone, no sender under it. */
export const OpenInvitedByUnknown: Story = {
	args: { invitations: [{ ...INVITATION, invitedBy: null, inviter: null }], defaultOpen: true },
};

/** An action that fails, as one does when the network is down. */
async function fail(): Promise<never> {
	throw new Error("The network is down");
}

/** An action that never answers, as one still on its way. */
function wait(): Promise<never> {
	return new Promise(() => {});
}

/** Finds what is tracked as `track` once it is drawn in the menu's portal, by its text if given. */
async function find(track: string, text = ""): Promise<HTMLElement> {
	return waitFor(() => {
		const found = [...document.querySelectorAll<HTMLElement>(`[data-track="${track}"]`)].find(
			(element) => element.textContent?.includes(text),
		);
		if (found === undefined) throw new Error(`Nothing tracked as ${track} is drawn`);
		return found;
	});
}

/** Picks Xsocial in the open menu. */
async function pickXsocial(): Promise<void> {
	await userEvent.click(await find("pick-company", XSOCIAL.orgName));
}

/** Switching to Xsocial, on its way: its name shows at once, the menu closed. */
export const Switching: Story = {
	args: { companies: [XHIRE, XSOCIAL], defaultOpen: true, switchOrganization: wait },
	play: pickXsocial,
};

/** Switching to Xsocial failed: Xhire's name comes back, and a toast says so with Try again. */
export const SwitchFailed: Story = {
	args: { companies: [XHIRE, XSOCIAL], defaultOpen: true, switchOrganization: fail },
	play: pickXsocial,
};

/** Declining the invitation failed: its row comes back, and a toast says so with Try again. */
export const DeclineFailed: Story = {
	args: { invitations: [INVITATION], defaultOpen: true, declineInvitation: fail },
	play: async () => {
		await userEvent.click(await find("decline-invitation"));
	},
};

/** Joining Xsocial failed: a toast naming it says so with Try again. */
export const AcceptFailed: Story = {
	args: { invitations: [INVITATION], defaultOpen: true, acceptInvitation: fail },
	play: async () => {
		await userEvent.click(await find("accept-invitation"));
	},
};
