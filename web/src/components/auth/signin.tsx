"use client";

import { safe } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { routeBack } from "@/auth/back";
import { AuthButton, AuthCard, AuthFoot, AuthLink } from "@/components/auth/card";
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
import { ForgotPassword, type ResetActions } from "@/components/auth/reset";
import {
	type ConfirmAction,
	type ConfirmResult,
	type GoogleNotice,
	type SignInCodePurpose,
	type SignInForm,
	type SignInResult,
	SignInSchema,
	type SignUpResult,
} from "@/components/auth/schema";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { useForm } from "@/hooks/form";

/** Signing in (SignIn): its form, the emailed code it may need, and the reset it leads to. */

/** The sign-in action, as the page hands it down: the form, and the page they came from. */
type SignInAction = (input: SignInForm & { back: string | null }) => Promise<SignInResult>;

/** What the card draws from the form, as useForm gives it. */
export type SignInFormState = Pick<
	ReturnType<typeof useForm<typeof SignInSchema>>,
	"state" | "errors" | "submitting" | "set" | "handleSubmit"
>;

/** Where signing in is: the form, an emailed code, or the reset. */
type Step = "account" | SignInCodePurpose | "reset";

/**
 * Signing in: with Google, or the email and password, then on to the page they asked for. An
 * account whose email was never verified, or on a browser it never confirmed, goes to the emailed
 * code's screen instead, whose pencil comes back here with everything kept; Forgot password? goes
 * to the reset, the email typed kept. The actions come from the page (auth/signin.ts,
 * auth/signup.ts, auth/reset.ts), so stories can stand in for them.
 */
export function SignIn({
	back,
	google,
	signIn,
	confirmEmail,
	confirmLogin,
	reset,
}: {
	/** The page they came from (auth/back.ts), which they return to; null for none. */
	back: string | null;
	/** What Google's return came to, when it signed no one in (?google=). */
	google: GoogleNotice | null;
	/** Signs in with the email and password (auth/signin.ts). */
	signIn: SignInAction;
	/** Checks the code verifying the email (auth/signup.ts). */
	confirmEmail: ConfirmAction;
	/** Checks the code confirming a new browser (auth/signin.ts). */
	confirmLogin: ConfirmAction;
	/** The reset's actions (auth/reset.ts). */
	reset: ResetActions;
}) {
	/** The email and password typed, kept while a code's screen or the reset is open. */
	const [account, setAccount] = useState<SignInForm>({ email: "", password: "" });
	/** Where signing in is. */
	const [step, setStep] = useState<Step>("account");
	/** Leaving for Google, and coming back. */
	const trip = useLeaveForGoogle();
	/** Leaves for Google to sign in, no type picked, with the way back. */
	const goToGoogle = () => trip.leave(routeGoogle({ type: null, back }));
	useGoogleToast({ notice: google, retry: goToGoogle });

	/** Moves to `next`, keeping what was typed for coming back. */
	function goTo(values: SignInForm, next: Exclude<Step, "account">) {
		setAccount(values);
		setStep(next);
	}

	/** Signing in again sends a new code, while the email is unverified or the browser new. */
	async function resend(): Promise<SignUpResult> {
		const result = await signIn({ ...account, back });
		/** A code again, or the tries or the hour's codes taken; anything else can't follow a code. */
		if (result.status === "code") return result.sent;
		if (result.status === "limited" || result.status === "capped") return result.status;
		throw new Error(`Signing in again came to ${result.status}`);
	}

	/** Checks the code; the right one for a new browser signed them in. */
	async function confirm(code: string): Promise<ConfirmResult> {
		if (step === "verify-email") return confirmEmail({ code, back });
		const result = await confirmLogin({ code, back });
		if (result.status === "accepted") track("signed-in", {});
		return result;
	}

	/** The step's screen: a code's, the reset, or the form. */
	if (step === "verify-email" || step === "login") {
		return (
			<CodeForm
				purpose={step}
				email={account.email}
				confirm={confirm}
				resend={resend}
				onBack={() => setStep("account")}
			/>
		);
	}
	if (step === "reset") {
		return (
			<ForgotPassword
				email={account.email}
				back={back}
				reset={reset}
				onSignIn={() => setStep("account")}
			/>
		);
	}
	return (
		<Account
			defaults={account}
			back={back}
			leaving={trip.leaving}
			onGoogle={goToGoogle}
			signIn={signIn}
			onCode={goTo}
			onForgot={(values) => goTo(values, "reset")}
		/>
	);
}

/**
 * The email and password's form: signs in, and tells the card what to show. Nothing under a field
 * until a submit finds it wrong; then its error, checked again as it is typed. The server's answers
 * are toasts; a wrong email or password also marks both fields, until either changes.
 */
function Account({
	defaults,
	back,
	leaving,
	onGoogle,
	signIn,
	onCode,
	onForgot,
}: {
	/** The email and password to start with, as typed before a code's screen or the reset. */
	defaults: SignInForm;
	/** The page they came from; null for none. */
	back: string | null;
	/** Whether the browser is on its way to Google. */
	leaving: boolean;
	/** Leaves for Google. */
	onGoogle(): void;
	/** Signs in with the email and password. */
	signIn: SignInAction;
	/** A code was emailed for `purpose`; its screen comes next. */
	onCode(values: SignInForm, purpose: SignInCodePurpose): void;
	/** On to the reset, with what was typed. */
	onForgot(values: SignInForm): void;
}) {
	const t = useTranslations("auth");
	const router = useRouter();
	/** The email and password the server turned down. */
	const [wrong, setWrong] = useState<SignInForm | null>(null);
	/** The form: signs in once its values read right. */
	const form = useForm({ schema: SignInSchema, defaults, onSubmit: submit });
	/** Whether both fields stay red: they still hold what the server turned down. */
	const marked = wrong?.email === form.state.email && wrong.password === form.state.password;

	/**
	 * Signs in and goes on, busy until the next page shows; anything else is a toast. A code sent
	 * under a minute ago goes on to its screen too, saying so, as that code works here.
	 */
	async function submit(values: SignInForm) {
		const sent = await safe(signIn({ ...values, back }));
		if (sent.errored()) return void toast.error(t("signIn.errors.failed"));
		/** The server's answer: a code's screen, a toast, signed in, or else wrong. */
		const result = sent.unwrap();
		if (result.status === "code" && result.sent === "waiting") toast(t("code.waiting"));
		if (result.status === "code") return onCode(values, result.purpose);
		if (result.status === "limited") return void toast.error(t("limited"));
		if (result.status === "capped") return void toast.error(t("code.capped"));
		if (result.status === "signed-in") {
			track("signed-in", {});
			return router.replace(result.next);
		}
		/** Wrong: both fields red until either changes. */
		setWrong(values);
		toast.error(t("signIn.errors.wrong"));
	}

	return (
		<SignInCard
			form={form}
			marked={marked}
			back={back}
			leaving={leaving}
			onGoogle={onGoogle}
			onForgot={() => onForgot(form.state)}
		/>
	);
}

/**
 * The sign-in card, drawn from the form it is handed, so a story can draw each state as it is: its
 * values, each field's error, the fields marked, and either button busy.
 *
 *                Sign in
 *   ╭──────────────────────────────────────╮
 *   │ (     G  Continue with Google      ) │
 *   │ ──────────────── or ──────────────── │
 *   │ Email                                │
 *   │ [galal@xhire.net                  ]  │
 *   │ Password            Forgot password? │
 *   │ [••••••••••                     👁]  │
 *   │ (              Sign in             ) │
 *   ╰──────────────────────────────────────╯
 *           No account? Create one
 */
export function SignInCard({
	form,
	marked,
	back,
	leaving,
	onGoogle,
	onForgot,
}: {
	/** The form the card draws. */
	form: SignInFormState;
	/** Both fields marked, as the server turned them down. */
	marked: boolean;
	/** The page they came from, kept on the link to sign-up; null for none. */
	back: string | null;
	/** Leaving for Google, after Continue with Google. */
	leaving: boolean;
	/** Leaves for Google. */
	onGoogle(): void;
	/** On to the reset. */
	onForgot(): void;
}) {
	const t = useTranslations("auth");
	/** A field's error, as its message in the page's language. */
	const message = useFieldError();
	/** Forgot password?, at the end of the password's label row. */
	const forgot = (
		<AuthButton place="label" track="forgot-password" onClick={onForgot}>
			{t("reset.forgot")}
		</AuthButton>
	);
	return (
		<AuthCard title={t("signIn.title")} foot={<SignUpInstead href={routeBack("signUp", back)} />}>
			<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-3">
				<GoogleButton busy={leaving} onClick={onGoogle} />
				<Or />
				<EmailField
					value={form.state.email}
					error={form.errors.email}
					marked={marked}
					focused
					onChange={(email) => form.set("email", email)}
				/>
				<Field
					id="password"
					label={t("password")}
					hint={forgot}
					error={message(form.errors.password)}
				>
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
function SignUpInstead({
	href,
}: {
	/** Sign-up's address, with the way back. */
	href: string;
}) {
	const t = useTranslations("auth.signIn");
	return (
		<AuthFoot text={t("noAccount")}>
			<AuthLink href={href} track="sign-up-instead">
				{t("signUp")}
			</AuthLink>
		</AuthFoot>
	);
}
