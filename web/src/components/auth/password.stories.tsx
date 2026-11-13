import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import { PasswordInput } from "@/components/auth/password";
import ar from "../../../messages/ar.json";

/** The input, holding what is typed, from `value`. */
function Password({ value, invalid }: { value: string; invalid: boolean }) {
	const [typed, setTyped] = useState(value);
	return (
		<PasswordInput
			value={typed}
			onChange={(event) => setTyped(event.target.value)}
			aria-invalid={invalid}
		/>
	);
}

/** A password's input: dots until the eye shows it. */
const meta = {
	title: "Auth/Password",
	component: Password,
	args: { value: "", invalid: false },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-[360px] px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Password>;

export default meta;

/** A story of the input. */
type Story = StoryObj<typeof meta>;

/** Nothing typed yet. */
export const Empty: Story = {};

/** Typed, as dots; the eye shows it. English text runs left to right, the eye at its end. */
export const Typed: Story = { args: { value: "correct horse" } };

/** Arabic text runs right to left, on either page, the eye at its end on the left. */
export const ArabicText: Story = { args: { value: ar.auth.signUp.password } };

/** Found wrong by a submit: its edge red. */
export const Invalid: Story = { args: { value: "abc", invalid: true } };

/** Longer than the field: it scrolls, clear of the eye. */
export const Long: Story = { args: { value: "correct horse battery staple and then some more" } };
