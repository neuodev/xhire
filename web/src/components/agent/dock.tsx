"use client";

import { matchRoute, route, safePromise } from "@xhire/common";
import { Maximize2, MousePointer2, Plus, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
	createContext,
	type Dispatch,
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
	type SetStateAction,
	use,
	useEffect,
	useRef,
	useState,
} from "react";

import { jobsIn } from "@/components/agent/calls";
import { Conversation } from "@/components/agent/conversation";
import { EmptyAgent } from "@/components/agent/empty";
import { SessionHistory } from "@/components/agent/sessions";
import { Button, ButtonLink } from "@/components/common/button";
import { ariaShortcut, isShortcut, type Keys, ShortcutHint } from "@/components/common/kbd";
import { ResizeHandle } from "@/components/common/resize";
import { Skeleton } from "@/components/common/skeleton";
import { Tooltip } from "@/components/common/tooltip";
import { useLatest } from "@/hooks/latest";
import { AGENT_OPEN_COOKIE, agentPanelState } from "@/panes/config";
import { keepCookie } from "@/panes/cookie";
import { type AgentRead, latestAgentSession } from "@/server/agent";

/**
 * Where the agent is reached from on every recruiter page, as Linear places its own: an "Agent"
 * button in the bar under the page, or ⌘J (Ctrl+J off a Mac) anywhere, opens and closes the
 * agent's panel at the page's end, beside it rather than over it (Shell's `panel`), its composer
 * focused to write in at once. The panel carries on the recruiter's latest session (a new one
 * before their first) and starts a new one on request, or with ⌘⇧O inside it; closing it only
 * hides it, so its session carries on across pages. A job's page names its job (useDockedJob),
 * which every message carries, and hears when the agent saved it (useAgentSaves). The agent's own
 * pages (/r/agent) are the conversation already, so they show neither the button nor the panel.
 */

/** Opens and closes the panel from anywhere: ⌘J (Ctrl+J off a Mac), as Linear's. */
const TOGGLE_KEYS: Keys = { letter: "j" };

/**
 * Starts a new conversation with the focus in the panel: ⌘⇧O (Ctrl+Shift+O off a Mac), as
 * ChatGPT's new chat. Not ⌘N, which the browser keeps for a new window and never hands the page.
 */
const NEW_SESSION_KEYS: Keys = { letter: "o", shift: true };

/** The session the panel holds: what D1 had of it as the panel took it, and whether it started. */
type Docked = { id: string; initial: AgentRead | null; started: boolean };

/** Hears of the jobs the agent's saves touched, by id. */
type SavesListener = (jobIds: Set<string>) => void;

/** What AgentDock holds for the pages under it and its panel. */
type Dock = {
	/** Whether the panel is open. */
	open: boolean;
	/** Opens or closes the panel, or flips it (a function of whether it is open). */
	setOpen: Dispatch<SetStateAction<boolean>>;
	/** The job the page shown is about; null on a page about no job. */
	jobId: string | null;
	/** Names the job the page shown is about, or none. */
	setJobId: (jobId: string | null) => void;
	/** The panel's session; null until the panel first opens and finds it. */
	docked: Docked | null;
	/** Puts another session in the panel: the one found, or a new one. */
	setDocked: (docked: Docked) => void;
	/** The pages listening for the agent's saves. */
	listeners: Set<SavesListener>;
};

/** The dock, for the pages and panel under AgentDock; null outside it. */
const DockContext = createContext<Dock | null>(null);

/** The dock the component sits under; throws outside AgentDock, a mistake in the layout. */
function useDock(): Dock {
	const dock = use(DockContext);
	if (dock === null) throw new Error("useDock must be used inside <AgentDock>");
	return dock;
}

/**
 * Holds the agent's place for the pages under it, its panel (AgentPanel) and its shortcut. The
 * panel starts as the recruiter left it (`initialOpen`, from its cookie), so a reload or a new
 * tab keeps it open or closed, and each change is kept for the next.
 */
export function AgentDock({
	initialOpen,
	children,
}: {
	initialOpen: boolean;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(initialOpen);
	const [jobId, setJobId] = useState<string | null>(null);
	const [docked, setDocked] = useState<Docked | null>(null);
	const [listeners] = useState(() => new Set<SavesListener>());
	useToggleShortcut(setOpen);
	useKeptOpen(open);
	return (
		<DockContext value={{ open, setOpen, jobId, setJobId, docked, setDocked, listeners }}>
			{children}
		</DockContext>
	);
}

/**
 * Keeps whether the panel is open in its cookie each time it opens or closes (by its button, its
 * ×, or ⌘J), for the recruiter's layout to draw the next page with it as they left it.
 */
function useKeptOpen(open: boolean): void {
	useEffect(() => {
		keepCookie(AGENT_OPEN_COOKIE, agentPanelState(open));
	}, [open]);
}

/**
 * ⌘J (Ctrl+J off a Mac) opens the panel, or closes it when open, wherever the focus is: on the
 * page, or in the panel itself. Nothing on the agent's own pages, which show no panel.
 */
function useToggleShortcut(setOpen: Dispatch<SetStateAction<boolean>>): void {
	const onAgentPage = useOnAgentPage();
	useEffect(() => {
		if (onAgentPage) return;
		function onKeyDown(event: globalThis.KeyboardEvent) {
			if (!isShortcut(event, TOGGLE_KEYS)) return;
			event.preventDefault();
			setOpen((open) => !open);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [onAgentPage, setOpen]);
}

/**
 * For a job's page: names its job to the agent while the page is shown, so every message carries
 * it. The panel stays as the recruiter left it: a page never opens it. A new job's page names none
 * until its first save created the job.
 */
export function useDockedJob(jobId: string | null): void {
	const { setJobId } = useDock();
	useEffect(() => {
		setJobId(jobId);
		return () => setJobId(null);
	}, [jobId, setJobId]);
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
	useDockedJob(jobId);
	useAgentSaves(jobId, () => router.refresh());
	return null;
}

/** Whether the page shown is one of the agent's own, which is the conversation already. */
function useOnAgentPage(): boolean {
	const pathname = usePathname();
	return matchRoute("rAgent", pathname) || matchRoute("rAgentSession", pathname);
}

/**
 * The bar under the page: the agent's button at its end, lined up with the panel's end edge (both
 * 8px from the window's). Linear's status bar is 36px, so its 28px button sits 4px under the
 * panel and 4px over the window's bottom: (36 − 28) / 2 = 4px.
 */
export function AgentBar() {
	return (
		<footer className="flex h-9 shrink-0 items-center justify-end px-2">
			<AgentButton />
		</footer>
	);
}

/**
 * Opens the agent's panel, or closes it when open; not on the agent's own pages. Only the agent's
 * cursor, as a round icon button (28px, Linear's); its tooltip names it with its shortcut (⌘J).
 */
function AgentButton() {
	const t = useTranslations("agent");
	const { open, setOpen } = useDock();
	const onAgentPage = useOnAgentPage();
	if (onAgentPage) return null;
	return (
		<Tooltip content={<ShortcutHint label={t("title")} keys={TOGGLE_KEYS} />}>
			<Button
				variant="ghost"
				size="icon"
				track="toggle-agent"
				aria-pressed={open}
				aria-label={t("title")}
				aria-keyshortcuts={ariaShortcut(TOGGLE_KEYS)}
				onClick={() => setOpen(!open)}
			>
				<MousePointer2 className="size-4 rtl:-scale-x-100" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/**
 * What holds the panel at the page's end: as wide as the panel while open, nothing while closed,
 * and between the two it slides, as Linear opens a surface (DESIGN.md §5): over 300ms on its
 * spring, quick at first and settling without passing its end, the page beside it giving way as
 * it goes; it closes the same way back, so the page never jumps. Still under reduced motion.
 * The panel keeps its own width inside, pinned to the window's end, so it slides in from there
 * rather than squeezing. That width is the one the user left it at (--agent-width, 360 to 720px,
 * panes/config.ts), at most the screen's (--agent-shown). Wide, it stands 8px from the window's
 * end, as the page does:
 *   open at 448px → min(448px, 100vw) + 0.5rem = 448 + 8 = 456px on a laptop;  closed → 0px
 * On a phone, with no sidebar, it fills the width (100vw), the page giving it all the room. While
 * its edge is dragged (data-resizing on <html>), it follows the pointer at once, unanimated.
 */
const PANEL_FRAME =
	"flex w-0 shrink-0 justify-end overflow-hidden transition-[width] duration-300 ease-spring [--agent-shown:min(var(--agent-width),100vw)] motion-reduce:transition-none data-[open=true]:w-(--agent-shown) md:data-[open=true]:w-[calc(var(--agent-shown)+0.5rem)] [:root[data-resizing]_&]:transition-none";

/**
 * The panel itself: a raised panel as the page's, rounded and edged with a hairline when wide,
 * resized by its start edge, the one facing the page (PanelEdge).
 */
const PANEL =
	"flex w-(--agent-shown) shrink-0 flex-col overflow-hidden bg-canvas-elevated md:mt-2 md:me-2 md:rounded-lg md:border md:border-hairline";

/**
 * The agent's panel, at the page's end in the shell (Shell's `panel`), as Linear's agent opens
 * beside the issue it is about. Closed, it is still there but no width and inert, so its session
 * goes on following the agent while nothing in it takes the focus or is read out. Opened, its
 * composer takes the focus; ⌘⇧O inside it starts a new conversation.
 */
export function AgentPanel() {
	const t = useTranslations("agent");
	const { open, docked, setDocked } = useDock();
	const onAgentPage = useOnAgentPage();
	const shown = open && !onAgentPage;
	const panel = useRef<HTMLElement>(null);
	useDockedSession(shown);
	useComposerFocus({ panel, shown, session: docked === null ? null : docked.id });

	/**
	 * ⌘⇧O (Ctrl+Shift+O off a Mac) with the focus in the panel starts a new conversation, as its +
	 * does, once the one in it has started; a new one already is not started again.
	 */
	function onKeyDown(event: KeyboardEvent<HTMLElement>) {
		if (!isShortcut(event, NEW_SESSION_KEYS)) return;
		event.preventDefault();
		if (docked === null || !docked.started) return;
		setDocked(fresh());
	}

	return (
		<>
			<PanelEdge show={shown} />
			<div data-open={shown} className={PANEL_FRAME}>
				<aside
					ref={panel}
					aria-label={t("title")}
					inert={!shown}
					onKeyDown={onKeyDown}
					className={PANEL}
				>
					<PanelHeader />
					<PanelBody />
				</aside>
			</div>
		</>
	);
}

/**
 * The panel's resize handle, in the middle of the 8px gap between the page and the panel rather
 * than on the panel's own edge, which clips what passes it. A mark of no width sits where the panel
 * starts, after the page's 8px margin; the handle straddles a point 4px back from it, the gap's
 * middle: 8 / 2 = 4px. It runs from the panels' top (8px down, as they are) to the bar under
 * them. Only while the panel is open, and only wide (a phone has no handle).
 */
function PanelEdge({ show }: { show: boolean }) {
	if (!show) return null;
	return (
		<div className="relative hidden w-0 shrink-0 md:block">
			<div className="absolute top-2 bottom-0 -start-1 w-0">
				<ResizeHandle pane="agent" edge="start" />
			</div>
		</div>
	);
}

/**
 * Puts the caret in the panel's composer each time the panel opens and each time it takes another
 * session (found once opened, or a new one started), so the recruiter writes at once. The page
 * keeps its scroll; nothing while the panel is closed or its session is still being found. A
 * panel open as the page loads (kept open from before) leaves the focus to the page the first
 * time: the recruiter came for the page, and did not ask for the agent just now.
 */
function useComposerFocus({
	panel,
	shown,
	session,
}: {
	panel: RefObject<HTMLElement | null>;
	shown: boolean;
	session: string | null;
}): void {
	/** Whether the panel was open as the page loaded, until its first session is found or it closes. */
	const restored = useRef(shown);

	useEffect(() => {
		if (!shown) {
			restored.current = false;
			return;
		}
		if (session === null) return;
		if (restored.current) {
			restored.current = false;
			return;
		}
		panel.current?.querySelector("textarea")?.focus({ preventScroll: true });
	}, [panel, shown, session]);
}

/**
 * Finds the panel's session the first time it is shown: the recruiter's latest, or a new one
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

/**
 * The panel's head: the agent's name (13px, 500, beside its 14px cursor), then its buttons, each
 * Linear's small 24px icon button, in two groups 8px apart, as Linear's and ChatGPT's heads
 * group them: what picks the conversation (its history, a new one), then what the panel does
 * (open it on its own page, close it), close last, at the head's very end. The history comes
 * first, as it is always there, so it never moves when the others appear (once the session
 * started). As tall as the page's navbar (44px), so the two heads line up across the screen. Its
 * ends are inset alike: the name 16px in, and the last button 12px in, its 16px icon 4px inside
 * it, 12 + (24 − 16) / 2 = 16px.
 *   ✦ Agent                         ⟲ +   ⤢ ×
 */
function PanelHeader() {
	const t = useTranslations("agent");
	return (
		<header className="flex h-11 shrink-0 items-center gap-2 border-b border-hairline ps-4 pe-3">
			<MousePointer2 className="size-3.5 shrink-0 text-ink rtl:-scale-x-100" aria-hidden />
			<h2 className="min-w-0 truncate text-ui-label text-ink">{t("title")}</h2>
			<span className="ms-auto flex shrink-0 items-center gap-2">
				<span className="flex items-center gap-0.5">
					<PanelHistory />
					<NewSession />
				</span>
				<span className="flex items-center gap-0.5">
					<OpenPage />
					<Close />
				</span>
			</span>
		</header>
	);
}

/**
 * The recruiter's past sessions (SessionHistory), once the panel's own is found: the one picked
 * takes the panel, as it is in D1, its composer focused (useComposerFocus). A new session not
 * started yet is not in the list, so none is marked.
 */
function PanelHistory() {
	const { docked, setDocked } = useDock();
	if (docked === null) return null;
	return (
		<SessionHistory
			current={docked.started ? docked.id : null}
			onPick={({ id, read }) => setDocked({ id, initial: read, started: true })}
		/>
	);
}

/** Opens the panel's session on its own page, once it has started. */
function OpenPage() {
	const t = useTranslations("agent");
	const { docked } = useDock();
	if (docked === null || !docked.started) return null;
	return (
		<ButtonLink
			href={route("rAgentSession", { id: docked.id })}
			variant="ghost"
			size="icon-sm"
			track="open-agent-page"
			aria-label={t("openPage")}
			title={t("openPage")}
		>
			<Maximize2 className="size-4" aria-hidden />
		</ButtonLink>
	);
}

/** Starts a new session in the panel, once its own has started; its tooltip gives ⌘⇧O. */
function NewSession() {
	const t = useTranslations("agent");
	const { docked, setDocked } = useDock();
	if (docked === null || !docked.started) return null;
	return (
		<Tooltip content={<ShortcutHint label={t("newSession")} keys={NEW_SESSION_KEYS} />}>
			<Button
				variant="ghost"
				size="icon-sm"
				track="new-agent-session"
				aria-label={t("newSession")}
				aria-keyshortcuts={ariaShortcut(NEW_SESSION_KEYS)}
				onClick={() => setDocked(fresh())}
			>
				<Plus className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/** Closes the panel; its session carries on, to be found again when it reopens. */
function Close() {
	const t = useTranslations("agent");
	const { setOpen } = useDock();
	return (
		<Button
			variant="ghost"
			size="icon-sm"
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
 * The panel's conversation, scrolling under its head, once its session is found; until then, its
 * shape. The page's job goes with every message, and the agent's saves to the pages listening.
 */
function PanelBody() {
	const { docked, setDocked, jobId, listeners } = useDock();
	if (docked === null) return <PanelLoading />;

	/** Tells every page listening which jobs the agent's saves touched. */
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
				empty={<PanelWelcome />}
				look="panel"
			/>
		</div>
	);
}

/**
 * What a new session's panel shows before its first message, as Linear lays out a pane's empty
 * state (DESIGN.md §13): the agent's picture, then what it does, 20px under it. Both are centred
 * in the space above the composer, the text no wider than 384px (`max-w-sm`), as the shared
 * empty state's.
 */
function PanelWelcome() {
	const t = useTranslations("agent");
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-5 py-4 text-center">
			<EmptyAgent />
			<p className="max-w-sm text-body-md text-mute">{t("intro")}</p>
		</div>
	);
}

/** The panel's conversation while its session is found: a reply's lines, then a message. */
function PanelLoading() {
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
