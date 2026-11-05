import { route, SessionIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { Conversation } from "@/components/agent/conversation";
import { titleOf } from "@/components/agent/title";
import { Navbar } from "@/components/navbar";
import { readAgent } from "@/server/agent";

/**
 * One of the recruiter's sessions with the agent: the conversation so far, as D1 keeps it, and
 * kept up to date as the agent works; then the box to go on writing in. Another recruiter's
 * session, or none, is not found.
 */
export default async function AgentSessionPage({ params }: { params: Promise<{ id: string }> }) {
	const recruiter = await requireRecruiter();
	const t = await getTranslations("agent");
	const id = SessionIdSchema.safeParse((await params).id);
	if (!id.success) notFound();
	const session = await models.agents.session({ ...recruiter, id: id.data });
	if (session === null) notFound();
	const initial = await readAgent(session.id, 0);

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar
				crumbs={[
					{ label: t("title"), href: route("rAgent") },
					{ label: titleOf(session, t("untitled")) },
				]}
			/>
			<Conversation sessionId={session.id} initial={initial} jobId={null} />
		</div>
	);
}
