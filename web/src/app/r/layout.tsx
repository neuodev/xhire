import { safeAsync, type UserId } from "@xhire/common";
import type { ReactNode } from "react";

import { inManagement } from "@/auth/management";
import { requireRecruiter } from "@/auth/recruiter";
import { AgentBar, AgentDock } from "@/components/agent/dock";
import { Shell } from "@/components/shell";
import { RecruiterSidebar } from "@/components/sidebar";

/**
 * The recruiter's side: their organization's jobs and settings, beside their sidebar, which shows
 * a member of management the way to /admin too, and the bar under the page their agent is opened
 * from.
 */
export default async function RecruiterLayout({ children }: { children: ReactNode }) {
	/** The recruiter, who must be one to see this side (see requireRecruiter). */
	const recruiter = await requireRecruiter();

	/** Whether they are in management too, which shows them the way to /admin. */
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
 * Whether the sidebar shows the way to /admin. Not knowing (MANAGEMENT_ORG_ID unset, Clerk
 * failing) hides it rather than breaking the recruiter's side; /admin checks again on its own.
 *   a member of management → true;  any other recruiter, or Clerk down → false
 */
async function showsAdmin(userId: UserId): Promise<boolean> {
	const member = await safeAsync(() => inManagement(userId));
	if (member.errored()) return false;
	return member.unwrap();
}
