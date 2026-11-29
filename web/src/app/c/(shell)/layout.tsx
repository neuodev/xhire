import { type ReactNode, Suspense } from "react";

import { SidebarFoot } from "@/components/candidates/signup";
import { Shell } from "@/components/shell";
import { CandidateSidebar } from "@/components/sidebar";

/**
 * The candidate's side: the jobs to apply for, their applications, profile and settings, beside
 * their sidebar. Onboarding sits outside this group, with no sidebar. A signed-out visitor has the
 * same shape: the jobs and settings as they are, and a page of someone's own asking them to create
 * an account (SignUpPrompt); only a link to one application sends them to sign in.
 *
 * It checks no one: each page does (readCandidate, requireCandidate), under its loading skeleton. A
 * layout's check would run above the skeleton, so arriving from outside the group (a job's page, to the
 * application just sent) would wait on it with nothing on screen. The sidebar's foot, the account
 * or a visitor's ways in, loads beside the page for the same reason (Suspense).
 */
export default function CandidateLayout({
	children,
}: {
	/** The candidate's page open beside the sidebar. */
	children: ReactNode;
}) {
	/** The sidebar's foot, loading beside the page rather than holding it up. */
	const foot = (
		<Suspense>
			<SidebarFoot />
		</Suspense>
	);
	return <Shell sidebar={<CandidateSidebar foot={foot} />}>{children}</Shell>;
}
