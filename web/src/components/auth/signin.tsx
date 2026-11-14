"use client";

import { safe } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { routeBack } from "@/auth/back";
import { AuthCard, AuthFoot, AuthLink } from "@/components/auth/card";
import { CodeForm } from "@/components/auth/code";
import { useFieldError } from "@/components/auth/errors";
import { PasswordInput } from "@/components/auth/password";
import {
	type ConfirmResult,
	type SignInForm,
	type SignInResult,
	SignInSchema,
	type SignUpResult,
} from "@/components/auth/schema";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { useForm } from "@/hooks/form";

/** The sign-in action, as the page hands it down: the form, and the page they came from. */
type SignInAction = (input: SignInForm & { back: string | null }) => Promise<SignInResult>;

/** What the card draws from the form, as useForm gives it. */
export type SignInFormState = Pick<
	ReturnType<typeof useForm<typeof SignInSchema>>,
	"state" | "errors" | "submitting" | "set" | "handleSubmit"
>;

/**
 * Signing in: the email and password, then on to the page they asked for. An account whose email
 * was never verified goes to sign-up's code screen instead, whose pencil comes back here with
 * everything kept. The actions come from the page (auth/signin.ts, auth/signup.ts), so stories can
 * stand in for them.
 */
export function SignIn({
	back,
	signIn,
	confirmEmail,
}: {
	/** The page they came from (auth/back.ts), which they return to; null for none. */
	back: string | null;
	signIn: SignInAction;
	confirmEmail(input: { code: string; back: string | null }): Promise<ConfirmResult>;
}) {
	const [account, setAccount] = useState<SignInForm>({ email: "", password: "" });
	const [step, setStep] = useState<"account" | "code">("account");

	/** The email was never verified: a code is on its way to it. */
	function unverified(values: SignInForm) {
		setAccount(values);
		setStep("code");
	}

	/** Signing in again sends a new code, while the email is still unverified. */
	async function resend(): Promise<SignUpResult> {
		const result = await signIn({ ...account, back });
		if (result.status === "unverified") return result.sent;
		if (result.status === "limited") return "limited";
		throw new Error(`Signing in again came to ${result.status}`);
	}

	if (step === "code") {
		return (
			<CodeForm
				email={account.email}
				confirm={(code) => confirmEmail({ code, back })}
				resend={resend}
				onBack={() => setStep("account")}
			/>
		);
	}
	return <Account defaults={account} back={back} signIn={signIn} onUnverified={unverified} />;
}

/**
 * The email and password's form: signs in, and tells the card what to show. Nothing under a field
 * until a submit finds it wrong; then its error, checked again as it is typed. The server's answers
 * are toasts; a wrong email or password also marks both fields, until either changes.
 */
function Account({
	defaults,
	back,
	signIn,
	onUnverified,
}: {
	defaults: SignInForm;
	back: string | null;
	signIn: SignInAction;
	onUnverified(values: SignInForm): void;
}) {
	const t = useTranslations("auth");
	const router = useRouter();
	/** The email and password the server turned down. */
	const [wrong, setWrong] = useState<SignInForm | null>(null);
	const form = useForm({ schema: SignInSchema, defaults, onSubmit: submit });
	const marked = wrong?.email === form.state.email && wrong.password === form.state.password;

	/** Signs in and goes on, busy until the next page shows; anything else is a toast. */
	async function submit(values: SignInForm) {
		const sent = await safe(signIn({ ...values, back }));
		if (sent.errored()) return void toast.error(t("signIn.errors.failed"));
		const result = sent.unwrap();
		if (result.status === "unverified") return onUnverified(values);
		if (result.status === "limited") return void toast.error(t("limited"));
		if (result.status === "signed-in") {
			track("signed-in", {});
			return router.replace(result.next);
		}
		setWrong(values);
		toast.error(t("signIn.errors.wrong"));
	}

	return <SignInCard form={form} marked={marked} back={back} />;
}

/**
 * The email and password's card, drawn from the form it is handed, so a story can draw each state
 * as it is: its values, each field's error, the fields marked, and the button busy.
 *
 *                Sign in
 *   ╭──────────────────────────────────────╮
 *   │ Email     [galal@xhire.net        ]  │
 *   │ Password  [••••••••••           👁]  │
 *   │ (              Sign in             ) │
 *   ╰──────────────────────────────────────╯
 *           No account? Create one
 */
export function SignInCard({
	form,
	marked,
	back,
}: {
	form: SignInFormState;
	/** Both fields marked, as the server turned them down. */
	marked: boolean;
	back: string | null;
}) {
	const t = useTranslations("auth");
	const message = useFieldError();
	return (
		<AuthCard title={t("signIn.title")} foot={<SignUpInstead href={routeBack("signUp", back)} />}>
			<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-3">
				<Field id="email" label={t("email")} error={message(form.errors.email)}>
					<Input
						id="email"
						type="email"
						autoComplete="email"
						autoFocus
						value={form.state.email}
						onChange={(event) => form.set("email", event.target.value)}
						placeholder={t("emailSample")}
						aria-invalid={form.errors.email !== undefined || marked}
					/>
				</Field>
				<Field id="password" label={t("password")} error={message(form.errors.password)}>
					<PasswordInput
						id="password"
						autoComplete="current-password"
						value={form.state.password}
						onChange={(event) => form.set("password", event.target.value)}
						aria-invalid={form.errors.password !== undefined || marked}
					/>
				</Field>
				<Button type="submit" track="sign-in" busy={form.submitting} className="w-full">
					{t("signIn.submit")}
				</Button>
			</form>
		</AuthCard>
	);
}

/** Under the card: the way to create an account for someone who has none. */
function SignUpInstead({ href }: { href: string }) {
	const t = useTranslations("auth.signIn");
	return (
		<AuthFoot text={t("noAccount")}>
			<AuthLink href={href} track="sign-up-instead">
				{t("signUp")}
			</AuthLink>
		</AuthFoot>
	);
}
