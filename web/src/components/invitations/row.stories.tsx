import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { Invitation } from "@xhire/db/schemas";
import { userEvent, waitFor } from "storybook/test";

import { InvitationRow } from "@/components/invitations/row";
import type { InviteResult } from "@/components/invitations/schema";
import { SettingsRows } from "@/components/settings";

/** Omar's invitation to join as a member, sent by Galal, expiring on Nov 21. */
const OMAR: Invitation = {
	id: InvitationIdSchema.parse("2c4e6a8b-0d1f-4a3c-9e5b-7d9f1b3d5f70"),
	orgId: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
	email: "omar@xhire.net",
	role: "member",
	invitedBy: UserIdSchema.parse("3f9a1b2c-4d5e-4f6a-8b7c-9d0e1f2a3b4c"),
	createdAt: 1_794_700_000_000,
	expiresAt: 1_795_300_000_000,
};

/** An inviting that never answers, so its toast never shows. */
function waitForever(): Promise<never> {
	return new Promise(() => {});
}

/** An answer the server gives to sending it again, as an invite action. */
function answer(result: InviteResult) {
	return async () => result;
}

/** A call to the server that fails, as one does when the network is down. */
async function fail(): Promise<never> {
	throw new Error("The network is down");
}

/** The element `selector` finds in the page, once drawn: a menu's item is drawn in a portal. */
async function findElement(selector: string): Promise<HTMLElement> {
	return waitFor(() => {
		const element = document.querySelector<HTMLElement>(selector);
		if (element === null) throw new Error(`${selector} is not drawn`);
		return element;
	});
}

/** Opens the row's menu, as an admin's click on its role does. */
async function openMenu(): Promise<void> {
	await userEvent.click(await findElement('[data-track="invitation-menu"]'));
}

/** Opens the row's menu, then picks its item tracked as `item`. */
function pick(item: "resend-invitation" | "cancel-invitation") {
	return async () => {
		await openMenu();
		await userEvent.click(await findElement(`[data-track="${item}"]`));
	};
}

/**
 * A pending invitation among the company's members, in a card of settings' rows: the email,
 * "Invited" under it with its expiry on hover, and its role at the end, a menu for an admin to
 * resend or cancel it; text for a member. Resending says how it went in a toast; cancelling hides
 * the row at once, bringing it back with a toast if it fails. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Settings/Invitation",
	component: InvitationRow,
	/** The App Router, which a resend or a cancel refreshes the page with. */
	parameters: { nextjs: { appDirectory: true } },
	args: {
		invitation: OMAR,
		admin: true,
		invite: answer("sent"),
		cancelInvitation: async () => {},
	},
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-160 px-8 py-16">
				<SettingsRows>
					<Story />
				</SettingsRows>
			</div>
		),
	],
} satisfies Meta<typeof InvitationRow>;

export default meta;

/** A story of the row. */
type Story = StoryObj<typeof meta>;

/** As an admin sees it: its role a menu. */
export const AsAdmin: Story = {};

/** As a member sees it: its role as text, nothing to do. */
export const AsMember: Story = { args: { admin: false } };

/** An invitation to join as an admin. */
export const AdminRole: Story = { args: { invitation: { ...OMAR, role: "admin" } } };

/** An email longer than the row, wrapping under the role. */
export const LongEmail: Story = {
	args: {
		invitation: { ...OMAR, email: "mohamed.abdelrahman.elsayed.hassanein.elmasry@xhire.net" },
	},
};

/** "Invited" hovered: when it expires. */
export const Expiry: Story = {
	play: async ({ canvasElement }) => {
		const invited = canvasElement.querySelector<HTMLElement>("li p > span");
		if (invited === null) throw new Error("The row's hint is not drawn");
		await userEvent.hover(invited);
	},
};

/** The admin's menu open: Resend invitation, then Cancel invitation in red. */
export const MenuOpen: Story = { play: openMenu };

/** Sent again: the toast says so, and the page is read afresh for its new expiry. */
export const Resent: Story = { play: pick("resend-invitation") };

/** Sending it again fails: the toast, which tries again. */
export const ResendFailed: Story = { args: { invite: fail }, play: pick("resend-invitation") };

/** Too many tries: the toast says to wait. */
export const ResendLimited: Story = {
	args: { invite: answer("limited") },
	play: pick("resend-invitation"),
};

/** Cancelling, its answer on its way: the row gone at once. */
export const Cancelling: Story = {
	args: { cancelInvitation: waitForever },
	play: pick("cancel-invitation"),
};

/** Cancelling fails: the row back, and the toast, which tries again. */
export const CancelFailed: Story = {
	args: { cancelInvitation: fail },
	play: pick("cancel-invitation"),
};
