import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { GoogleButton, Or } from "@/components/auth/google";

/** Continue with Google, and the "or" under it, as sign-in's and sign-up's cards stack them. */
function Google({ busy }: { busy: boolean }) {
	return (
		<div className="flex flex-col gap-3">
			<GoogleButton busy={busy} onClick={() => {}} />
			<Or />
		</div>
	);
}

/** Signing in or up with Google: its button, and the "or" before the email form. */
const meta = {
	title: "Auth/Google",
	component: Google,
	args: { busy: false },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-[360px] px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Google>;

export default meta;

/** A story of the button. */
type Story = StoryObj<typeof meta>;

/** Ready: Google's mark, then its label. */
export const Ready: Story = {};

/** Pressed: the spinner in the mark's place until Google's page opens. */
export const Leaving: Story = { args: { busy: true } };
