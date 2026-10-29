import { safeAsync, type UserId } from "@xhire/common";
import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { inManagement } from "@/auth/management";
import { requireRecruiter } from "@/auth/recruiter";
import { AgentBar, AgentDock, AgentPanel } from "@/components/agent/dock";
import { Shell } from "@/components/shell";
import { RecruiterSidebar } from "@/components/sidebar";
import { AGENT_OPEN_COOKIE, isAgentOpen } from "@/panes/config";

/**
 * The recruiter's side: their organization's jobs and settings, beside their sidebar, which shows
 * a member of management the way to /admin too; the agent's panel at the page's end, open or
 * closed as they left it (its cookie), and the bar under them it is opened from (or ⌘J).
 */
export default async function RecruiterLayout({ children }: { children: ReactNode }) {
	/** The recruiter, who must be one to see this side (see requireRecruiter). */
	const recruiter = await requireRecruiter();

	/** Whether they are in management too, which shows them the way to /admin. */
	const admin = await showsAdmin(recruiter.userId);

	/** Whether they left the agent's panel open, so the page comes back with it so. */
	const open = isAgentOpen((await cookies()).get(AGENT_OPEN_COOKIE)?.value);

	return (
		<AgentDock initialOpen={open}>
			<Shell sidebar={<RecruiterSidebar admin={admin} />} panel={<AgentPanel />} bar={<AgentBar />}>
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
