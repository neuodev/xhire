import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";
import { userEvent } from "storybook/test";

import { Join } from "@/components/join/join";

/** Youssef's invitation to Xhire, waiting for Galal. */
const XHIRE: ReceivedInvitation = {
	id: InvitationIdSchema.parse("5e2a3b4c-5d6e-4f70-8192-a3b4c5d6e7f8"),
	orgId: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
	email: "galal@xhire.net",
	role: "member",
	invitedBy: UserIdSchema.parse("3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c"),
	createdAt: 0,
	expiresAt: 0,
	orgName: "Xhire",
	inviter: "Youssef Adel",
};

/** Omar's invitation to Xsocial. */
const XSOCIAL: ReceivedInvitation = {
	...XHIRE,
	id: InvitationIdSchema.parse("6f3b4c5d-6e7f-4081-92a3-b4c5d6e7f809"),
	orgId: OrgIdSchema.parse("8b2e3f4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a"),
	orgName: "Xsocial",
	inviter: "Omar Khaled",
};

/** An invitation from a company whose name runs past its line, cut at its end. */
const LONG: ReceivedInvitation = {
	...XHIRE,
	id: InvitationIdSchema.parse("7a4c5d6e-7f80-4192-a3b4-c5d6e7f8091a"),
	orgId: OrgIdSchema.parse("9c3f4a5b-6c7d-4e8f-a0b1-c2d3e4f5a6b7"),
	orgName: "Nile Valley Software Engineering and Consulting Group",
	inviter: "Mostafa Abdelrahman Abdelaziz",
};

/** A drawn field or button of the form, by a selector, or why the story can't go on. */
function find(canvasElement: HTMLElement, selector: string): HTMLElement {
	const found = canvasElement.querySelector<HTMLElement>(selector);
	if (found === null) throw new Error(`${selector} is not drawn`);
	return found;
}

/** Sends the form, as Join the waitlist does. */
async function submit(canvasElement: HTMLElement) {
	await userEvent.click(find(canvasElement, '[data-track="join-waitlist"]'));
}

/**
 * /join's content: the dot matrix over the waitlist's form, or, once joined, over their place on
 * it and the invitations waiting for them. Sent blank or wrong, a field says what it needs; sent
 * filled in, its save runs on the server, which Storybook has none of, so it fails as it would
 * offline, as Join on an invitation does. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Join/Join",
	component: Join,
	args: { joined: false, invitations: [] },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh flex-col">
				<Story />
			</div>
		),
	],
	/** The App Router, which accepting an invitation opens the jobs with. */
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta<typeof Join>;

export default meta;

/** A story of the page. */
type Story = StoryObj<typeof meta>;

/** The waitlist's form, blank. */
export const Waitlist: Story = {};

/** Sent blank: each field says it is needed. */
export const Required: Story = { play: ({ canvasElement }) => submit(canvasElement) };

/** Sent with an email and a link that are neither: each says so. */
export const Invalid: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.type(find(canvasElement, "input#email"), "galal");
		await userEvent.type(find(canvasElement, "input#linkedin"), "galal.dev");
		await submit(canvasElement);
	},
};

/** Sent filled in, which fails to save: it says so over the button, to send again. */
export const Failed: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.type(find(canvasElement, "input#email"), "galal@xhire.net");
		await userEvent.type(find(canvasElement, "input#linkedin"), "linkedin.com/in/galalmohamed");
		await submit(canvasElement);
	},
};

/** Already waiting, with no invitation yet: their place on the waitlist. */
export const Joined: Story = { args: { joined: true } };

/** Waiting, with an invitation to join. */
export const OneInvitation: Story = { args: { joined: true, invitations: [XHIRE] } };

/** Waiting, with several invitations, the newest first. */
export const SeveralInvitations: Story = {
	args: { joined: true, invitations: [XSOCIAL, XHIRE] },
};

/** An invitation from a company whose name runs past its line. */
export const LongName: Story = { args: { joined: true, invitations: [LONG, XHIRE] } };

/** Joining an invitation fails: a toast says so. */
export const AcceptFailed: Story = {
	args: { joined: true, invitations: [XHIRE] },
	play: async ({ canvasElement }) => {
		await userEvent.click(find(canvasElement, '[data-track="accept-invitation"]'));
	},
};
