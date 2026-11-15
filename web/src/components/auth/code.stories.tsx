import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CodeForm } from "@/components/auth/code";

/**
 * The emailed code's screen, just sent, with emails of each length, and as a new browser and a
 * reset show it.
 */
const meta = {
	title: "Auth/Code",
	component: CodeForm,
	/** The App Router, which the accepted code navigates with. */
	parameters: { nextjs: { appDirectory: true } },
	args: {
		purpose: "verify-email",
		email: "galal@xhire.net",
		confirm: async () => ({ status: "wrong" }),
		resend: async () => "sent",
		onBack: () => {},
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CodeForm>;

export default meta;

/** A story of the code's screen. */
type Story = StoryObj<typeof meta>;

/** Just sent: the boxes empty, a new code a minute away. */
export const Sent: Story = {};

/** A new browser's code, after the password: its own title, the pencil back to sign-in. */
export const Login: Story = { args: { purpose: "login" } };

/** A reset's code: its own title and line, and no pencil, as the email step stays behind it. */
export const ResetPassword: Story = { args: { purpose: "reset-password", onBack: undefined } };

/** An email too long to sit beside the sentence moves, whole, to the line under it. */
export const LongEmail: Story = { args: { email: "mohamed.abdelrahman.elsayed@xhire.net" } };

/** An email too long even for its own line is cut, whole on hover. */
export const VeryLongEmail: Story = {
	args: { email: "mohamed.abdelrahman.elsayed.hassanein.elmasry@xhire.net" },
};
