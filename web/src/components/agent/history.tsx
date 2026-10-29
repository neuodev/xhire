"use client";

import { route } from "@xhire/common";
import type { AgentSession, Page } from "@xhire/db/schemas";
import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";

import { titleOf } from "@/components/agent/title";
import { rowVariants } from "@/components/common/list";
import { MoreRows } from "@/components/common/more";
import { Skeleton } from "@/components/common/skeleton";
import { usePages } from "@/hooks/pages";
import { agentSessions } from "@/server/agent";

/**
 * The recruiter's sessions with the agent on its page, the one with the latest message first, as
 * Linear lists issues: a heading, then a 36px row each, its title (its first message, until the
 * agent names it) and how long ago it last moved, lit on hover, linking to it. Paged (usePages):
 * `first` is the first page, read on the server, and the next are read as the list's end scrolls
 * into view. Nothing before the first session.
 */
export function History({ first }: { first: Page<AgentSession> }) {
	const t = useTranslations("agent");
	const sessions = usePages({ load: agentSessions, first });
	if (sessions.items.length === 0) return null;
	return (
		<section className="flex flex-col gap-2">
			<h2 className="text-section text-ink">{t("recent")}</h2>
			<ul className="-mx-4 flex flex-col">
				{sessions.items.map((session) => (
					<SessionRow key={session.id} session={session} />
				))}
			</ul>
			<MoreRows pages={sessions}>
				<Skeleton className="h-9 w-full rounded-[8px]" />
				<Skeleton className="h-9 w-4/5 rounded-[8px]" />
			</MoreRows>
		</section>
	);
}

/**
 * A session's row: its icon, its title, then how long ago it last moved in grey at its end. The
 * list is pulled 16px out on both sides (-mx-4), so the rows' text lines up with the heading's
 * while their hover fill reaches past it, as Linear's rows do.
 */
function SessionRow({ session }: { session: AgentSession }) {
	const t = useTranslations("agent");
	const format = useFormatter();
	const now = useNow();
	return (
		<li>
			<Link
				href={route("rAgentSession", { id: session.id })}
				data-track="open-agent-session"
				className={rowVariants()}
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
