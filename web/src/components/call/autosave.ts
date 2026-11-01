import { safe, safeAsync } from "@xhire/common";
import { type Code, CodeSchema } from "@xhire/db/schemas";

import type { Kept } from "@/server/code";

/**
 * The technical interview's code, kept as the candidate types it, so nothing typed is lost:
 * - a snapshot once they pause typing for PAUSE_MS, the moments the call is judged by;
 * - saved every SAVE_MS while it changes, and when they leave the page;
 * - in the browser's storage until the server has it, so a reload or a lost connection keeps it.
 *
 * Requests go one at a time, so they land in the order sent. A failed one is retried by the next
 * save. Once the server says the interview is closed, nothing more is sent.
 */

/** How long typing must stop before a snapshot, in ms. */
export const PAUSE_MS = 5_000;

/** How often code that changed is saved while typing goes on, in ms. */
export const SAVE_MS = 30_000;

/** Sends the code to the server (server/code.ts). */
type Send = (code: Code) => Promise<Kept>;

/** Where the browser keeps what the server doesn't have yet: localStorage. */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export class Autosave {
	/** The code as it is now, which the editor starts from each time it mounts. */
	code: Code;
	/** Whether the code changed since the server last kept it. */
	private dirty: boolean;
	/** Whether the interview is closed, keeping no more. */
	private closed = false;
	/** The snapshot waiting for typing to stop; null while none is. */
	private pause: ReturnType<typeof setTimeout> | null = null;
	/** The requests sent, each after the one before. */
	private queue = Promise.resolve();
	/** Told the code at each snapshot, ahead of the requests; null while nothing listens. */
	private listener: ((code: Code) => void) | null = null;

	/**
	 * Starts from code left unsaved in `store` under `key` (a reload before it reached the
	 * server), else from what the server has (`saved`). `store` is null on the server.
	 */
	constructor(
		private readonly options: {
			save: Send;
			snapshot: Send;
			store: Store | null;
			key: string;
			saved: Code;
		},
	) {
		const unsaved = read(options.store, options.key);
		this.code = unsaved ?? options.saved;
		this.dirty = unsaved !== null;
	}

	/**
	 * Starts keeping the code: a snapshot of any code left unsaved, then a save every SAVE_MS.
	 * Returns how to stop, which keeps what is left (leave).
	 */
	start(): () => void {
		if (this.dirty) this.snapshot();
		const timer = setInterval(() => this.flush(), SAVE_MS);
		return () => {
			clearInterval(timer);
			this.leave();
		};
	}

	/** Tells `listener` the code at each snapshot. Returns how to stop. */
	subscribe(listener: (code: Code) => void): () => void {
		this.listener = listener;
		return () => {
			this.listener = null;
		};
	}

	/** The candidate changed the code: in the store at once, snapshotted once they pause. */
	change(code: Code): void {
		this.code = code;
		this.dirty = true;
		safe(() => this.options.store?.setItem(this.options.key, JSON.stringify(code)));
		if (this.pause !== null) clearTimeout(this.pause);
		this.pause = setTimeout(() => this.snapshot(), PAUSE_MS);
	}

	/** The candidate leaves the page: the snapshot they paused on, if one is waiting, else a save. */
	leave(): void {
		if (this.pause === null) this.flush();
		else this.snapshot();
	}

	/** Saves the code if it changed since the server last kept it. */
	private flush(): void {
		if (this.dirty) this.send(this.options.save);
	}

	/** Keeps the code as a snapshot, now: no snapshot waits for a pause any more. */
	private snapshot(): void {
		if (this.pause !== null) clearTimeout(this.pause);
		this.pause = null;
		this.listener?.(this.code);
		this.send(this.options.snapshot);
	}

	/**
	 * Sends the code once the requests before it are done. Once kept, and unchanged since, it is
	 * no longer dirty and leaves the store; closed, nothing more is sent or stored.
	 */
	private send(send: Send): void {
		const code = this.code;
		this.queue = this.queue.then(async () => {
			if (this.closed) return this.forget();
			const sent = await safeAsync(() => send(code));
			if (sent.errored()) return;
			this.closed = sent.unwrap() === "closed";
			if (this.closed || this.code === code) this.forget();
		});
	}

	/** Nothing is left to send: the store drops its copy. */
	private forget(): void {
		this.dirty = false;
		safe(() => this.options.store?.removeItem(this.options.key));
	}
}

/** The code `store` keeps under `key`; null for none, or one it can't read. */
function read(store: Store | null, key: string): Code | null {
	if (store === null) return null;
	const kept = safe(() => {
		const text = store.getItem(key);
		return text === null ? null : CodeSchema.parse(JSON.parse(text));
	});
	return kept.succeeded() ? kept.unwrap() : null;
}
