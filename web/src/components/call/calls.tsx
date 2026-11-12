"use client";

import { type PlaygroundCallId, route, safe, type VoiceSetup } from "@xhire/common";
import type { Page, PlaygroundCall } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useState } from "react";

import { Call } from "@/components/call/call";
import { CallPane } from "@/components/call/details";
import { CallList } from "@/components/call/list";
import { PlaygroundDialog, type PlaygroundSetup, type StartState } from "@/components/call/setup";
import { Button } from "@/components/common/button";
import { MoreRows } from "@/components/common/more";
import { ResizeHandle } from "@/components/common/resize";
import { Skeleton } from "@/components/common/skeleton";
import { type Pages, usePages } from "@/hooks/pages";
import type { JoinAnswer } from "@/server/calls";

/**
 * The voice agent's test calls, each part its own page, so the browser's back goes from one to the
 * one before:
 *
 *   /admin/calls               the list and the selected call beside it (PlaygroundCalls)
 *   /admin/calls?call=5d1c…    with that call selected, as a call comes back here once it ends
 *   /admin/call/5d1c…          a call's lobby and call (PlaygroundRoom); /admin/call alone, the list
 */

/** What the test calls' page acts with, from the page, so a story can hand it its own. */
type Actions = {
	/** A page of calls after a cursor: loadPlaygroundCalls. */
	load(after: string | null): Promise<Page<PlaygroundCall>>;
	/** One call as it stands now: readPlaygroundCall. */
	read(id: PlaygroundCallId): Promise<PlaygroundCall | null>;
	/** Makes a call and wakes its assistant: startPlaygroundCall. */
	start(setup: PlaygroundSetup): Promise<PlaygroundCallId>;
	/** Deletes a call, all of it: deletePlaygroundCall. */
	remove(id: PlaygroundCallId): Promise<void>;
};

/**
 * Our team's test calls as Linear's inbox: the list in a narrow column (CallList), the selected call
 * in the pane beside it (CallPane), "Start call" at the list's head opening the dialog a call starts
 * from (PlaygroundDialog). One call is always selected: `open` (?call=), or the latest; the one
 * selected goes in the address, so a reload keeps it. Starting a call wakes its assistant, Start
 * spinning meanwhile, then opens the call's own page; one that fails says so in the dialog.
 *
 *   Start call → dialog → Start (◌, about 1 s warm, 10 to 60 s cold) → /admin/call/5d1c…
 */
export function PlaygroundCalls({
	first,
	open,
	...actions
}: { first: Page<PlaygroundCall>; open: PlaygroundCallId | null } & Actions) {
	const t = useTranslations("admin.playground.call");
	const [dialog, setDialog] = useState(false);
	const [state, setState] = useState<StartState>("idle");
	const router = useRouter();

	/** Starts the call on `setup`, then goes to its page; says so in the dialog when it cannot. */
	async function startCall(setup: PlaygroundSetup) {
		setState("waking");
		const started = await safe(actions.start(setup));
		if (started.errored()) return setState("failed");
		router.push(route("adminCall", { id: started.unwrap() }));
	}

	/** Opens or closes the dialog, a closed one forgetting a start that failed; never while waking. */
	function toggle(next: boolean) {
		if (state === "waking") return;
		setDialog(next);
		setState("idle");
	}

	return (
		<>
			<Inbox
				first={first}
				open={open}
				startButton={
					<Button track="open-playground-call" onClick={() => toggle(true)}>
						{t("start")}
					</Button>
				}
				{...actions}
			/>
			<PlaygroundDialog open={dialog} onOpenChange={toggle} state={state} start={startCall} />
		</>
	);
}

/**
 * The list beside the selected call, split as Linear's inbox: the list's column, as wide as the user
 * dragged its end edge (--calls-width, 280 to 560px, panes/config.ts), headed by its title and
 * `startButton`; the selected call's pane taking the rest, headed by its own; a line between them
 * from top to bottom. Each call's newest read, from the pane following it, takes its place in the
 * list, so its row says where it stands now (`freshById`).
 *
 *   Test calls          (Start call) │ claude-haiku-5-5 · Nov 12, 6:47 PM          [🗑]
 *   ✓ claude-haiku-5-5       Nov 12 │ ╭──────────── the call's video ───────────╮
 *     Video rendered · …            │ ╰─────────────────────────────────────────╯
 */
function Inbox({
	first,
	open,
	startButton,
	load,
	read,
	remove,
}: {
	first: Page<PlaygroundCall>;
	open: PlaygroundCallId | null;
	startButton: ReactNode;
} & Omit<Actions, "start">) {
	const t = useTranslations("admin.playground.call");
	const calls = usePages({ load, first });
	const [chosen, setChosen] = useState(open);
	const [freshById, setFreshById] = useState<Partial<Record<PlaygroundCallId, PlaygroundCall>>>({});
	const router = useRouter();
	const shown = calls.items.map((call) => readFresh(call, freshById));
	const selected = readSelected(shown, chosen);

	/** Selects the call, and puts it in the address, replacing it, so back still leaves the page. */
	function select(id: PlaygroundCallId) {
		setChosen(id);
		router.replace(route("adminCalls", {}, { query: { call: id } }), { scroll: false });
	}

	/** Keeps the pane's newest read of its call, for its row. */
	const keepFresh = useCallback((call: PlaygroundCall) => {
		setFreshById((current) => ({ ...current, [call.id]: call }));
	}, []);

	/** Once the selected call is deleted: the list read again, the latest call selected. */
	function removed() {
		setChosen(null);
		router.replace(route("adminCalls"), { scroll: false });
		calls.reload();
	}

	return (
		<div className="flex min-h-0 flex-1">
			<div className="relative flex w-(--calls-width) shrink-0 flex-col border-e-[0.5px] border-panel-edge">
				<ResizeHandle pane="calls" edge="end" />
				<header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b-[0.5px] border-panel-edge ps-5 pe-2">
					<h1 className="truncate text-ui-label text-ink">{t("list")}</h1>
					{startButton}
				</header>
				<div className="min-h-0 flex-1 overflow-y-auto">
					<CallList
						calls={shown}
						selected={selected}
						select={select}
						more={<More calls={calls} />}
					/>
				</div>
			</div>
			<SelectedPane
				selected={selected}
				read={read}
				onRead={keepFresh}
				remove={remove}
				removed={removed}
			/>
		</div>
	);
}

/** The selected call's pane, keyed by it so selecting another starts it afresh; with none, why. */
function SelectedPane({
	selected,
	read,
	onRead,
	remove,
	removed,
}: {
	selected: PlaygroundCall | null;
	read(id: PlaygroundCallId): Promise<PlaygroundCall | null>;
	onRead(call: PlaygroundCall): void;
	remove(id: PlaygroundCallId): Promise<void>;
	removed(): void;
}) {
	const t = useTranslations("admin.playground.call");
	if (selected === null) return <NoCalls text={t("empty")} />;
	return (
		<CallPane
			key={selected.id}
			initial={selected}
			read={read}
			onRead={onRead}
			remove={remove}
			removed={removed}
		/>
	);
}

/**
 * The call as the list shows it: the pane's newest read of it, when it has one, else as the list
 * read it.
 */
function readFresh(
	call: PlaygroundCall,
	freshById: Partial<Record<PlaygroundCallId, PlaygroundCall>>,
): PlaygroundCall {
	const fresh = freshById[call.id];
	if (fresh === undefined) return call;
	return fresh;
}

/**
 * The call selected: the one chosen, while the list holds it; else the latest; none on an empty
 * list.
 *   chosen "b" in [a, b] → b;  chosen "x" (deleted) → a;  [] → null
 */
function readSelected(
	calls: readonly PlaygroundCall[],
	chosen: PlaygroundCallId | null,
): PlaygroundCall | null {
	const found = calls.find((call) => call.id === chosen);
	if (found !== undefined) return found;
	const latest = calls.at(0);
	if (latest === undefined) return null;
	return latest;
}

/** The list's next page, its rows' shape until it comes. */
function More({ calls }: { calls: Pages<PlaygroundCall> }) {
	return (
		<MoreRows pages={calls}>
			<Skeleton className="h-13 w-full rounded-[8px]" />
		</MoreRows>
	);
}

/** No test call yet: the page says so, in the middle of where the call would show. */
function NoCalls({ text }: { text: string }) {
	return (
		<div className="flex flex-1 items-center justify-center p-8">
			<p className="max-w-sm text-center text-body-md text-mute">{text}</p>
		</div>
	);
}

/**
 * The test call's own page: its lobby and call over the whole page, as a candidate has theirs,
 * joining on the setup it was made with (`connect`: connectPlaygroundCall, bound to the call). Once
 * it ends, however it ended, or the tester leaves it, the list takes its place, the call selected
 * (afterCall).
 */
export function PlaygroundRoom({
	id,
	connect,
	userAgent,
}: {
	id: PlaygroundCallId;
	connect: (voice: VoiceSetup) => Promise<JoinAnswer>;
	userAgent: string | null;
}) {
	const t = useTranslations("admin.playground.call");
	/** The list, the call selected, where it goes once it ends, or the tester leaves it. */
	const list = route("adminCalls", {}, { query: { call: id } });
	return (
		<FullScreen>
			<Call
				task="playground-call"
				connect={connect}
				title={t("title")}
				progress={null}
				back={list}
				afterCall={list}
				userAgent={userAgent}
				panel={null}
			/>
		</FullScreen>
	);
}

/** Covers the admin's shell, as the call fills the screen wherever it is. */
function FullScreen({ children }: { children: ReactNode }) {
	return <div className="fixed inset-0 z-50 flex flex-col bg-canvas">{children}</div>;
}
