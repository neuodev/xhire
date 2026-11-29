import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";
import { userEvent } from "storybook/test";

import { InvitationLine, InvitationLines } from "@/components/invitations/line";
import type { AcceptInvitation } from "@/components/invitations/received";
import type { AcceptResult } from "@/components/invitations/schema";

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

/** An accept that answers `result`, as the server does. */
function answer(result: AcceptResult): () => Promise<AcceptResult> {
	return async () => result;
}

/** An accept that fails, as one does when the network is down. */
async function fail(): Promise<never> {
	throw new Error("The network is down");
}

/** Presses Join on the story's line. */
async function join({ canvasElement }: { canvasElement: HTMLElement }): Promise<void> {
	const button = canvasElement.querySelector<HTMLElement>('[data-track="accept-invitation"]');
	if (button === null) throw new Error("Join is not drawn");
	await userEvent.click(button);
}

/** The waitlist's invitations, Galal's to Xhire, accepted with `acceptInvitation`. */
function Lines({ acceptInvitation }: { acceptInvitation: AcceptInvitation }) {
	return <InvitationLines invitations={[XHIRE]} acceptInvitation={acceptInvitation} />;
}

/** A story of the waitlist's invitations, Join pressed as it loads. */
type LinesStory = StoryObj<typeof Lines>;

/**
 * An invitation as the waitlist shows it, under "You're on the waitlist", as stills; then the
 * waitlist's list of them, Join pressed as the story loads, with each answer that keeps the
 * recruiter on the page shown as its toast.
 */
const meta = {
	title: "Invitations/Line",
	component: InvitationLine,
	/** The App Router, which accepting refreshes the page with. */
	parameters: { nextjs: { appDirectory: true } },
	args: { invitation: XHIRE, joining: null, onAccept: () => {} },
	render: (args) => (
		<ul>
			<InvitationLine {...args} />
		</ul>
	),
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-4">
				<Story />
			</div>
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

/** Joining fails: Join ready again, and the toast, which tries again. */
export const AcceptFailed: LinesStory = {
	render: () => <Lines acceptInvitation={fail} />,
	play: join,
};

/** The invitation expired or was cancelled meanwhile: the toast, and the page read afresh. */
export const Gone: LinesStory = {
	render: () => <Lines acceptInvitation={answer("gone")} />,
	play: join,
};
