import { redirect } from "next/navigation";

import { findLanding, readBack } from "@/auth/back";
import { askReset, confirmReset } from "@/auth/reset";
import { auth } from "@/auth/session";
import { confirmLogin, signIn } from "@/auth/signin";
import { confirmEmail } from "@/auth/signup";
import { readGoogleNotice } from "@/components/auth/schema";
import { SignIn } from "@/components/auth/signin";

/**
 * Signing in, for candidates and recruiters alike, then back to the page they asked for
 * (?redirectUrl=<path>, auth/back.ts); anyone already signed in goes straight there. ?google= is
 * what Google's sign-in came to, when it signed no one in (auth/google.ts).
 *   /sign-in?redirectUrl=/c/jobs/so6qEt0 → signed in, /c/jobs/so6qEt0
 */
export default async function SignInPage({
	searchParams,
}: {
	/** The page's query: the way back (?redirectUrl=/c/jobs), and what Google came to (?google=). */
	searchParams: Promise<{ redirectUrl?: string | string[]; google?: string | string[] }>;
}) {
	const query = await searchParams;
	const back = readBack(query.redirectUrl);
	/** Anyone signed in already goes straight to where they asked, or their landing. */
	const signedIn = await auth();
	if (signedIn !== null) redirect(findLanding({ type: signedIn.user.type, back }));

	return (
		<SignIn
			back={back}
			google={readGoogleNotice(query.google)}
			signIn={signIn}
			confirmEmail={confirmEmail}
			confirmLogin={confirmLogin}
			reset={{ ask: askReset, confirm: confirmReset }}
		/>
	);
}
