import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, waitFor } from "storybook/test";

import { CodeForm } from "@/components/auth/code";
import type { ConfirmResult, SignUpResult } from "@/components/auth/schema";


/** The code Galal types, as the email shows it: 048 213. */
const CODE = "048213";

/** An answer that never comes, so the form stays busy. */
function waitForever(): Promise<never> {
	return new Promise(() => {});
}

/** A call to the server that fails, as one does when the network is down. */
async function fail(): Promise<never> {
	throw new Error("The network is down");
}

/** A confirm that answers `status`, as the server does for a wrong or an expired code. */
function answer(status: "wrong" | "expired"): () => Promise<ConfirmResult> {
	return async () => ({ status });
}

/** A resend that answers `result`. */
function resent(result: SignUpResult): () => Promise<SignUpResult> {
	return async () => result;
}

/** The element `selector` finds in the story, once drawn. */
async function findElement(canvas: HTMLElement, selector: string): Promise<HTMLElement> {
	return waitFor(() => {
		const element = canvas.querySelector<HTMLElement>(selector);
		if (element === null) throw new Error(`${selector} is not drawn`);
		return element;
	});
}

/** Types `digits` into the boxes from the first, as Galal does from the email. */
async function typeCode(canvas: HTMLElement, digits: string): Promise<void> {
	await userEvent.click(await findElement(canvas, "input"));
	await userEvent.keyboard(digits);
}

/** Types the whole code, which checks it on its own. */
async function typeWholeCode({ canvasElement }: { canvasElement: HTMLElement }): Promise<void> {
	await typeCode(canvasElement, CODE);
}

/**
 * Types the whole code, which the server finds expired, so a new one can be sent at once, then
 * presses Send a new code.
 */
async function resendAfterExpiry({ canvasElement }: { canvasElement: HTMLElement }) {
	await typeCode(canvasElement, CODE);
	const resend = await findElement(canvasElement, '[data-track="resend-code"]:not(:disabled)');
	await userEvent.click(resend);
}

/**
 * The emailed code's screen, just sent, with emails of each length, and as a new browser and a
 * reset show it; then typed: short of six digits, checking, wrong, expired (a new code ready to
 * send at once), and failing; and sending a new code: busy, sent, too many tries, and failing.
 * Each typed state is played as the story loads. Then locked for the day, limited for the minute,
 * and a new code waited for or capped.
 */
const meta = {
	title: "Auth/Code",
	component: CodeForm,
	/** The App Router, which the accepted code navigates with. */
	parameters: { nextjs: { appDirectory: true } },
	args: {
		purpose: "verify-email",
		email: "galal@xhire.net",
		confirm: answer("wrong"),
		resend: resent("sent"),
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
export const Locked: Story = {
	args: { confirm: async () => ({ status: "locked" }) },
	play: typeWholeCode,
};

/** Too many guesses this minute: the code stays as typed, with its toast, to confirm again later. */
export const Limited: Story = {
	args: { confirm: async () => ({ status: "limited" }) },
	play: typeWholeCode,
};

/**
 * Send a new code, once its wait is up, finding a code sent under a minute ago, as by someone else
 * asking: its toast says to type that one, and the wait starts again.
 */
export const ResendWaiting: Story = {
	args: { confirm: answer("expired"), resend: resent("waiting") },
	play: resendAfterExpiry,
};

/** Send a new code, once its wait is up, finding the hour's codes all sent: its toast. */
export const ResendCapped: Story = {
	args: { confirm: answer("expired"), resend: resent("capped") },
	play: resendAfterExpiry,
};

/** An email too long to sit beside the sentence moves, whole, to the line under it. */
export const LongEmail: Story = { args: { email: "mohamed.abdelrahman.elsayed@xhire.net" } };

/** An email too long even for its own line is cut, whole on hover. */
export const VeryLongEmail: Story = {
	args: { email: "mohamed.abdelrahman.elsayed.hassanein.elmasry@xhire.net" },
};

/** Confirm pressed three digits in: the boxes red, nothing sent. */
export const Incomplete: Story = {
	play: async ({ canvasElement }) => {
		await typeCode(canvasElement, CODE.slice(0, CODE.length / 2));
		await userEvent.click(await findElement(canvasElement, '[data-track="confirm-verify-email"]'));
	},
};

/** The sixth digit typed: the boxes dimmed and Confirm spinning while the server checks it. */
export const Checking: Story = { args: { confirm: waitForever }, play: typeWholeCode };

/** A wrong code: the toast, and the boxes cleared, red, for the next one. */
export const Wrong: Story = { args: { confirm: answer("wrong") }, play: typeWholeCode };

/** An expired code: the toast, the boxes red, and Send a new code ready at once. */
export const Expired: Story = { args: { confirm: answer("expired") }, play: typeWholeCode };

/** Checking fails on the server's side: the toast, the code kept to confirm again. */
export const CheckFailed: Story = { args: { confirm: fail }, play: typeWholeCode };

/** Sending a new code: Send a new code spinning. */
export const Resending: Story = {
	args: { confirm: answer("expired"), resend: waitForever },
	play: resendAfterExpiry,
};

/** A new code sent: the toast, the boxes cleared, and the wait counting down again. */
export const Resent: Story = { args: { confirm: answer("expired") }, play: resendAfterExpiry };

/** Too many codes: the toast, and the same wait again rather than a button that would fail. */
export const ResendLimited: Story = {
	args: { confirm: answer("expired"), resend: resent("limited") },
	play: resendAfterExpiry,
};

/** Sending a new code fails: the toast, Send a new code ready to try again. */
export const ResendFailed: Story = {
	args: { confirm: answer("expired"), resend: fail },
	play: resendAfterExpiry,
};
