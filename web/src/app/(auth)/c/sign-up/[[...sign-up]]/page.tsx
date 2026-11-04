import { SignUp } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { route } from "@xhire/common";
import { JOB_CODE } from "@xhire/db/schemas";
import { redirect } from "next/navigation";

import { CANDIDATE_METADATA } from "@/auth/metadata";

/**
 * A candidate's sign-up: the account is created as a candidate, who then makes their profile
 * (onboarding) and goes on to the job they came from (?job=<code>), or to the jobs. Signing in
 * instead goes to the same place, and so does anyone already signed in. /r/sign-up makes a recruiter.
 *   /c/sign-up?job=so6qEt0 → onboarding, then /c/jobs/so6qEt0
 *   /c/sign-up             → onboarding, then /c/jobs
 */
export default async function CandidateSignUpPage({
	searchParams,
}: {
	searchParams: Promise<{ job?: string | string[] }>;
}) {
	const code = readJobCode((await searchParams).job);
	const destination = findDestination(code);
	const { userId } = await auth();
	if (userId !== null) redirect(destination);

	return (
		<SignUp
			routing="path"
			path={route("cSignUp")}
			unsafeMetadata={CANDIDATE_METADATA}
			forceRedirectUrl={findOnboarding(code)}
			signInUrl={route("signIn", {}, { query: { redirect_url: destination } })}
		/>
	);
}

/** The job code in the query, when it is one; null otherwise. */
function readJobCode(value: string | string[] | undefined): string | null {
	if (typeof value !== "string" || !JOB_CODE.test(value)) return null;
	return value;
}

/** Where the candidate belongs once they have an account: the job they came from, or the jobs. */
function findDestination(code: string | null): string {
	if (code === null) return route("cJobs");
	return route("cJob", { code });
}

/** Onboarding, which sends them on to the job they came from, when they came from one. */
function findOnboarding(code: string | null): string {
	if (code === null) return route("cOnboarding");
	return route("cOnboarding", {}, { query: { job: code } });
}
