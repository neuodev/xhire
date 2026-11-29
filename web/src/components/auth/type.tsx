"use client";

import { safe } from "@xhire/common";
import type { SignUpType } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { AuthButton, AuthCard } from "@/components/auth/card";
import { routeGoogle } from "@/components/auth/google";
import type { GoogleSignupResult } from "@/components/auth/schema";
import { TypeField } from "@/components/auth/signup";
import { Button } from "@/components/common/button";
import { ToastAction } from "@/components/common/toaster";

/** The account's type, asked after Google when sign-in's email has no account (GoogleSignup). */

/** The failure toast's id, so Try again replaces it rather than stacking another. */
const FAILED_TOAST_ID = "google-signup-failed";

/**
 * The one question after Google, when sign-in's email has no account yet: the account's type,
 * opening on `type`, then the account, and on to onboarding. Creating stays busy until the next
 * page shows; our failure is a toast whose Try again sends the same choice. The action comes from
 * the page (auth/signup.ts), so stories can stand in for it.
 */
export function GoogleSignup({
	email,
	type,
	back,
	create,
}: {
	/** The email Google gave, so they see who is being signed up. */
	email: string;
	/** The type it opens on: the side of the page they came from, else For companies. */
	type: SignUpType;
	/** The page they came from (auth/back.ts); null for none. */
	back: string | null;
	/** Makes the account Google signed in, as the type picked (auth/signup.ts). */
	create(input: { type: SignUpType }): Promise<GoogleSignupResult>;
}) {
	const t = useTranslations("auth.google");
	const router = useRouter();
	/** The type picked, opening on `type`. */
	const [picked, setPicked] = useState(type);
	/** Whether the account is being made, until the next page shows. */
	const [busy, setBusy] = useState(false);

	/** Makes the account and goes on; past its 10 minutes, back to sign-in, which says so. */
	async function submit() {
		toast.dismiss(FAILED_TOAST_ID);
		setBusy(true);
		const made = await safe(create({ type: picked }));
		if (made.errored()) return fail();
		/** Created or expired, on to the page it gives; only a new account is counted. */
		const result = made.unwrap();
		if (result.status === "created") track("signed-up", { type: picked });
		router.replace(result.next);
	}

	/** Our side failed: the button ready again, and the toast with Try again. */
	function fail() {
		setBusy(false);
		/** The toast's Try again, sending the same type. */
		const retryButton = (
			<ToastAction track="retry-google-signup" onClick={submit}>
				{t("retry")}
			</ToastAction>
		);
		toast.error(t("createFailed"), { id: FAILED_TOAST_ID, action: retryButton });
	}

	return (
		<GoogleSignupCard
			email={email}
			type={picked}
			busy={busy}
			onType={setPicked}
			onCreate={submit}
			onOtherAccount={() => window.location.assign(routeGoogle({ type: null, back }))}
		/>
	);
}

/**
 * The question's card, drawn from what it is handed, so a story can draw each state as it is: the
 * type picked, and the button busy.
 *
 *            Create an account
 *             galal@xhire.net
 *   ╭──────────────────────────────────────╮
 *   │ ( For companies )( For candidates )  │
 *   │ Post jobs and hire.                  │
 *   │ (      Create company account      ) │
 *   ╰──────────────────────────────────────╯
 *         Use another Google account
 */
export function GoogleSignupCard({
	email,
	type,
	busy,
	onType,
	onCreate,
	onOtherAccount,
}: {
	/** The email Google gave, under the title. */
	email: string;
	/** The type picked. */
	type: SignUpType;
	/** Making the account, until the next page shows. */
	busy: boolean;
	/** Told the type picked. */
	onType(type: SignUpType): void;
	/** Makes the account. */
	onCreate(): void;
	/** Back to Google's picker, for another account. */
	onOtherAccount(): void;
}) {
	const t = useTranslations("auth");
	/** Under the card: back to Google's picker. */
	const otherAccount = (
		<AuthButton place="foot" track="other-google-account" onClick={onOtherAccount}>
			{t("google.otherAccount")}
		</AuthButton>
	);
	return (
		<AuthCard title={t("signUp.title")} description={email} foot={otherAccount}>
			<div className="flex flex-col gap-3">
				<TypeField type={type} onChange={onType} />
				<Button track="create-google-account" busy={busy} onClick={onCreate} className="w-full">
					{t(`google.create.${type}`)}
				</Button>
			</div>
		</AuthCard>
	);
}
