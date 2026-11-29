"use client";

import { safe } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { AuthButton, AuthCard, AuthFoot } from "@/components/auth/card";
import { CodeForm } from "@/components/auth/code";
import { EmailField } from "@/components/auth/email";
import { useFieldError } from "@/components/auth/errors";
import { PasswordInput } from "@/components/auth/password";
import {
	type ConfirmAction,
	type NewPasswordForm,
	type NewPasswordResult,
	NewPasswordSchema,
	type ResetEmailForm,
	ResetEmailSchema,
	type ResetResult,
} from "@/components/auth/schema";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { useForm } from "@/hooks/form";

/**
 * Resetting a forgotten password: the email and its emailed code, from sign-in (ForgotPassword),
 * then the new password once the code signed the browser in (NewPassword).
 */

/** The reset's actions, as the sign-in page hands them down (auth/reset.ts). */
export type ResetActions = {
	/** Emails the reset code to the email. */
	ask(form: ResetEmailForm): Promise<ResetResult>;
	/** Checks the code, signing the browser in to set a new password. */
	confirm: ConfirmAction;
};

/** What the email's card draws from the form, as useForm gives it. */
export type ResetEmailFormState = Pick<
	ReturnType<typeof useForm<typeof ResetEmailSchema>>,
	"state" | "errors" | "submitting" | "set" | "handleSubmit"
>;

/** What the new password's card draws from the form, as useForm gives it. */
export type NewPasswordFormState = Pick<
	ReturnType<typeof useForm<typeof NewPasswordSchema>>,
	"state" | "errors" | "submitting" | "set" | "handleSubmit"
>;

/**
 * A forgotten password, from sign-in: the email, sign-in's as typed, then the code emailed to it,
 * whose right code signs in and goes on to the new password (NewPassword).
 */
export function ForgotPassword({
	email,
	back,
	reset,
	onSignIn,
}: {
	/** Sign-in's email as typed, the form's to start with. */
	email: string;
	/** The page to go on to once the new password is saved; null for the account's home. */
	back: string | null;
	/** The reset's actions. */
	reset: ResetActions;
	/** Back to sign-in. */
	onSignIn(): void;
}) {
	/** The email the code went to; null until it is sent. */
	const [sent, setSent] = useState<string | null>(null);
	if (sent === null) {
		return <ResetEmail email={email} ask={reset.ask} onSent={setSent} onSignIn={onSignIn} />;
	}
	return (
		<CodeForm
			purpose="reset-password"
			email={sent}
			confirm={(code) => reset.confirm({ code, back })}
			resend={() => reset.ask({ email: sent })}
		/>
	);
}

/**
 * The email's form: asks for the code, then on to it; the server's answers are toasts. A code sent
 * under a minute ago goes on to it too, saying so, as that code works here; the hour's codes all
 * sent stays, as there is no code to go on to.
 */
function ResetEmail({
	email,
	ask,
	onSent,
	onSignIn,
}: {
	/** The email to start with. */
	email: string;
	/** Emails the reset code. */
	ask: ResetActions["ask"];
	/** Told the email once its code is on its way. */
	onSent(email: string): void;
	/** Back to sign-in. */
	onSignIn(): void;
}) {
	const t = useTranslations("auth");
	/** The form: asks for the code once the email reads right. */
	const form = useForm({ schema: ResetEmailSchema, defaults: { email }, onSubmit: submit });

	/** Asks for the code, then on to it, unless there is none to go on to. */
	async function submit(values: ResetEmailForm) {
		const asked = await safe(ask(values));
		if (asked.errored()) return void toast.error(t("signUp.errors.failed"));
		/** The server's answer: too many tries and the hour's codes stay; any other goes on. */
		const result = asked.unwrap();
		if (result === "limited") return void toast.error(t("limited"));
		if (result === "capped") return void toast.error(t("code.capped"));
		if (result === "waiting") toast(t("code.waiting"));
		onSent(values.email);
	}

	return <ResetEmailCard form={form} onSignIn={onSignIn} />;
}

/**
 * The email's card, drawn from the form it is handed, so a story can draw each state as it is.
 *
 *            Reset password
 *   ╭──────────────────────────────────────╮
 *   │ Email                                │
 *   │ [galal@xhire.net                  ]  │
 *   │ (             Send code            ) │
 *   ╰──────────────────────────────────────╯
 *          Remembered it? Sign in
 */
export function ResetEmailCard({
	form,
	onSignIn,
}: {
	/** The form the card draws. */
	form: ResetEmailFormState;
	/** Back to sign-in. */
	onSignIn(): void;
}) {
	const t = useTranslations("auth.reset");
	return (
		<AuthCard title={t("title")} foot={<SignInInstead onClick={onSignIn} />}>
			<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-3">
				<EmailField
					value={form.state.email}
					error={form.errors.email}
					focused
					onChange={(email) => form.set("email", email)}
				/>
				<Button type="submit" track="send-reset-code" busy={form.submitting} className="w-full">
					{t("send")}
				</Button>
			</form>
		</AuthCard>
	);
}

/** Under the card: back to sign-in, for someone who remembered their password. */
function SignInInstead({
	onClick,
}: {
	/** Back to sign-in. */
	onClick(): void;
}) {
	const t = useTranslations("auth.reset");
	return (
		<AuthFoot text={t("remembered")}>
			<AuthButton track="back-to-sign-in" onClick={onClick}>
				{t("signIn")}
			</AuthButton>
		</AuthFoot>
	);
}

/**
 * The new password, once the reset code signed the browser in (app/(auth)/reset-password): saves
 * it, then on to the page they came from, busy until it shows. Too long after the code, nothing is
 * saved: the toast says the code expired, and they go on all the same. The action comes from the
 * page (auth/reset.ts), so stories can stand in for it.
 */
export function NewPassword({
	back,
	save,
}: {
	/** The page to go on to once saved; null for the account's home. */
	back: string | null;
	/** Saves the new password, and gives the page to go on to (auth/reset.ts). */
	save(input: NewPasswordForm & { back: string | null }): Promise<NewPasswordResult>;
}) {
	const t = useTranslations("auth");
	const router = useRouter();
	/** The form: saves the password once it reads right. */
	const form = useForm({ schema: NewPasswordSchema, defaults: { password: "" }, onSubmit: submit });

	/** Saves the password, then on to the next page, saved or expired alike. */
	async function submit(values: NewPasswordForm) {
		const sent = await safe(save({ ...values, back }));
		if (sent.errored()) return void toast.error(t("reset.failed"));
		/** What saving came to, and the page to go on to either way. */
		const result = sent.unwrap();
		announce(result.status);
		router.replace(result.next);
	}

	/** Says what saving came to, a toast the next page keeps showing. */
	function announce(status: NewPasswordResult["status"]) {
		if (status === "expired") return void toast.error(t("code.expired"));
		track("password-reset", {});
		toast.success(t("reset.saved"));
	}

	return <NewPasswordCard form={form} />;
}

/**
 * The new password's card, drawn from the form it is handed, so a story can draw each state as it is.
 *
 *            Reset password
 *   ╭──────────────────────────────────────╮
 *   │ New password                         │
 *   │ [••••••••••                     👁]  │
 *   │ (           Save password          ) │
 *   ╰──────────────────────────────────────╯
 */
export function NewPasswordCard({
	form,
}: {
	/** The form the card draws. */
	form: NewPasswordFormState;
}) {
	const t = useTranslations("auth.reset");
	/** The password's error, as its message in the page's language. */
	const message = useFieldError();
	return (
		<AuthCard title={t("title")}>
			<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-3">
				<Field id="password" label={t("password")} error={message(form.errors.password)}>
					<PasswordInput
						id="password"
						autoComplete="new-password"
						autoFocus
						value={form.state.password}
						onChange={(event) => form.set("password", event.target.value)}
						aria-invalid={form.errors.password !== undefined}
					/>
				</Field>
				<Button type="submit" track="save-password" busy={form.submitting} className="w-full">
					{t("save")}
				</Button>
			</form>
		</AuthCard>
	);
}
