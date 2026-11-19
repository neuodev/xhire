import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ContactCard, type ContactFormState, Sent } from "@/components/contact/form";
import { MAX_MESSAGE_LENGTH, NEW_CONTACT } from "@/components/contact/schema";

/** The form as someone signed in finds it, a message written. */
const FILLED: ContactFormState["state"] = {
	name: "Galal Mohamed",
	email: "galal@xhire.net",
	message: "We're hiring 3 Backend engineers this month and want a demo.",
	website: "",
};

/**
 * A form drawn as it is in one state: its values and each field's error. Typing and sending do
 * nothing, as the story is a still.
 */
function buildForm({
	state,
	errors = {},
}: Pick<ContactFormState, "state"> & Partial<Pick<ContactFormState, "errors">>): ContactFormState {
	return { state, errors, set: () => {}, handleSubmit: (event) => event.preventDefault() };
}

/** The contact form in each of its states, as stills. */
const meta = {
	title: "Contact/Form",
	component: ContactCard,
	args: { form: buildForm({ state: NEW_CONTACT }), busy: false },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-canvas px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ContactCard>;

export default meta;

/** A story of the form. */
type Story = StoryObj<typeof meta>;

/** Signed out, nothing typed yet. */
export const Empty: Story = {};

/** Signed in: the name and email come from the account, the message written. */
export const Filled: Story = { args: { form: buildForm({ state: FILLED }) } };

/** Sent with nothing typed: each field says what it needs. */
export const Missing: Story = {
	args: {
		form: buildForm({
			state: NEW_CONTACT,
			errors: { name: "nameRequired", email: "email", message: "messageRequired" },
		}),
	},
};

/** A message past the limit: the count in red, and the error under it. */
export const TooLong: Story = {
	args: {
		form: buildForm({
			state: { ...FILLED, message: "Hi ".repeat(MAX_MESSAGE_LENGTH / 2) },
			errors: { message: "tooLong" },
		}),
	},
};

/** Sending: the button spins, and the form cannot be sent twice. */
export const Sending: Story = { args: { form: buildForm({ state: FILLED }), busy: true } };

/** Sent: where the reply goes, and the way to write another. */
export const Done: Story = {
	render: () => <Sent email={FILLED.email} onAnother={() => {}} />,
};

/** Sent from a long email, which breaks rather than widening the page. */
export const DoneLongEmail: Story = {
	render: () => (
		<Sent email="galal.mohamed.hiring.engineering.team@xhire.net" onAnother={() => {}} />
	),
};
