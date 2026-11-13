"use client";

import type { SignUpType } from "@xhire/db/schemas";
import { Building2, User } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { routeBack } from "@/auth/back";
import { AuthCard } from "@/components/auth/card";
import { CodeForm } from "@/components/auth/code";
import { PasswordInput } from "@/components/auth/password";
import {
	type ConfirmResult,
	SIGN_UP_ERRORS,
	type SignUpForm,
	type SignUpResult,
	SignUpSchema,
} from "@/components/auth/schema";
import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { type Segment, Segmented } from "@/components/common/segmented";
import { useForm } from "@/hooks/form";

/** The account's form, as each field reads and sets it. */
type AccountForm = ReturnType<typeof useForm<typeof SignUpSchema>>;

/** The confirm-email action, as the page hands it down: the code, and the page they came from. */
type ConfirmEmail = (input: { code: string; back: string | null }) => Promise<ConfirmResult>;

/**
 * Signing up, on one page: the account (its type, email and password), confirmed in a dialog as
 * its type cannot change, then the code we email. The pencil there comes back to the account with
 * everything kept. The actions come from the page (auth/signup.ts), so stories can stand in for them.
 */
export function SignUp({
	type,
	back,
	signUp,
	confirmEmail,
}: {
	/** The side the switch opens on: the side of the page they came from, else For companies. */
	type: SignUpType;
	/** The page they came from (auth/back.ts), which they return to once onboarded; null for none. */
	back: string | null;
	signUp(form: SignUpForm): Promise<SignUpResult>;
	confirmEmail: ConfirmEmail;
}) {
	const [account, setAccount] = useState<SignUpForm>({ type, email: "", password: "" });
	const [step, setStep] = useState<"account" | "code">("account");

	/** The code is on its way to the account's email. */
	function sent(values: SignUpForm) {
		setAccount(values);
		setStep("code");
	}

	/** Checks the code; the right one created the account. */
	async function confirm(code: string): Promise<ConfirmResult> {
		const result = await confirmEmail({ code, back });
		if (result.status === "accepted") track("signed-up", { type: account.type });
		return result;
	}

	if (step === "code") {
		return (
			<CodeForm
				email={account.email}
				confirm={confirm}
				resend={() => signUp(account)}
				onBack={() => setStep("account")}
			/>
		);
	}
	return <Account defaults={account} back={back} signUp={signUp} onSent={sent} />;
}

/**
 * The account's card: the type, the email and the password, then the dialog that confirms the
 * type and creates the account. Nothing under a field until a submit finds it wrong; then its
 * error, checked again as it is typed. The server's answers are toasts; an email that has an
 * account also marks the field, until it changes.
 *
 *            Create an account
 *   ╭──────────────────────────────────────╮
 *   │ ( For companies )( For candidates )  │
 *   │ Post jobs and hire.                  │
 *   │ Email     [galal@xhire.net        ]  │
 *   │ Password  [••••••••••           👁]  │
 *   │ (          Create account          ) │
 *   ╰──────────────────────────────────────╯
 *         Have an account? Sign in
 */
function Account({
	defaults,
	back,
	signUp,
	onSent,
}: {
	defaults: SignUpForm;
	back: string | null;
	signUp(form: SignUpForm): Promise<SignUpResult>;
	onSent(values: SignUpForm): void;
}) {
	const t = useTranslations("auth");
	const [confirming, setConfirming] = useState(false);
	/** The email as typed when the server said it has an account, marked until it changes. */
	const [taken, setTaken] = useState<string | null>(null);
	const form = useForm({ schema: SignUpSchema, defaults, onSubmit: () => setConfirming(true) });
	const signIn = routeBack("signIn", back);

	/**
	 * Creates the account and emails its code, then on to it; an email with an account, or too many
	 * tries, closes the dialog with a toast. A failure is the dialog's to tell.
	 */
	async function create(): Promise<boolean> {
		const values = SignUpSchema.parse(form.state);
		const result = await signUp(values);
		if (result === "limited") toast.error(t("limited"));
		if (result === "taken") markTaken();
		if (result === "limited" || result === "taken") setConfirming(false);
		else onSent(values);
		return true;
	}

	/** Marks the email, and offers to sign in instead. */
	function markTaken() {
		setTaken(form.state.email);
		const action = <SignInLink href={signIn} track="sign-in-taken" />;
		toast.error(t("signUp.errors.taken"), { action });
	}

	return (
		<AuthCard title={t("signUp.title")} foot={<SignInInstead href={signIn} />}>
			<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-3">
				<TypeField form={form} />
				<EmailField form={form} taken={taken} focused={defaults.email !== ""} />
				<PasswordField form={form} />
				<Button type="submit" track="sign-up" className="w-full">
					{t("signUp.submit")}
				</Button>
			</form>
			<ConfirmDialog
				open={confirming}
				title={t(`signUp.confirm.${form.state.type}`)}
				description={t("signUp.confirm.about")}
				action={t("signUp.confirm.action")}
				track="create-account"
				failed={t("signUp.errors.failed")}
				onConfirm={create}
				onClose={() => setConfirming(false)}
			/>
		</AuthCard>
	);
}

/** The account's two types, companies first, as the switch offers them. */
function useTypes(): Segment<SignUpType>[] {
	const t = useTranslations("auth.signUp.types");
	return [
		{ value: "recruiter", label: t("recruiter"), icon: Building2 },
		{ value: "candidate", label: t("candidate"), icon: User },
	];
}

/** The account's type, and what that account is for under it. */
function TypeField({ form }: { form: AccountForm }) {
	const t = useTranslations("auth.signUp");
	const types = useTypes();
	return (
		<div className="flex flex-col gap-1.5">
			<Segmented
				segments={types}
				value={form.state.type}
				label={t("type")}
				track="account-type"
				onChange={(type) => form.set("type", type)}
			/>
			<p className="text-menu text-tertiary">{t(`about.${form.state.type}`)}</p>
		</div>
	);
}

/**
 * The email; one the server said has an account is marked too, until it changes. Coming back from
 * the code's pencil to change it (`focused`), it is focused, ready to correct.
 */
function EmailField({
	form,
	taken,
	focused,
}: {
	form: AccountForm;
	taken: string | null;
	focused: boolean;
}) {
	const t = useTranslations("auth.signUp");
	const message = useErrorMessage();
	const invalid = form.errors.email !== undefined || form.state.email === taken;
	return (
		<Field id="email" label={t("email")} error={message(form.errors.email)}>
			<Input
				id="email"
				type="email"
				autoComplete="email"
				autoFocus={focused}
				value={form.state.email}
				onChange={(event) => form.set("email", event.target.value)}
				placeholder={t("emailSample")}
				aria-invalid={invalid}
			/>
		</Field>
	);
}

/**
 * The password, with nothing under it until a submit finds it short or too long; then its error,
 * which goes as soon as the password is typed right, as every field's does.
 */
function PasswordField({ form }: { form: AccountForm }) {
	const t = useTranslations("auth.signUp");
	const message = useErrorMessage();
	return (
		<Field id="password" label={t("password")} error={message(form.errors.password)}>
			<PasswordInput
				id="password"
				autoComplete="new-password"
				value={form.state.password}
				onChange={(event) => form.set("password", event.target.value)}
				aria-invalid={form.errors.password !== undefined}
			/>
		</Field>
	);
}

/** Under the card: the way to sign in for someone who has an account. */
function SignInInstead({ href }: { href: string }) {
	const t = useTranslations("auth.signUp");
	return (
		<p className="flex gap-1.5 text-menu text-tertiary">
			<span>{t("haveAccount")}</span>
			<SignInLink href={href} track="sign-in-instead" />
		</p>
	);
}

/** "Sign in", as a link: under the card, and in the toast for an email that has an account. */
function SignInLink({ href, track }: { href: string; track: string }) {
	const t = useTranslations("auth.signUp");
	return (
		<Link
			href={href}
			data-track={track}
			className="shrink-0 text-menu font-medium text-ink underline-offset-3 hover:underline"
		>
			{t("signIn")}
		</Link>
	);
}

/** A field's error, as its message in the page's language. */
function useErrorMessage() {
	const t = useTranslations("auth.signUp.errors");
	return (message: string | undefined) => {
		const key = SIGN_UP_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}
