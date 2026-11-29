"use client";

import type { SignUpType } from "@xhire/db/schemas";
import { Building2, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { routeBack } from "@/auth/back";
import { AuthCard, AuthFoot, AuthLink } from "@/components/auth/card";
import { CodeForm } from "@/components/auth/code";
import { EmailField } from "@/components/auth/email";
import { useFieldError } from "@/components/auth/errors";
import {
	GoogleButton,
	Or,
	routeGoogle,
	useGoogleToast,
	useLeaveForGoogle,
} from "@/components/auth/google";
import { PasswordInput } from "@/components/auth/password";
import {
	type ConfirmAction,
	type ConfirmResult,
	type GoogleNotice,
	type SignUpForm,
	type SignUpResult,
	SignUpSchema,
} from "@/components/auth/schema";
import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
import { Field } from "@/components/common/field";
import { type Segment, Segmented } from "@/components/common/segmented";
import { useForm } from "@/hooks/form";

/**
 * Signing up (SignUp): the account's type, Google or the email and password, the dialog confirming
 * the type, and the emailed code.
 */

/** What the card draws from the form, as useForm gives it, and each field reads and sets. */
export type SignUpFormState = Pick<
	ReturnType<typeof useForm<typeof SignUpSchema>>,
	"state" | "errors" | "set" | "handleSubmit"
>;

/**
 * Signing up, on one page: the account's type, then Google, or its email and password and the code
 * we email, either confirmed first in a dialog as the type cannot change. The code's pencil comes
 * back to the account with everything kept. The actions come from the page (auth/signup.ts), so
 * stories can stand in for them.
 */
export function SignUp({
	type,
	back,
	google,
	signUp,
	confirmEmail,
}: {
	/**
	 * The side the switch opens on: the one Google's return kept, else the side of the page they
	 * came from, else For companies.
	 */
	type: SignUpType;
	/** The page they came from (auth/back.ts), which they return to once onboarded; null for none. */
	back: string | null;
	/** What Google's return came to, when it signed no one in (?google=). */
	google: GoogleNotice | null;
	/** Creates the account and emails its code (auth/signup.ts). */
	signUp(form: SignUpForm): Promise<SignUpResult>;
	/** Checks the code verifying the email. */
	confirmEmail: ConfirmAction;
}) {
	/** The account as typed, kept while the code's screen is open. */
	const [account, setAccount] = useState<SignUpForm>({ type, email: "", password: "" });
	/** Where signing up is: the account's form, or the emailed code. */
	const [step, setStep] = useState<"account" | "code">("account");
	/** Leaving for Google, and coming back. */
	const trip = useLeaveForGoogle();
	/** The line Google's return leaves under the title; none otherwise. */
	const description = useNoticeLine({ notice: google, type });
	useGoogleToast({ notice: google, retry: () => trip.leave(routeGoogle({ type, back })) });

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
				purpose="verify-email"
				email={account.email}
				confirm={confirm}
				resend={() => signUp(account)}
				onBack={() => setStep("account")}
			/>
		);
	}
	return (
		<Account
			defaults={account}
			back={back}
			description={description}
			leaving={trip.leaving}
			leave={trip.leave}
			signUp={signUp}
			onSent={sent}
		/>
	);
}

/**
 * The line under the title Google's return leaves: the email has an account of the other type
 * than `type`, the one sign-up picked; none otherwise.
 */
function useNoticeLine({
	notice,
	type,
}: {
	/** What Google's return came to; null for none. */
	notice: GoogleNotice | null;
	/** The type sign-up picked, whose other has the email. */
	type: SignUpType;
}): string | undefined {
	const t = useTranslations("auth.google");
	if (notice === "taken") return t("taken", { type });
	return undefined;
}

/**
 * The account's form: confirms the type in a dialog, then goes to Google or creates the account,
 * and tells the card what to show. Nothing under a field until a submit finds it wrong; then its
 * error, checked again as it is typed. The server's answers are toasts; an email that has an
 * account also marks the field, until it changes.
 */
function Account({
	defaults,
	back,
	description,
	leaving,
	leave,
	signUp,
	onSent,
}: {
	/** The account to start with, as typed before the code's screen. */
	defaults: SignUpForm;
	/** The page they came from; null for none. */
	back: string | null;
	/** The line under the title; none for none. */
	description: string | undefined;
	/** Whether the browser is on its way to Google. */
	leaving: boolean;
	/** Leaves for Google's address. */
	leave(href: string): void;
	/** Creates the account and emails its code. */
	signUp(form: SignUpForm): Promise<SignUpResult>;
	/** Told the account once its code is on its way. */
	onSent(values: SignUpForm): void;
}) {
	const t = useTranslations("auth");
	/** The dialog that confirms the type, open before Google or the email's account. */
	const [confirming, setConfirming] = useState<"google" | "email" | null>(null);
	/** The email as typed when the server said it has an account, marked until it changes. */
	const [taken, setTaken] = useState<string | null>(null);
	/** The form: once its values read right, the dialog confirms the type. */
	const form = useForm({ schema: SignUpSchema, defaults, onSubmit: () => setConfirming("email") });
	/** Sign-in's address, with the way back, for an email that has an account. */
	const signIn = routeBack("signIn", back);

	/**
	 * Back from Google to the page as it was left (useLeaveForGoogle), `leaving` turns false: the
	 * dialog, busy since it went, closes, as React lets state follow a prop.
	 */
	const [wasLeaving, setWasLeaving] = useState(leaving);
	if (leaving !== wasLeaving) {
		setWasLeaving(leaving);
		if (!leaving) setConfirming(null);
	}

	/** Goes to Google to sign up as the type picked; the dialog stays busy until the page goes. */
	async function goToGoogle(): Promise<boolean> {
		leave(routeGoogle({ type: form.state.type, back }));
		return true;
	}

	/**
	 * Creates the account and emails its code, then on to it; an email with an account, too many
	 * tries, or the hour's codes all sent, closes the dialog with a toast. A code sent under a minute
	 * ago goes on too, saying so, to ask for a new one once the wait is over. A failure is the
	 * dialog's to tell.
	 */
	async function create(): Promise<boolean> {
		const values = SignUpSchema.parse(form.state);
		const result = await signUp(values);
		/** Each answer's toast, then the dialog closes on a refusal, or the code's screen opens. */
		if (result === "limited") toast.error(t("limited"));
		if (result === "capped") toast.error(t("code.capped"));
		if (result === "taken") markTaken();
		if (result === "waiting") toast(t("signUp.waiting"));
		if (result === "limited" || result === "capped" || result === "taken") setConfirming(null);
		else onSent(values);
		return true;
	}

	/** Marks the email, and offers to sign in instead. */
	function markTaken() {
		setTaken(form.state.email);
		/** The toast's link to sign in, with the way back. */
		const action = (
			<AuthLink href={signIn} track="sign-in-taken">
				{t("signUp.signIn")}
			</AuthLink>
		);
		toast.error(t("signUp.errors.taken"), { action });
	}

	/** What confirming the type does: off to Google when Google asked it, else the account made. */
	const onCreate = confirming === "google" ? goToGoogle : create;

	return (
		<SignUpCard
			form={form}
			taken={form.state.email === taken}
			focused={defaults.email !== ""}
			back={back}
			description={description}
			leaving={leaving}
			confirming={confirming !== null}
			onGoogle={() => setConfirming("google")}
			onCreate={onCreate}
			onCancel={() => setConfirming(null)}
		/>
	);
}

/**
 * The account's card and the dialog that confirms its type, drawn from the form it is handed, so a
 * story can draw each state as it is: its values, each field's error, the email marked, the line
 * Google's return leaves under the title, and the dialog open.
 *
 *            Create an account
 *   ╭──────────────────────────────────────╮
 *   │ ( For companies )( For candidates )  │
 *   │ Post jobs and hire.                  │
 *   │ (     G  Continue with Google      ) │
 *   │ ──────────────── or ──────────────── │
 *   │ Email     [galal@xhire.net        ]  │
 *   │ Password  [••••••••••           👁]  │
 *   │ (          Create account          ) │
 *   ╰──────────────────────────────────────╯
 *         Have an account? Sign in
 */
export function SignUpCard({
	form,
	taken,
	focused,
	back,
	description,
	leaving,
	confirming,
	onGoogle,
	onCreate,
	onCancel,
}: {
	/** The form the card draws. */
	form: SignUpFormState;
	/** The email marked, as the server said it has an account. */
	taken: boolean;
	/** The email focused, coming back from the code's pencil to change it. */
	focused: boolean;
	/** The page they came from, kept on the link to sign-in; null for none. */
	back: string | null;
	/** The line under the title, as Google's return leaves it; none otherwise. */
	description?: string;
	/** Leaving for Google, after the dialog, or Try again. */
	leaving: boolean;
	/** The dialog that confirms the type, open. */
	confirming: boolean;
	/** Continue with Google, which opens the dialog. */
	onGoogle(): void;
	/** Goes to Google, or creates the account; false or a throw is a failure, which the dialog tells. */
	onCreate(): Promise<boolean>;
	/** Closes the dialog, keeping what was typed. */
	onCancel(): void;
}) {
	const t = useTranslations("auth.signUp");
	return (
		<AuthCard
			title={t("title")}
			description={description}
			foot={<SignInInstead href={routeBack("signIn", back)} />}
		>
			<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-3">
				<TypeField type={form.state.type} onChange={(type) => form.set("type", type)} />
				<GoogleButton busy={leaving} onClick={onGoogle} />
				<Or />
				<EmailField
					value={form.state.email}
					error={form.errors.email}
					marked={taken}
					focused={focused}
					onChange={(email) => form.set("email", email)}
				/>
				<PasswordField form={form} />
				<Button type="submit" track="sign-up" className="w-full">
					{t("submit")}
				</Button>
			</form>
			<ConfirmDialog
				open={confirming}
				title={t(`confirm.${form.state.type}`)}
				description={t("confirm.about")}
				action={t("confirm.action")}
				track="create-account"
				failed={t("errors.failed")}
				onConfirm={onCreate}
				onClose={onCancel}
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

/**
 * The account's type, and what that account is for under it: sign-up's, and the question after
 * Google (type.tsx).
 */
export function TypeField({
	type,
	onChange,
}: {
	/** The type picked. */
	type: SignUpType;
	/** Told the type picked. */
	onChange(type: SignUpType): void;
}) {
	const t = useTranslations("auth.signUp");
	/** The switch's two segments, companies first. */
	const types = useTypes();
	return (
		<div className="flex flex-col gap-1.5">
			<Segmented
				segments={types}
				value={type}
				label={t("type")}
				track="account-type"
				onChange={onChange}
			/>
			<p className="text-menu text-tertiary">{t(`about.${type}`)}</p>
		</div>
	);
}

/**
 * The password, with nothing under it until a submit finds it short or too long; then its error,
 * which goes as soon as the password is typed right, as every field's does.
 */
function PasswordField({
	form,
}: {
	/** The form the field reads and writes. */
	form: SignUpFormState;
}) {
	const t = useTranslations("auth");
	/** The password's error, as its message in the page's language. */
	const message = useFieldError();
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
function SignInInstead({
	href,
}: {
	/** Sign-in's address, with the way back. */
	href: string;
}) {
	const t = useTranslations("auth.signUp");
	return (
		<AuthFoot text={t("haveAccount")}>
			<AuthLink href={href} track="sign-in-instead">
				{t("signIn")}
			</AuthLink>
		</AuthFoot>
	);
}
