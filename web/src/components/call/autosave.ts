import { type CodeLanguage, safe, safeAsync } from "@xhire/common";
import { type Code, CodeSchema } from "@xhire/db/schemas";
import { z } from "zod";

import type { Kept } from "@/server/code";

/**
 * The technical interview's code, kept per language as the candidate types it, so nothing typed
 * is lost and switching back to a language restores its code:
 * - a snapshot once they pause typing for PAUSE_MS or leave the language, the moments the call is
 *   judged by;
 * - saved every SAVE_MS while it changes, and when they leave the page;
 * - in the browser's storage until the server has it, so a reload or a lost connection keeps it.
 *
 * Requests go one at a time, so they land in the order sent, and the language saved last is the
 * one open when the candidate comes back. A failed one is retried by the next save. Once the
 * server says the interview is closed, nothing more is sent.
 */

/** How long typing must stop before a snapshot, in ms. */
export const PAUSE_MS = 5_000;

/** How often code that changed is saved while typing goes on, in ms. */
export const SAVE_MS = 30_000;

/** The code the editor opens with: the language open, and the code each language holds. */
export type Drafts = { language: CodeLanguage; code: Partial<Record<CodeLanguage, string>> };

/** Sends the code to the server (server/code.ts). */
type Send = (code: Code) => Promise<Kept>;

/** Where the browser keeps what the server doesn't have yet: localStorage. */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export class Autosave {
	/** The code open, which the editor starts from each time it mounts. */
	code: Code;
	/** The code each language holds. */
	private readonly drafts: Drafts["code"];
	/** The code the server doesn't have yet, per language, the latest change last. */
	private readonly unsaved: Map<CodeLanguage, Code>;
	/** Whether the interview is closed, keeping no more. */
	private closed = false;
	/** The snapshot waiting for typing to stop; null while none is. */
	private pause: ReturnType<typeof setTimeout> | null = null;
	/** The requests sent, each after the one before. */
	private queue = Promise.resolve();
	/** Told the code at each snapshot and language move; null while nothing listens. */
	private listener: ((code: Code) => void) | null = null;

	/**
	 * Starts from code left unsaved in `store` under `key` (a reload before it reached the
	 * server), over what the server has (`saved`). `store` is null on the server.
	 */
	constructor(
		private readonly options: {
			save: Send;
			snapshot: Send;
			store: Store | null;
			key: string;
			saved: Drafts;
		},
	) {
		const unsaved = read(options.store, options.key);
		this.unsaved = new Map(unsaved.map((code) => [code.language, code]));
		this.drafts = { ...options.saved.code };
		for (const code of unsaved) this.drafts[code.language] = code.code;
		this.code = unsaved.at(-1) ?? this.codeIn(options.saved.language);
	}

	/** The code `language` holds; empty when it holds none, as a question without its template. */
	codeIn(language: CodeLanguage): Code {
		const code = this.drafts[language];
		return { language, code: code === undefined ? "" : code };
	}

	/**
	 * Starts keeping the code: a snapshot of any code left unsaved, then a save every SAVE_MS.
	 * Returns how to stop, which keeps what is left (leave).
	 */
	start(): () => void {
		if (this.unsaved.size > 0) this.snapshot();
		const timer = setInterval(() => this.flush(), SAVE_MS);
		return () => {
			clearInterval(timer);
			this.leave();
		};
	}

	/** Tells `listener` the code at each snapshot and language move. Returns how to stop. */
	subscribe(listener: (code: Code) => void): () => void {
		this.listener = listener;
		return () => {
			this.listener = null;
		};
	}

	/**
	 * The candidate changed the code: in the store at once, snapshotted once they pause. Moving to
	 * another language, the snapshot waiting on the one they leave goes first, and the listener hears
	 * the new one at once.
	 */
	change(code: Code): void {
		const moved = code.language !== this.code.language;
		if (this.pause !== null && moved) this.snapshot();
		this.code = code;
		this.drafts[code.language] = code.code;
		this.unsaved.delete(code.language);
		this.unsaved.set(code.language, code);
		this.store();
		if (this.pause !== null) clearTimeout(this.pause);
		this.pause = setTimeout(() => this.snapshot(), PAUSE_MS);
		if (moved) this.listener?.(code);
	}

	/** The candidate leaves the page: the snapshot they paused on, if one is waiting, else a save. */
	leave(): void {
		if (this.pause === null) this.flush();
		else this.snapshot();
	}

	/** Saves each language's code that changed since the server last kept it. */
	private flush(): void {
		for (const code of this.unsaved.values()) this.send(this.options.save, code);
	}

	/**
	 * Keeps the open code as a snapshot, now, after any other language's left unsaved: no snapshot
	 * waits for a pause any more.
	 */
	private snapshot(): void {
		if (this.pause !== null) clearTimeout(this.pause);
		this.pause = null;
		this.listener?.(this.code);
		for (const code of this.unsaved.values())
			if (code.language !== this.code.language) this.send(this.options.save, code);
		this.send(this.options.snapshot, this.code);
	}

	/**
	 * Sends the code once the requests before it are done. Once kept, and unchanged since, it
	 * leaves the unsaved; closed, nothing more is sent or stored.
	 */
	private send(send: Send, code: Code): void {
		this.queue = this.queue.then(async () => {
			if (this.closed) return this.forget(code);
			const sent = await safeAsync(() => send(code));
			if (sent.errored()) return;
			this.closed = sent.unwrap() === "closed";
			this.forget(code);
		});
	}

	/** Nothing is left to send for `code`, or at all once closed. */
	private forget(code: Code): void {
		if (this.closed) this.unsaved.clear();
		else if (this.unsaved.get(code.language) === code) this.unsaved.delete(code.language);
		this.store();
	}

	/** Keeps what is unsaved in the store, which holds nothing once all of it is saved. */
	private store(): void {
		if (this.unsaved.size === 0) safe(() => this.options.store?.removeItem(this.options.key));
		else
			safe(() =>
				this.options.store?.setItem(this.options.key, JSON.stringify([...this.unsaved.values()])),
			);
	}
}

/** The code `store` keeps under `key`; none for none, or for what it can't read. */
function read(store: Store | null, key: string): Code[] {
	if (store === null) return [];
	const kept = safe(() => {
		const text = store.getItem(key);
		return text === null ? [] : z.array(CodeSchema).parse(JSON.parse(text));
	});
	return kept.succeeded() ? kept.unwrap() : [];
}
