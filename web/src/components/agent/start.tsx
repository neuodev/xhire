"use client";

import { route, type SessionId } from "@xhire/common";
import type { AgentSession, Page } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Conversation } from "@/components/agent/conversation";
import { History } from "@/components/agent/history";

/**
 * A new session with the agent, under the id the page made for it: `welcome` (a greeting, the
 * history) until the first message, which starts the session and moves the address to the
 * session's own page, without leaving this one, so the conversation carries on where it is.
 */
export function NewSession({ sessionId, welcome }: { sessionId: SessionId; welcome: ReactNode }) {
	return (
		<Conversation
			sessionId={sessionId}
			initial={null}
			jobId={null}
			onStart={showSession}
			empty={welcome}
		/>
	);
}

/**
 * What a new session shows before its first message: what the agent does, then the history, from
 * its first page (`first`).
 */
export function Welcome({ first }: { first: Page<AgentSession> }) {
	const t = useTranslations("agent");
	return (
		<div className="flex flex-col gap-10 py-12">
			<header className="flex flex-col gap-2">
				<h1 className="text-heading-lg text-ink">{t("heading")}</h1>
				<p className="text-body-lg text-body">{t("intro")}</p>
			</header>
			<History first={first} />
		</div>
	);
}

/** Puts the session's own address in the location bar; Next keeps its router in step. */
function showSession(sessionId: SessionId): void {
	window.history.replaceState(null, "", route("rAgentSession", { id: sessionId }));
}
