import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CodeForm } from "@/components/auth/code";
import type { ConfirmResult, SignUpResult } from "@/components/auth/schema";

/**
 * The emailed code's screen, just sent, with emails of each length, as a new browser and a reset
 * show it, locked for the day, limited for the minute, and a new code waited for or capped.
 */
const meta = {
	title: "Auth/Code",
	component: CodeForm,
	/** The App Router, which the accepted code navigates with. */
	parameters: { nextjs: { appDirectory: true } },
	args: {
		purpose: "verify-email",
		email: "galal@xhire.net",
		confirm: async (): Promise<ConfirmResult> => ({ status: "wrong" }),
		resend: async (): Promise<SignUpResult> => "sent",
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

/**
 * The day's wrong guesses taken: any code typed turns the boxes red, with its toast, until a day
 * after the first of them.
 */
export const Locked: Story = { args: { confirm: async () => ({ status: "locked" }) } };

/** Too many guesses this minute: the code stays as typed, with its toast, to confirm again later. */
export const Limited: Story = { args: { confirm: async () => ({ status: "limited" }) } };

/**
 * Send a new code, once its wait is up, finding a code sent under a minute ago, as by someone else
 * asking: its toast says to type that one, and the wait starts again.
 */
export const ResendWaiting: Story = { args: { resend: async () => "waiting" } };

/** Send a new code, once its wait is up, finding the hour's codes all sent: its toast. */
export const ResendCapped: Story = { args: { resend: async () => "capped" } };

/** An email too long to sit beside the sentence moves, whole, to the line under it. */
export const LongEmail: Story = { args: { email: "mohamed.abdelrahman.elsayed@xhire.net" } };

/** An email too long even for its own line is cut, whole on hover. */
export const VeryLongEmail: Story = {
	args: { email: "mohamed.abdelrahman.elsayed.hassanein.elmasry@xhire.net" },
};
