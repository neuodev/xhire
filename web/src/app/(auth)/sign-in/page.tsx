import { redirect } from "next/navigation";

import { findLanding, readBack } from "@/auth/back";
import { askReset, confirmReset } from "@/auth/reset";
import { auth } from "@/auth/session";
import { signIn } from "@/auth/signin";
import { confirmEmail } from "@/auth/signup";
import { SignIn } from "@/components/auth/signin";

/**
 * Signing in, for candidates and recruiters alike, then back to the page they asked for
 * (?redirectUrl=<path>, auth/back.ts); anyone already signed in goes straight there.
 *   /sign-in?redirectUrl=/c/jobs/so6qEt0 → signed in, /c/jobs/so6qEt0
 */
export default async function SignInPage({
	searchParams,
}: {
	searchParams: Promise<{ redirectUrl?: string | string[] }>;
}) {
	const back = readBack((await searchParams).redirectUrl);
	const signedIn = await auth();
	if (signedIn !== null) redirect(findLanding({ type: signedIn.user.type, back }));

	return (
		<SignIn
			back={back}
			signIn={signIn}
			confirmEmail={confirmEmail}
			reset={{ ask: askReset, confirm: confirmReset }}
		/>
	);
}
