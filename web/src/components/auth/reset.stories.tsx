import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";

import { NewPasswordCard, ResetEmailCard, type ResetEmailFormState } from "@/components/auth/reset";

/** A toast that stays on screen, as a story shows it. */
const KEPT = { duration: Number.POSITIVE_INFINITY };

/** The email sign-in had typed, which the reset opens with. */
const EMAIL = "galal@xhire.net";

/** The server's answers that show as a toast, as the keys of their copy (auth.*). */
type AnswerKey =
	| "limited"
	| "signUp.errors.failed"
	| "reset.failed"
	| "reset.saved"
	| "code.expired"
	| "code.waiting"
	| "code.capped";

/**
 * A form drawn as it is in one state: its values, each field's error, and whether it is busy.
 * Typing and submitting do nothing, as the story is a still.
 */
function buildForm<State>({
	state,
	errors = {},
	submitting = false,
}: {
	state: State;
	errors?: Partial<Record<keyof State, string>>;
	submitting?: boolean;
}) {
	return {
		state,
		errors,
		submitting,
		set: () => {},
		handleSubmit: (event: { preventDefault(): void }) => event.preventDefault(),
	};
}

/** The email's card in one state. */
function Email({ form }: { form: ResetEmailFormState }) {
	return <ResetEmailCard form={form} onSignIn={() => {}} />;
}

/**
 * The server's answer, as the page shows it: a toast, kept on screen; saved is good news, and a
 * code sent moments ago only news, with no icon.
 */
function Answer({ message }: { message: AnswerKey }) {
	const t = useTranslations("auth");
	useEffect(() => {
		if (message === "reset.saved") toast.success(t(message), KEPT);
		else if (message === "code.waiting") toast(t(message), KEPT);
		else toast.error(t(message), KEPT);
	}, [t, message]);
	return null;
}

/**
 * The reset's two cards in each of their states, as stills: the email, then the new password (the
 * code between them is Auth/Code's ResetPassword).
 */
const meta = {
	title: "Auth/Reset password",
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the reset. */
type Story = StoryObj<typeof meta>;

/** Opened from sign-in: the email typed there, ready to send. */
export const EmailFromSignIn: Story = {
	render: () => <Email form={buildForm({ state: { email: EMAIL } })} />,
};

/** Opened before an email was typed. */
export const EmailEmpty: Story = {
	render: () => <Email form={buildForm({ state: { email: "" } })} />,
};

/** Send code pressed with a partial email: its error under it. */
export const EmailInvalid: Story = {
	render: () => (
		<Email form={buildForm({ state: { email: "galal@xhire" }, errors: { email: "email" } })} />
	),
};

/** Sending: busy until the code's screen shows. */
export const EmailSending: Story = {
	render: () => <Email form={buildForm({ state: { email: EMAIL }, submitting: true })} />,
};

/** Too many tries: the toast, the email kept. */
export const EmailLimited: Story = {
	render: () => (
		<>
			<Email form={buildForm({ state: { email: EMAIL } })} />
			<Answer message="limited" />
		</>
	),
};

/**
 * A code sent to the email under a minute ago, as by someone else asking: the toast, as the code's
 * screen opens on it (the code already in the inbox works there).
 */
export const EmailWaiting: Story = {
	render: () => (
		<>
			<Email form={buildForm({ state: { email: EMAIL }, submitting: true })} />
			<Answer message="code.waiting" />
		</>
	),
};

/** The hour's codes for the email all sent: the toast, the email kept. */
export const EmailCapped: Story = {
	render: () => (
		<>
			<Email form={buildForm({ state: { email: EMAIL } })} />
			<Answer message="code.capped" />
		</>
	),
};

/** The code failed to send: the toast; Send code again retries. */
export const EmailFailed: Story = {
	render: () => (
		<>
			<Email form={buildForm({ state: { email: EMAIL } })} />
			<Answer message="signUp.errors.failed" />
		</>
	),
};

/** The new password, as the code opens it: empty and focused. */
export const PasswordEmpty: Story = {
	render: () => <NewPasswordCard form={buildForm({ state: { password: "" } })} />,
};

/** Save password pressed with a short one: its error under it. */
export const PasswordShort: Story = {
	render: () => (
		<NewPasswordCard
			form={buildForm({ state: { password: "abc" }, errors: { password: "short" } })}
		/>
	),
};

/** Saving: busy until the next page shows. */
export const PasswordSaving: Story = {
	render: () => (
		<NewPasswordCard
			form={buildForm({ state: { password: "battery staple" }, submitting: true })}
		/>
	),
};

/** The server failing: the toast; Save password again retries. */
export const PasswordFailed: Story = {
	render: () => (
		<>
			<NewPasswordCard form={buildForm({ state: { password: "battery staple" } })} />
			<Answer message="reset.failed" />
		</>
	),
};

/** Saved: the toast, which the next page keeps showing. */
export const PasswordSaved: Story = {
	render: () => (
		<>
			<NewPasswordCard
				form={buildForm({ state: { password: "battery staple" }, submitting: true })}
			/>
			<Answer message="reset.saved" />
		</>
	),
};

/** Saved too long after the code: nothing changed, the toast, then on all the same. */
export const PasswordExpired: Story = {
	render: () => (
		<>
			<NewPasswordCard
				form={buildForm({ state: { password: "battery staple" }, submitting: true })}
			/>
			<Answer message="code.expired" />
		</>
	),
};
