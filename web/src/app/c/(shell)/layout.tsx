import type { ReactNode } from "react";

import { Shell } from "@/components/shell";
import { CandidateSidebar } from "@/components/sidebar";

/**
 * The candidate's side: the jobs to apply for, their applications, profile and settings, beside
 * their sidebar. Onboarding sits outside this group, with no sidebar.
 *
 * It checks no one: each page does (requireCandidate), under its loading skeleton. A layout's
 * check would run above the skeleton, so arriving from outside the group (a job's page, to the
 * application just sent) would wait on it with nothing on screen.
 */
export default function CandidateLayout({ children }: { children: ReactNode }) {
	return <Shell sidebar={<CandidateSidebar />}>{children}</Shell>;
}
