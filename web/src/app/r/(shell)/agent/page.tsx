import { newSessionId } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { NewSession, Welcome } from "@/components/agent/start";
import { Navbar } from "@/components/navbar";
import { agentSessions } from "@/server/agent";

/**
 * The recruiter's agent: a new session, greeting them with what it can do above their sessions
 * (the first page of them, read here; the rest as they scroll), and the box to write in. Their
 * first message starts the session.
 */
export default async function AgentPage() {
	await requireRecruiter();
	const t = await getTranslations("agent");
	const first = await agentSessions(null);

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]} />
			<NewSession sessionId={newSessionId()} welcome={<Welcome first={first} />} />
		</div>
	);
}
