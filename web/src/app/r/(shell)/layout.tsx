import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { readerInManagement } from "@/auth/management";
import { requireRecruiter } from "@/auth/recruiter";
import { AgentBar, AgentDock, AgentPanel } from "@/components/agent/dock";
import { Shell } from "@/components/shell";
import { RecruiterSidebar } from "@/components/sidebar";
import { AGENT_OPEN_COOKIE, isAgentOpen } from "@/panes/config";

/**
 * The recruiter's side: their organization's jobs and settings, beside their sidebar, which shows
 * our staff the way to /admin too; the agent's panel at the page's end, open or closed as they left
 * it (its cookie), and the bar under them it is opened from (or ⌘J).
 */
export default async function RecruiterLayout({ children }: { children: ReactNode }) {
	/** The recruiter, who must be one to see this side (see requireRecruiter). */
	await requireRecruiter();

	/** Whether they are staff too, which shows them the way to /admin; read with their session. */
	const admin = await readerInManagement();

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
