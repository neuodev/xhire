import { SignUpTypeSchema } from "@xhire/db/schemas";
import { redirect } from "next/navigation";

import { findPageType, findReturn, readBack } from "@/auth/back";
import { auth } from "@/auth/session";
import { confirmEmail, signUp } from "@/auth/signup";
import { readGoogleNotice } from "@/components/auth/schema";
import { SignUp } from "@/components/auth/signup";

/**
 * Creating an account, for companies and candidates alike: the form asks which. It opens on the
 * side of the page they came from (?redirectUrl=<path>), and they come back to that page once
 * onboarded, when it is their side's; anyone already signed in goes straight there. Google's
 * return (auth/google.ts) adds what it came to (?google=) and the side it was for (?type=).
 *   /sign-up?redirectUrl=/c/jobs/so6qEt0 → For candidates; onboarding, then /c/jobs/so6qEt0
 *   /sign-up                             → For companies; onboarding, then /r/jobs
 */
export default async function SignUpPage({
	searchParams,
}: {
	searchParams: Promise<{
		redirectUrl?: string | string[];
		type?: string | string[];
		google?: string | string[];
	}>;
}) {
	const query = await searchParams;
	const back = readBack(query.redirectUrl);
	const picked = SignUpTypeSchema.safeParse(query.type);
	const type = picked.success ? picked.data : (findPageType(back) ?? "recruiter");
	const signedIn = await auth();
	if (signedIn !== null) redirect(findReturn({ type, back }));

	return (
		<SignUp
			type={type}
			back={back}
			google={readGoogleNotice(query.google)}
			signUp={signUp}
			confirmEmail={confirmEmail}
		/>
	);
}
