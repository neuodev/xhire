"use client";

import { route } from "@xhire/common";
import type { AgentSession } from "@xhire/db/schemas";
import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";

/**
 * The recruiter's latest sessions with the agent, the one with the latest message first: each
 * row its title (its first message, until the agent names it) and how long ago it last moved,
 * linking to it. Nothing before the first.
 */
export function History({ sessions }: { sessions: AgentSession[] }) {
	const t = useTranslations("agent");
	if (sessions.length === 0) return null;
	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-label-sm text-mute">{t("recent")}</h2>
			<ul className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
				{sessions.map((session) => (
					<SessionRow key={session.id} session={session} />
				))}
			</ul>
		</section>
	);
}

function SessionRow({ session }: { session: AgentSession }) {
	const t = useTranslations("agent");
	const format = useFormatter();
	const now = useNow();
	return (
		<li className="border-b border-hairline last:border-b-0">
			<Link
				href={route("rAgentSession", { id: session.id })}
				data-track="open-agent-session"
				className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-hairline-soft"
			>
				<MessageSquare className="size-4 shrink-0 text-mute" aria-hidden />
				<span dir="auto" className="min-w-0 flex-1 truncate text-body-md text-ink">
					{titleOf(session, t("untitled"))}
				</span>
				<time
					dateTime={new Date(session.updatedAt).toISOString()}
					className="shrink-0 text-body-sm text-mute"
				>
					{format.relativeTime(session.updatedAt, now)}
				</time>
			</Link>
		</li>
	);
}

/** The session's title, or what a session not named yet is called. */
export function titleOf(session: AgentSession, untitled: string): string {
	if (session.title === null) return untitled;
	return session.title;
}
