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
	/** The page's query: the way back, the side Google's return was for, and what it came to. */
	searchParams: Promise<{
		/** The page they came from: "/c/jobs/so6qEt0". */
		redirectUrl?: string | string[];
		/** The side Google's return was for: "candidate". */
		type?: string | string[];
		/** What Google's sign-up came to, when it signed no one in: "failed". */
		google?: string | string[];
	}>;
}) {
	const query = await searchParams;
	const back = readBack(query.redirectUrl);
	/**
	 * The side it opens on: the one Google's return names, else the page they came from's, else
	 * For companies: ?type=candidate → candidate; ?redirectUrl=/c/jobs → candidate; none → recruiter.
	 */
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
