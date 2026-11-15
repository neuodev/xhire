import { route } from "@xhire/common";
import { redirect } from "next/navigation";

import { findLanding, findPageType } from "@/auth/back";
import { readGoogleSignup } from "@/auth/google";
import { auth } from "@/auth/session";
import { signUpWithGoogle } from "@/auth/signup";
import { GoogleSignup } from "@/components/auth/type";

/**
 * The account's type, asked after Google when sign-in's email had no account (auth/google.ts),
 * opening on the side of the page they came from, else For companies. Past its 10 minutes, back
 * to sign-in, which says it expired; anyone signed in goes to their jobs.
 */
export default async function GoogleSignupPage() {
	const signedIn = await auth();
	if (signedIn !== null) redirect(findLanding({ type: signedIn.user.type, back: null }));
	const signup = await readGoogleSignup();
	if (signup === null) redirect(route("signIn", {}, { query: { google: "expired" } }));

	return (
		<GoogleSignup
			email={signup.email}
			type={findPageType(signup.back) ?? "recruiter"}
			back={signup.back}
			create={signUpWithGoogle}
		/>
	);
}
