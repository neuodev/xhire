import { auth } from "@clerk/nextjs/server";
import { route } from "@xhire/common";
import { redirect } from "next/navigation";

import { isCandidate } from "@/auth/candidate";
import { JobPosting } from "@/components/postings/posting";
import { findPosting, signUpStep } from "@/server/postings";

/**
 * A published job's public page, at the short link its recruiter shares (xhire.net/<code>).
 * Anyone can open it, signed in or not; a signed-out visitor is invited to create their account
 * to apply, and a recruiter reads it alone. A signed-in candidate reads it on their side instead
 * (/c/jobs/<code>), beside their sidebar, where they apply.
 */
export default async function PostingPage({ params }: { params: Promise<{ code: string }> }) {
	const { code } = await params;
	const { userId } = await auth();
	if (userId !== null && (await isCandidate())) redirect(route("cJob", { code }));

	const posting = await findPosting(code);
	const step = userId === null ? signUpStep(posting) : null;
	return (
		<main className="flex min-h-dvh flex-col">
			<JobPosting posting={posting} step={step} />
		</main>
	);
}
