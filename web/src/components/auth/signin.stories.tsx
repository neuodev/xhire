import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";

import type { SignInForm } from "@/components/auth/schema";
import { SignInCard, type SignInFormState } from "@/components/auth/signin";
import { ToastAction } from "@/components/common/toaster";

/** A toast that stays on screen, as a story shows it. */
const KEPT = { duration: Number.POSITIVE_INFINITY };

/** The email and password typed in every state past the empty one. */
const TYPED: SignInForm = { email: "galal@xhire.net", password: "correct horse" };

/** The server's answers that show as a toast, as the keys of their copy (auth.*). */
type AnswerKey = "signIn.errors.wrong" | "signIn.errors.failed" | "limited" | "code.capped";

/**
 * A form drawn as it is in one state: its values, each field's error, and whether it is busy.
 * Typing and submitting do nothing, as the story is a still.
 */
function buildForm({
	state,
	errors = {},
	submitting = false,
}: { state: SignInForm } & Partial<
	Pick<SignInFormState, "errors" | "submitting">
>): SignInFormState {
	return {
		state,
		errors,
		submitting,
		set: () => {},
		handleSubmit: (event) => event.preventDefault(),
	};
}

/** The server's answer, as the page shows it: a toast, kept on screen. */
function Answer({ message }: { message: AnswerKey }) {
	const t = useTranslations("auth");
	useEffect(() => {
		toast.error(t(message), KEPT);
	}, [t, message]);
	return null;
}

/** Why Google's return signed no one in, as the keys of its copy (auth.google.*). */
type GoogleKey = "expired" | "unverified" | "failed";

/** Google's return, as the page shows it: a toast with Try again, kept on screen. */
function GoogleAnswer({ message }: { message: GoogleKey }) {
	const t = useTranslations("auth.google");
	useEffect(() => {
		const action = (
			<ToastAction track="retry-google" onClick={() => {}}>
				{t("retry")}
			</ToastAction>
		);
		toast.error(t(message), { ...KEPT, action });
	}, [t, message]);
	return null;
}

/** A story's decorators that show Google's return beside the card. */
function withGoogleAnswer(message: GoogleKey): Story["decorators"] {
	return [
		(Story) => (
			<>
				<Story />
				<GoogleAnswer message={message} />
			</>
		),
	];
}

/** A story's decorators that show the server's answer beside the card. */
function withAnswer(message: AnswerKey): Story["decorators"] {
	return [
		(Story) => (
			<>
				<Story />
				<Answer message={message} />
			</>
		),
	];
}

/** The sign-in card in each of its states, as stills (the code screen is Auth/Code's). */
const meta = {
	title: "Auth/Sign in",
	component: SignInCard,
	args: {
		form: buildForm({ state: { email: "", password: "" } }),
		marked: false,
		back: null,
		leaving: false,
		onGoogle: () => {},
		onForgot: () => {},
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SignInCard>;

export default meta;

/** A story of the sign-in card. */
type Story = StoryObj<typeof meta>;

/** As it opens: empty, the email focused. */
export const Empty: Story = {};

/** Filled in, ready to sign in. */
export const Filled: Story = { args: { form: buildForm({ state: TYPED }) } };

/** Sign in pressed with a partial email and no password: each field's error under it. */
export const Invalid: Story = {
	args: {
		form: buildForm({
			state: { email: "galal@xhire", password: "" },
			errors: { email: "email", password: "required" },
		}),
	},
};

/** An email and a password longer than their fields, each scrolled within its own. */
export const LongValues: Story = {
	args: {
		form: buildForm({
			state: {
				email: "mohamed.abdelrahman.elsayed.hassanein.elmasry@xhire.net",
				password: "correct horse battery staple and a few more words",
			},
		}),
	},
};

/** Signing in: busy until the next page shows. */
export const SigningIn: Story = { args: { form: buildForm({ state: TYPED, submitting: true }) } };

/** A wrong email or password: both fields marked until one changes, and the toast. */
export const Wrong: Story = {
	args: { form: buildForm({ state: TYPED }), marked: true },
	decorators: withAnswer("signIn.errors.wrong"),
};

/** Too many tries: the toast, the fields kept. */
export const Limited: Story = {
	args: { form: buildForm({ state: TYPED }) },
	decorators: withAnswer("limited"),
};

/** The hour's codes for a new browser all sent: the toast, the fields kept. */
export const Capped: Story = {
	args: { form: buildForm({ state: TYPED }) },
	decorators: withAnswer("code.capped"),
};

/** The server failing: the toast; Sign in again retries. */
export const Failing: Story = {
	args: { form: buildForm({ state: TYPED }) },
	decorators: withAnswer("signIn.errors.failed"),
};

/** Continue with Google pressed: busy until Google's page opens. */
export const LeavingForGoogle: Story = { args: { leaving: true } };

/** Back from Google, which or we failed: the toast, whose Try again goes to Google again. */
export const GoogleFailed: Story = { decorators: withGoogleAnswer("failed") };

/** Back from Google after 10 minutes, or a newer trip in another tab: the toast, with Try again. */
export const GoogleExpired: Story = { decorators: withGoogleAnswer("expired") };

/** Back from Google with an email it has not verified: the toast; Try again picks another account. */
export const GoogleUnverified: Story = { decorators: withGoogleAnswer("unverified") };
