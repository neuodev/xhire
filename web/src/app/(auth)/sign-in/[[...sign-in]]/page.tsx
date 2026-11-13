import { SignIn } from "@clerk/nextjs";

import { readBack, routeBack } from "@/auth/back";

/**
 * Signing in, for candidates and recruiters alike, then back to the page they asked for
 * (?redirectUrl=<path>), handed to Clerk as it reads only its own `redirect_url`. Its link to create
 * an account instead keeps that page too, so sign-up opens on its side and returns there:
 *   ?redirectUrl=/c/jobs → signed in, /c/jobs;  "Sign up" → /sign-up?redirectUrl=%2Fc%2Fjobs
 */
export default async function SignInPage({
	searchParams,
}: {
	searchParams: Promise<{ redirectUrl?: string | string[] }>;
}) {
	const back = readBack((await searchParams).redirectUrl);
	return <SignIn forceRedirectUrl={back} signUpUrl={routeBack("signUp", back)} />;
}
