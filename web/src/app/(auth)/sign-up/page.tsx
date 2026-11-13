import { redirect } from "next/navigation";

import { findPageType, findReturn, readBack } from "@/auth/back";
import { auth } from "@/auth/session";
import { confirmEmail, signUp } from "@/auth/signup";
import { SignUp } from "@/components/auth/signup";

/**
 * Creating an account, for companies and candidates alike: the form asks which. It opens on the
 * side of the page they came from (?redirectUrl=<path>), and they come back to that page once
 * onboarded, when it is their side's; anyone already signed in goes straight there.
 *   /sign-up?redirectUrl=/c/jobs/so6qEt0 → For candidates; onboarding, then /c/jobs/so6qEt0
 *   /sign-up                             → For companies; onboarding, then /r/jobs
 */
export default async function SignUpPage({
	searchParams,
}: {
	searchParams: Promise<{ redirectUrl?: string | string[] }>;
}) {
	const back = readBack((await searchParams).redirectUrl);
	const type = findPageType(back) ?? "recruiter";
	const signedIn = await auth();
	if (signedIn !== null) redirect(findReturn({ type, back }));

	return <SignUp type={type} back={back} signUp={signUp} confirmEmail={confirmEmail} />;
}
