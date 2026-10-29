"use client";

import { safePromise } from "@xhire/common";
import type { Page } from "@xhire/db/schemas";
import { useRef, useState } from "react";

import { useLatest } from "@/hooks/latest";

/**
 * A list read a page at a time, for infinite scrolling (every list is paged so: schemas/page.ts
 * in @xhire/db): the rows so far, and whether more are to come. The list's end (MoreRows,
 * components/common/more.tsx) asks for the next page as it scrolls into view.
 *
 *   const sessions = usePages({ load: agentSessions, first });
 *   sessions.items           → the rows of every page read so far, in order
 *   <MoreRows pages={sessions}>…the rows' skeleton…</MoreRows>
 */

/**
 * Where the list stands: "idle" before its first page is asked for (a menu not opened yet),
 * "loading" while a page is on its way, "ready" once it came, "failed" when it could not.
 */
export type PagesStatus = "idle" | "loading" | "ready" | "failed";

/** The rows read so far, where the reading stands, and the cursor the next page starts after. */
type State<T> = { items: T[]; status: PagesStatus; next: string | null; done: boolean };

/** What usePages gives its list. */
export type Pages<T> = {
	/** The rows of every page read so far, in order. */
	items: T[];
	status: PagesStatus;
	/** Whether a page is still to come after these: false once the last has come. */
	more: boolean;
	/** Reads the next page, unless one is on its way or there is none. */
	loadMore(): void;
	/** Reads the list again from its first page, for one that changed (a menu opened again). */
	reload(): void;
};

/**
 * The list `load` reads a page of, after the cursor it is given (null for the first page).
 * `first` is the first page when the page already read it on the server; without it, the list
 * waits idle until reload() asks for it. A page that arrives after reload() was asked again is
 * dropped, so the rows never mix two readings of the list.
 */
export function usePages<T>({
	load,
	first,
}: {
	load(after: string | null): Promise<Page<T>>;
	first?: Page<T>;
}): Pages<T> {
	const [state, setState] = useState<State<T>>(() => initial(first));
	const latestLoad = useLatest(load);

	/** Which reading of the list a page belongs to: each reload() starts a new one. */
	const reading = useRef(0);

	/** Whether a page is on its way, so the list's end never asks for the same one twice. */
	const busy = useRef(false);

	/**
	 * Reads the page after `after` for the reading under way, then adds it to the rows, or puts
	 * it in their place when it is the first of a new reading (`fresh`).
	 */
	async function read({ after, fresh }: { after: string | null; fresh: boolean }) {
		const mine = reading.current;
		busy.current = true;
		setState((current) => ({ ...current, status: "loading" }));
		const result = await safePromise(latestLoad.current(after));
		if (mine !== reading.current) return;
		busy.current = false;
		if (!result.succeeded()) {
			setState((current) => ({ ...current, status: "failed" }));
			return;
		}
		const page = result.unwrap();
		setState((current) => ({
			items: fresh ? page.items : [...current.items, ...page.items],
			status: "ready",
			next: page.next,
			done: page.next === null,
		}));
	}

	function loadMore() {
		if (busy.current || state.done || state.status === "idle") return;
		void read({ after: state.next, fresh: false });
	}

	function reload() {
		reading.current += 1;
		void read({ after: null, fresh: true });
	}

	return { items: state.items, status: state.status, more: !state.done, loadMore, reload };
}

/** The list before anything is read here: the server's first page, or nothing yet. */
function initial<T>(first: Page<T> | undefined): State<T> {
	if (first === undefined) return { items: [], status: "idle", next: null, done: false };
	return { items: first.items, status: "ready", next: first.next, done: first.next === null };
}
