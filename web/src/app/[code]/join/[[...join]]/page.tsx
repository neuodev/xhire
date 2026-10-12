import { SignUp } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { route } from "@xhire/common";
import { JOB_CODE } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound, redirect } from "next/navigation";

import { CANDIDATE_METADATA } from "@/auth/metadata";

/**
 * A candidate's sign-up, from a job's public page: the account is created as a candidate, who
 * then makes their profile (onboarding) and comes back to the job. Signing in instead comes
 * straight back to the job. Someone already signed in, or a job that no longer takes
 * applications, goes straight back to the job.
 */
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
	const { code } = await params;
	if (!JOB_CODE.test(code)) notFound();

	const job = await models.jobs.getPublished(code);
	if (job === null) notFound();

	const posting = route("posting", { code });
	const { userId } = await auth();
	if (userId !== null || job.status === "closed") redirect(posting);

	return (
		<main className="flex min-h-dvh items-center justify-center p-6">
			<SignUp
				routing="path"
				path={route("join", { code })}
				unsafeMetadata={CANDIDATE_METADATA}
				forceRedirectUrl={route("cOnboarding", {}, { query: { job: code } })}
				signInUrl={route("signIn", {}, { query: { redirect_url: posting } })}
			/>
		</main>
	);
}
