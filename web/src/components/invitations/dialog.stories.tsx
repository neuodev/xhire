import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { InviteDialog, type InviteFormState } from "@/components/invitations/dialog";
import type { InviteForm } from "@/components/invitations/schema";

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

/** The invite dialog in each of its states, as stills. */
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
