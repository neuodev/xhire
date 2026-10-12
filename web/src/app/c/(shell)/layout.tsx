import type { ReactNode } from "react";

import { requireCandidate } from "@/auth/candidate";
import { Shell } from "@/components/shell";
import { CandidateSidebar } from "@/components/sidebar";

/**
 * The candidate's side: the jobs to apply for, their applications, profile and settings, beside
 * their sidebar. Onboarding sits outside this group, with no sidebar.
 */
export default async function CandidateLayout({ children }: { children: ReactNode }) {
	await requireCandidate();
	return <Shell sidebar={<CandidateSidebar />}>{children}</Shell>;
}
