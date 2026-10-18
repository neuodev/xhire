import { safeAsync, type UserId } from "@xhire/common";
import type { ReactNode } from "react";

import { isAdmin } from "@/auth/admin";
import { requireRecruiter } from "@/auth/recruiter";
import { AgentBar, AgentDock } from "@/components/agent/dock";
import { Shell } from "@/components/shell";
import { RecruiterSidebar } from "@/components/sidebar";

/**
 * The recruiter's side: their organization's jobs and settings, beside their sidebar, which shows
 * one of our admins the way to /admin too, and the bar under the page their agent is opened from.
 */
export default async function RecruiterLayout({ children }: { children: ReactNode }) {
	const recruiter = await requireRecruiter();
	const admin = await showsAdmin(recruiter.userId);
	return (
		<AgentDock>
			<Shell sidebar={<RecruiterSidebar admin={admin} />} bar={<AgentBar />}>
				{children}
			</Shell>
		</AgentDock>
	);
}

/**
 * Whether the sidebar shows the way to /admin. Not knowing (ADMIN_ORG_ID unset, Clerk failing)
 * hides it rather than breaking the recruiter's side; /admin checks again on its own.
 */
async function showsAdmin(userId: UserId): Promise<boolean> {
	const admin = await safeAsync(() => isAdmin(userId));
	if (admin.errored()) return false;
	return admin.unwrap();
}
