"use client";

import { matchRoute, route, safePromise } from "@xhire/common";
import { Maximize2, MousePointer2, Plus, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, use, useEffect, useState } from "react";

import { jobsIn } from "@/components/agent/calls";
import { Conversation } from "@/components/agent/conversation";
import { Button, ButtonLink } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";
import { useLatest } from "@/hooks/latest";
import { type AgentRead, latestAgentSession } from "@/server/agent";

/**
 * Where the agent is reached from on every recruiter page, as Linear places its own: an "Agent"
 * button in the bar under the page opens and closes the agent's card, floating over the page's
 * bottom corner. The card carries on the recruiter's latest session (a new one before their
 * first) and starts a new one on request; closing it only hides it, so its session carries on
 * across pages. A job's page names its job (useDockedJob), which every message carries, and hears
 * when the agent saved it (useAgentSaves). The agent's own pages (/r/agent) are the conversation
 * already, so they show neither the button nor the card.
 */

/** The session the card holds: what D1 had of it as the card took it, and whether it started. */
type Docked = { id: string; initial: AgentRead | null; started: boolean };

/** Hears of the jobs the agent's saves touched, by id. */
type SavesListener = (jobIds: Set<string>) => void;

type Dock = {
	/** Whether the card is open. */
	open: boolean;
	setOpen: (open: boolean) => void;
	/** The job the page shown is about; null on a page about no job. */
	jobId: string | null;
	setJobId: (jobId: string | null) => void;
	/** The card's session; null until the card first opens and finds it. */
	docked: Docked | null;
	setDocked: (docked: Docked) => void;
	/** The pages listening for the agent's saves. */
	listeners: Set<SavesListener>;
};

const DockContext = createContext<Dock | null>(null);

function useDock(): Dock {
	const dock = use(DockContext);
	if (dock === null) throw new Error("useDock must be used inside <AgentDock>");
	return dock;
}

/** Holds the agent's place for the pages under it, and its card over them. */
export function AgentDock({ children }: { children: ReactNode }) {
	const [open, setOpen] = useState(false);
	const [jobId, setJobId] = useState<string | null>(null);
	const [docked, setDocked] = useState<Docked | null>(null);
	const [listeners] = useState(() => new Set<SavesListener>());
	return (
		<DockContext value={{ open, setOpen, jobId, setJobId, docked, setDocked, listeners }}>
			{children}
			<FloatingAgent />
		</DockContext>
	);
}

/**
 * For a job's page: names its job to the agent while the page is shown, so every message carries
 * it, and opens the card with the page when `opens` (a draft, which the agent fills in). A new
 * job's page names none until its first save created the job.
 */
export function useDockedJob({ jobId, opens }: { jobId: string | null; opens: boolean }): void {
	const { setJobId, setOpen } = useDock();
	useEffect(() => {
		setJobId(jobId);
		if (opens) setOpen(true);
		return () => setJobId(null);
	}, [jobId, opens, setJobId, setOpen]);
}

/**
 * Calls `onSaved` with the job's id each time the agent saved something of it, e.g. to show it
 * again. Nothing while there is no job (a new job's page before its first save).
 */
export function useAgentSaves(jobId: string | null, onSaved: (jobId: string) => void): void {
	const { listeners } = useDock();
	const latest = useLatest(onSaved);
	useEffect(() => {
		const listener: SavesListener = (jobIds) => {
			if (jobId !== null && jobIds.has(jobId)) latest.current(jobId);
		};
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}, [listeners, jobId]);
}

/**
 * For a job's page rendered on the server (a published job, its applicants): names its job to
 * the agent while shown, and renders the page again when the agent saves the job (closes it).
 */
export function DockedJob({ jobId }: { jobId: string }) {
	const router = useRouter();
	useDockedJob({ jobId, opens: false });
	useAgentSaves(jobId, () => router.refresh());
	return null;
}

/** Whether the page shown is one of the agent's own, which is the conversation already. */
function useOnAgentPage(): boolean {
	const pathname = usePathname();
	return matchRoute("rAgent", pathname) || matchRoute("rAgentSession", pathname);
}

/** The bar under the page: the agent's button at its end. */
export function AgentBar() {
	return (
		<footer className="flex h-10 shrink-0 items-center justify-end px-2">
			<AgentButton />
		</footer>
	);
}

/** Opens the agent's card, or closes it when open; not on the agent's own pages. */
function AgentButton() {
	const t = useTranslations("agent");
	const { open, setOpen } = useDock();
	const onAgentPage = useOnAgentPage();
	if (onAgentPage) return null;
	return (
		<Button
			variant="ghost"
			track="toggle-agent"
			aria-pressed={open}
			onClick={() => setOpen(!open)}
			className="h-7 px-2 text-body-sm text-body hover:text-ink aria-pressed:text-ink"
		>
			<MousePointer2 className="size-3.5 rtl:-scale-x-100" aria-hidden />
			{t("title")}
		</Button>
	);
}

/**
 * The agent's card, as Linear floats its own: over the page's bottom corner, rounded and lifted.
 * Hidden, not removed, while closed, so its session goes on following the agent.
 */
function FloatingAgent() {
	const t = useTranslations("agent");
	const { open } = useDock();
	const onAgentPage = useOnAgentPage();
	const shown = open && !onAgentPage;
	useDockedSession(shown);
	return (
		<aside
			aria-label={t("title")}
			hidden={!shown}
			className="fixed end-6 bottom-14 z-40 flex h-[min(40rem,calc(100dvh-5rem))] w-[min(26rem,calc(100vw-3rem))] flex-col overflow-hidden rounded-lg border border-hairline bg-canvas-elevated shadow-float"
		>
			<CardHeader />
			<CardBody />
		</aside>
	);
}

/**
 * Finds the card's session the first time it is shown: the recruiter's latest, or a new one
 * before their first (or when the latest cannot be read).
 */
function useDockedSession(shown: boolean): void {
	const { docked, setDocked } = useDock();
	const waiting = shown && docked === null;
	useEffect(() => {
		if (!waiting) return;
		let cancelled = false;
		void safePromise(latestAgentSession()).then((latest) => {
			if (cancelled) return;
			const found = latest.succeeded() ? latest.unwrap() : null;
			if (found === null) setDocked(fresh());
			else setDocked({ id: found.id, initial: found.read, started: true });
		});
		return () => {
			cancelled = true;
		};
	}, [waiting, setDocked]);
}

/** A new session, which its first message starts. */
function fresh(): Docked {
	return { id: crypto.randomUUID(), initial: null, started: false };
}

/** The card's head: the agent's name, then its session's page, a new session, and close. */
function CardHeader() {
	const t = useTranslations("agent");
	return (
		<header className="flex h-12 shrink-0 items-center gap-2 border-b border-hairline ps-4 pe-2">
			<MousePointer2 className="size-4 shrink-0 text-ink rtl:-scale-x-100" aria-hidden />
			<h2 className="min-w-0 truncate text-label-sm text-ink">{t("title")}</h2>
			<span className="ms-auto flex shrink-0 items-center gap-1">
				<OpenPage />
				<NewSession />
				<Close />
			</span>
		</header>
	);
}

/** Opens the card's session on its own page, once it has started. */
function OpenPage() {
	const t = useTranslations("agent");
	const { docked } = useDock();
	if (docked === null || !docked.started) return null;
	return (
		<ButtonLink
			href={route("rAgentSession", { id: docked.id })}
			variant="ghost"
			size="icon"
			track="open-agent-page"
			aria-label={t("openPage")}
			title={t("openPage")}
		>
			<Maximize2 className="size-4" aria-hidden />
		</ButtonLink>
	);
}

/** Starts a new session in the card, once its own has started. */
function NewSession() {
	const t = useTranslations("agent");
	const { docked, setDocked } = useDock();
	if (docked === null || !docked.started) return null;
	return (
		<Button
			variant="ghost"
			size="icon"
			track="new-agent-session"
			aria-label={t("newSession")}
			title={t("newSession")}
			onClick={() => setDocked(fresh())}
		>
			<Plus className="size-4" aria-hidden />
		</Button>
	);
}

function Close() {
	const t = useTranslations("agent");
	const { setOpen } = useDock();
	return (
		<Button
			variant="ghost"
			size="icon"
			track="close-agent"
			aria-label={t("close")}
			title={t("close")}
			onClick={() => setOpen(false)}
		>
			<X className="size-4" aria-hidden />
		</Button>
	);
}

/**
 * The card's conversation, scrolling under its head, once its session is found; until then, its
 * shape. The page's job goes with every message, and the agent's saves to the pages listening.
 */
function CardBody() {
	const { docked, setDocked, jobId, listeners } = useDock();
	if (docked === null) return <CardLoading />;

	function tell(jobIds: Set<string>) {
		for (const listener of listeners) listener(jobIds);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
			<Conversation
				key={docked.id}
				sessionId={docked.id}
				initial={docked.initial}
				jobId={jobId}
				onStart={(id) => setDocked({ id, initial: null, started: true })}
				onSaved={(events) => tell(jobsIn(events))}
				empty={<CardWelcome />}
			/>
		</div>
	);
}

/** What a new session's card shows before its first message: what the agent does. */
function CardWelcome() {
	const t = useTranslations("agent");
	return <p className="py-6 text-body-md text-mute">{t("intro")}</p>;
}

/** The card's conversation while its session is found: a reply's lines, then a message. */
function CardLoading() {
	const t = useTranslations("agent");
	return (
		<div role="status" className="flex flex-1 flex-col gap-3 p-4">
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="h-4 w-3/4" />
			<Skeleton className="h-4 w-1/2" />
			<Skeleton className="h-10 w-2/3 self-end rounded-md" />
		</div>
	);
}
