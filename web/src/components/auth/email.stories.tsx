import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { EmailField } from "@/components/auth/email";

/** Galal's email, typed. */
const TYPED = "galal@xhire.net";

/**
 * The email's field as sign-in, sign-up and reset draw it, in a 360px card's column: empty and
 * focused, typed, its error under it once a submit finds it wrong, marked red when the server
 * turned it down, and an email longer than the field. Typing changes nothing, as each story is a
 * still. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Auth/Email",
	component: EmailField,
	args: { value: "", error: undefined, marked: false, focused: true, onChange: () => {} },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<div className="w-90">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof EmailField>;

export default meta;

/** A story of the field. */
type Story = StoryObj<typeof meta>;

/** As a form opens: empty, its sample in grey, focused. */
export const Empty: Story = {};

/** An email typed. */
export const Typed: Story = { args: { value: TYPED, focused: false } };

/** Submitted empty: the field's error under it. */
export const Required: Story = { args: { error: "required" } };

/** Submitted with a partial email: the field's error under it. */
export const NotAnEmail: Story = { args: { value: "galal@xhire", error: "email" } };

/** Turned down by the server (a wrong sign-in, an email taken): red, with no line under it. */
export const Marked: Story = { args: { value: TYPED, marked: true, focused: false } };

/** An email longer than the field, scrolled within it. */
export const LongEmail: Story = {
	args: { value: "mohamed.abdelrahman.elsayed.hassanein.elmasry@xhire.net", focused: false },
};
