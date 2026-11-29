import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, waitFor } from "storybook/test";

import { InviteDialog, type InviteFormState, InviteMember } from "@/components/invitations/dialog";
import type { InviteForm, InviteResult } from "@/components/invitations/schema";

/** An invite that answers `result`, as the server does. */
function answer(result: InviteResult): () => Promise<InviteResult> {
	return async () => result;
}

/** An invite that fails, as one does when the network is down. */
async function fail(): Promise<never> {
	throw new Error("The network is down");
}

/** The element `selector` finds in the page, once drawn: the dialog is drawn in a portal. */
async function findElement(selector: string): Promise<HTMLElement> {
	return waitFor(() => {
		const element = document.querySelector<HTMLElement>(selector);
		if (element === null) throw new Error(`${selector} is not drawn`);
		return element;
	});
}

/** Opens the dialog from Invite, types Omar's email and presses Send invite. */
async function sendInvite(): Promise<void> {
	await userEvent.click(await findElement('[data-track="invite"]'));
	await userEvent.type(await findElement('[role="dialog"] input[type="email"]'), TYPED.email);
	await userEvent.click(await findElement('[data-track="send-invite"]'));
}

/** The Invite button and its dialog, as an admin of Xhire sees them, inviting with `invite`. */
function Inviting({ invite }: { invite(form: InviteForm): Promise<InviteResult> }) {
	return (
		<div className="flex justify-end p-6">
			<InviteMember show company="Xhire" invite={invite} />
		</div>
	);
}

/** A story of Invite, sending with what the server answers. */
type InvitingStory = StoryObj<typeof Inviting>;

/** The App Router, which a sent invitation refreshes the page with. */
const APP_ROUTER = { nextjs: { appDirectory: true } };

/**
 * A form drawn as it is in one state: its values, the email's error, and whether it is sending.
 * Typing and sending do nothing, as the story is a still.
 */
function buildForm({
	state = { email: "", role: "member" },
	errors = {},
	submitting = false,
}: { state?: InviteForm } & Partial<
	Pick<InviteFormState, "errors" | "submitting">
>): InviteFormState {
	return {
		state,
		errors,
		submitting,
		set: () => {},
		handleSubmit: (event) => event.preventDefault(),
	};
}

/** Omar's email, typed. */
const TYPED: InviteForm = { email: "omar@xhire.net", role: "member" };

/**
 * The invite dialog in each of its states, as stills; then sent from Invite, played as each story
 * loads, with each of the server's answers shown as its toast.
 */
const meta = {
	title: "Settings/Invite",
	component: InviteDialog,
	args: { open: true, onOpenChange: () => {}, company: "Xhire", form: buildForm({}) },
} satisfies Meta<typeof InviteDialog>;

export default meta;

/** A story of the dialog. */
type Story = StoryObj<typeof meta>;

/** Just opened: the email empty and focused, Member picked. */
export const Empty: Story = {};

/** An email typed. */
export const Typed: Story = { args: { form: buildForm({ state: TYPED }) } };

/** Inviting an admin. */
export const AdminPicked: Story = {
	args: { form: buildForm({ state: { ...TYPED, role: "admin" } }) },
};

/** Not a full email, said under the row. */
export const NotAnEmail: Story = {
	args: {
		form: buildForm({ state: { ...TYPED, email: "omar@xhire" }, errors: { email: "email" } }),
	},
};

/** An email of the company's members. */
export const AlreadyMember: Story = {
	args: { form: buildForm({ state: TYPED, errors: { email: "already-member" } }) },
};

/** Sending: the spinner in Send invite, the form unable to send twice. */
export const Sending: Story = { args: { form: buildForm({ state: TYPED, submitting: true }) } };

/** Sent: the dialog closes and the toast names the email. */
export const Sent: InvitingStory = {
	parameters: APP_ROUTER,
	render: () => <Inviting invite={answer("sent")} />,
	play: sendInvite,
};

/** Sending fails: the toast, the dialog kept open with the email, to send again. */
export const SendFailed: InvitingStory = {
	parameters: APP_ROUTER,
	render: () => <Inviting invite={fail} />,
	play: sendInvite,
};

/** Too many tries: the toast says to wait, the dialog kept open. */
export const Limited: InvitingStory = {
	parameters: APP_ROUTER,
	render: () => <Inviting invite={answer("limited")} />,
	play: sendInvite,
};

/** As many invitations wait as a company may have: the toast names the most. */
export const Full: InvitingStory = {
	parameters: APP_ROUTER,
	render: () => <Inviting invite={answer("full")} />,
	play: sendInvite,
};
