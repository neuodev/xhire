import { SignIn } from "@clerk/nextjs";
import { route } from "@xhire/common";

/** A page on the candidate's side, as a sign-in's way back names it, whole or by its path. */
const CANDIDATE_PAGE = /^(https?:\/\/[^/]+)?\/c\//;

/**
 * Signing in, for candidates and recruiters alike. Its link to create an account instead goes by
 * where they are coming back to, so a candidate who has none yet does not become a recruiter:
 *   ?redirect_url=/c/jobs  → /c/sign-up
 *   anything else          → /r/sign-up
 */
export default async function SignInPage({
	searchParams,
}: {
	searchParams: Promise<{ redirect_url?: string | string[] }>;
}) {
	const back = (await searchParams).redirect_url;
	return <SignIn signUpUrl={findSignUp(back)} />;
}

/** Where someone coming back to this page creates their account. */
function findSignUp(back: string | string[] | undefined): string {
	if (typeof back === "string" && CANDIDATE_PAGE.test(back)) return route("cSignUp");
	return route("rSignUp");
}
