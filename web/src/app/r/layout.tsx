import type { ReactNode } from "react";

import { requireRecruiter } from "@/auth/recruiter";
import { Shell } from "@/components/shell";
import { RecruiterSidebar } from "@/components/sidebar";

/** The recruiter's side: their organization's jobs and settings, beside their sidebar. */
export default async function RecruiterLayout({ children }: { children: ReactNode }) {
	await requireRecruiter();
	return <Shell sidebar={<RecruiterSidebar />}>{children}</Shell>;
}
