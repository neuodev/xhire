"use client";

import { Combobox } from "@base-ui/react/combobox";
import { type SessionId, safePromise } from "@xhire/common";
import type { AgentSession } from "@xhire/db/schemas";
import { History } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";

import { byPeriod, type PeriodGroup } from "@/components/agent/periods";
import { titleOf } from "@/components/agent/title";
import { buttonVariants } from "@/components/common/button";
import { MoreRows } from "@/components/common/more";
import {
	MenuEmpty,
	MenuLoading,
	menuItem,
	menuList,
	menuPopup,
	SearchBox,
} from "@/components/common/select";
import { Skeleton } from "@/components/common/skeleton";
import { Spinner } from "@/components/common/spinner";
import { Tooltip } from "@/components/common/tooltip";
import { type Pages, type PagesStatus, usePages } from "@/hooks/pages";
import { type AgentRead, agentSessions, readAgent } from "@/server/agent";

/**
 * The agent panel's history, as Linear's agent lists its past chats: a button in the panel's head
 * opening a menu of the recruiter's sessions, searched by title and grouped by when each last
 * moved (Today, Yesterday, Previous 7 days, Older; periods.ts), each its title and how long ago.
 * The focus goes to its search, ↑ and ↓ move through the sessions, Enter opens the one
 * highlighted in the panel, Escape closes it (Base UI's Combobox). The panel's own session is
 * marked. Its list is read each time it opens, so a session started since is in it.
 *
 *   ╭ Search…                          ╮
 *   │ Today                            │
 *   │ Senior backend engineer    2m    │
 *   │ Yesterday                        │
 *   │ Budget for the design role  1d   │
 *   ╰──────────────────────────────────╯
 */

/** A session picked from the history, with what D1 keeps of it, for the panel to show. */
export type PickedSession = { id: SessionId; read: AgentRead };

/**
 * The history's button and menu. `current` is the panel's session, marked in the list (null
 * while it is a new one not started); `onPick` is told the session picked once it is read, while
 * the button spins. The list is paged (usePages): its first page is read each time the menu
 * opens, and the next as its end scrolls into view, or as ↓ reaches it. A search looks through
 * the pages read so far, reading the next while what matches is too short to reach the end.
 */
export function SessionHistory({
	current,
	onPick,
}: {
	current: string | null;
	onPick(session: PickedSession): void;
}) {
	const t = useTranslations("agent");
	const sessions = usePages({ load: agentSessions });
	const [reading, startReading] = useTransition();
	const now = useNow();
	const list = sessions.items;

	/** Reads the session picked, then hands it to the panel; another one than the panel's only. */
	function pick(session: AgentSession | null) {
		if (session === null || session.id === current) return;
		startReading(async () => {
			const read = await safePromise(readAgent(session.id, 0));
			if (!read.succeeded()) {
				toast.error(t("historyFailed"));
				return;
			}
			onPick({ id: session.id, read: read.unwrap() });
		});
	}

	return (
		<Combobox.Root
			items={byPeriod(list, now)}
			value={list.find((session) => session.id === current) ?? null}
			onValueChange={pick}
			onOpenChange={(open) => open && sessions.reload()}
			itemToStringLabel={(session: AgentSession) => titleOf(session, t("untitled"))}
			isItemEqualToValue={(item: AgentSession, chosen: AgentSession) => item.id === chosen.id}
		>
			<HistoryTrigger reading={reading} />
			<Combobox.Portal>
				<Combobox.Positioner align="end" sideOffset={4} className="z-50">
					<Combobox.Popup className={`${menuPopup} [--anchor-width:20rem]`}>
						<SearchBox show />
						<MenuLoading show={list.length === 0 && isReading(sessions.status)} />
						<Note sessions={sessions} />
						<MenuEmpty show={list.length > 0 && !sessions.more} />
						<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
							<Combobox.List className={menuList}>
								{(group: PeriodGroup) => <Period key={group.value} group={group} />}
							</Combobox.List>
							<NextSessions sessions={sessions} />
						</div>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

/**
 * The history's button, Linear's small 24px icon button as the panel head's others are, named
 * by its tooltip, filled while its menu is open; it spins while the session picked is read.
 */
function HistoryTrigger({ reading }: { reading: boolean }) {
	const t = useTranslations("agent");
	return (
		<Tooltip content={t("history")}>
			<Combobox.Trigger
				data-track="open-agent-history"
				aria-label={t("history")}
				aria-busy={reading}
				className={`${buttonVariants({ variant: "ghost", size: "icon-sm" })} data-popup-open:bg-hairline-soft data-popup-open:text-ink`}
			>
				<TriggerIcon reading={reading} />
			</Combobox.Trigger>
		</Tooltip>
	);
}

/** The button's 16px icon: the clock, or the spinner while the session picked is read. */
function TriggerIcon({ reading }: { reading: boolean }) {
	if (reading) return <Spinner className="size-4" />;
	return <History className="size-4" aria-hidden />;
}

/** Whether the list is on its way: being read, or not asked for yet as the menu opens. */
function isReading(status: PagesStatus): boolean {
	return status === "idle" || status === "loading";
}

/**
 * Why the menu lists nothing: its first page could not be read (opening it again tries again), or
 * every page is read and there is no session yet. Nothing while it lists some, or reads.
 */
function Note({ sessions }: { sessions: Pages<AgentSession> }) {
	const t = useTranslations("agent");
	if (sessions.items.length > 0 || isReading(sessions.status)) return null;
	if (sessions.status === "failed")
		return <p className="px-3.5 py-2 text-body-sm text-mute">{t("historyFailed")}</p>;
	return <p className="px-3.5 py-2 text-body-sm text-mute">{t("historyEmpty")}</p>;
}

/**
 * The end of the list, once a page is in it: two rows' shape while the next is to come, read as
 * they scroll into view (MoreRows), inset as the list's rows are.
 */
function NextSessions({ sessions }: { sessions: Pages<AgentSession> }) {
	if (sessions.items.length === 0) return null;
	return (
		<div className="px-1.5 pb-1.5">
			<MoreRows pages={sessions}>
				<Skeleton className="h-8 w-full" />
				<Skeleton className="h-8 w-4/5" />
			</MoreRows>
		</div>
	);
}

/** A period's sessions under its heading: Linear's 28px group label, grey, 12px. */
function Period({ group }: { group: PeriodGroup }) {
	const t = useTranslations("agent.periods");
	return (
		<Combobox.Group items={group.items}>
			<Combobox.GroupLabel className="flex h-7 items-center ps-2 text-body-sm text-mute">
				{t(group.value)}
			</Combobox.GroupLabel>
			<Combobox.Collection>
				{(session: AgentSession) => <SessionItem key={session.id} session={session} />}
			</Combobox.Collection>
		</Combobox.Group>
	);
}

/**
 * A session in the menu: its title, then how long ago it last moved in grey at the row's end;
 * the panel's own in the weight of a chosen row.
 */
function SessionItem({ session }: { session: AgentSession }) {
	const t = useTranslations("agent");
	const format = useFormatter();
	const now = useNow();
	return (
		<Combobox.Item
			value={session}
			className={`${menuItem({ columns: "trailing" })} data-selected:font-medium`}
		>
			<span dir="auto" className="truncate text-start">
				{titleOf(session, t("untitled"))}
			</span>
			<time dateTime={new Date(session.updatedAt).toISOString()} className="text-body-sm text-mute">
				{format.relativeTime(session.updatedAt, now)}
			</time>
		</Combobox.Item>
	);
}
