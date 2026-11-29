import { models } from "@xhire/db/worker";
import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { signOut } from "@/auth/actions";
import { readerInManagement } from "@/auth/management";
import { requireRecruiter } from "@/auth/recruiter";
import { AgentBar, AgentDock, AgentPanel } from "@/components/agent/dock";
import { Shell } from "@/components/shell";
import { RecruiterSidebar } from "@/components/sidebar";
import { AGENT_OPEN_COOKIE, isAgentOpen } from "@/panes/config";
import { acceptInvitation, declineInvitation, switchOrganization } from "@/server/organizations";
import { readAccount } from "@/server/people";

/**
 * The recruiter's side: their company's jobs and settings, beside their sidebar, headed by their
 * companies' switcher, which shows our staff the way to /admin too; the agent's panel at the page's
 * end, open or closed as they left it (its cookie), and the bar under them it is opened from (or ⌘J).
 */
export default async function RecruiterLayout({
	children,
}: {
	/** The recruiter's page open beside the sidebar. */
	children: ReactNode;
}) {
	/** The recruiter, who must be one to see this side (see requireRecruiter). */
	const recruiter = await requireRecruiter();

	/**
	 * Their companies and the invitations waiting for them, for the switcher; whether they are
	 * staff too, which shows them the way to /admin; and who they are, for their account at the
	 * sidebar's foot. The last two are read with their session.
	 */
	const [companies, invitations, staff, person] = await Promise.all([
		models.members.listForUser(recruiter.userId),
		models.invitations.listForUser(recruiter.userId),
		readerInManagement(),
		readAccount(),
	]);

	/** The company this browser works in, which requireRecruiter found them a member of. */
	const current = companies.find((company) => company.orgId === recruiter.orgId);
	if (current === undefined) throw new Error("The session's company is not among the recruiter's");

	/** Whether they left the agent's panel open, so the page comes back with it so. */
	const open = isAgentOpen((await cookies()).get(AGENT_OPEN_COOKIE)?.value);

	return (
		<AgentDock initialOpen={open}>
			<Shell
				sidebar={
					<RecruiterSidebar
						staff={staff}
						account={{ person, signOut }}
						companies={companies}
						current={current}
						invitations={invitations}
						switchOrganization={switchOrganization}
						acceptInvitation={acceptInvitation}
						declineInvitation={declineInvitation}
					/>
				}
				panel={<AgentPanel />}
				bar={<AgentBar />}
			>
				{children}
			</Shell>
		</AgentDock>
	);
}
