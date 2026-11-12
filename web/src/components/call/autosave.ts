import { type CodeLanguage, safe } from "@xhire/common";
import type { Code } from "@xhire/db/schemas";

import type { Slot } from "@/browser/storage";
import type { Kept } from "@/server/code";

/**
 * The technical interview's code, kept per language as the candidate types it, so nothing typed
 * is lost and switching back to a language restores its code:
 * - in the browser's storage at every change, until the server has it, so a reload or a lost
 *   connection keeps it;
 * - saved on the server every SAVE_MS while it changes, as the call starts with any left unsaved,
 *   and when they leave the page.
 *
 * Each save sends every language that changed since the server last kept it, the open one last, so
 * requests land in the order sent and the language saved last is the one open when the candidate
 * comes back. A failed one is retried by the next save. Once the server says the interview is
 * closed, nothing more is sent.
 */

/** How often code that changed is saved, in ms. */
export const SAVE_MS = 30_000;

/** The code the editor opens with: the language open, and the code each language holds. */
export type Drafts = { language: CodeLanguage; code: Partial<Record<CodeLanguage, string>> };

/** Sends the code to the server (server/code.ts). */
export type Send = (code: Code) => Promise<Kept>;

export class Autosave {
	/** The code open, which the editor starts from each time it mounts. */
	code: Code;
	/** The code each language holds. */
	private readonly drafts: Drafts["code"];
	/** The code the server doesn't have yet, per language, the latest change last. */
	private readonly unsaved: Map<CodeLanguage, Code>;
	/** Whether the interview is closed, keeping no more. */
	private closed = false;
	/** The requests sent, each after the one before. */
	private queue = Promise.resolve();

	/**
	 * Starts from code left unsaved in the browser (`stored`, a reload before it reached the
	 * server), over what the server has (`saved`). On the server, `stored` reads as nothing.
	 */
	constructor(
		private readonly options: {
			save: Send;
			stored: Slot<Code[]>;
			saved: Drafts;
		},
	) {
		const unsaved = readUnsaved(options.stored);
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
	 * Starts keeping the code: a save of any code left unsaved, then one every SAVE_MS. Returns how
	 * to stop, which keeps what is left (leave).
	 */
	start(): () => void {
		this.flush();
		const timer = setInterval(() => this.flush(), SAVE_MS);
		return () => {
			clearInterval(timer);
			this.leave();
		};
	}

	/**
	 * The candidate changed the code: in the store at once, on the server with the next save. The
	 * language changed last moves to the end, so it is the one saved last.
	 */
	change(code: Code): void {
		this.code = code;
		this.drafts[code.language] = code.code;
		this.unsaved.delete(code.language);
		this.unsaved.set(code.language, code);
		this.store();
	}

	/** The candidate leaves the page: everything not yet saved is, now. */
	leave(): void {
		this.flush();
	}

	/**
	 * Saves each language's code that changed since the server last kept it, the open one last:
	 *   python changed, then typescript, open → saves python, then typescript
	 */
	private flush(): void {
		for (const code of this.unsaved.values()) this.send(code);
	}

	/**
	 * Sends the code once the requests before it are done. Once kept, and unchanged since, it
	 * leaves the unsaved; closed, nothing more is sent or stored.
	 */
	private send(code: Code): void {
		this.queue = this.queue.then(async () => {
			if (this.closed) return this.forget(code);
			const sent = await safe(() => this.options.save(code));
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

	/** Keeps what is unsaved in the browser, which holds nothing once all of it is saved. */
	private store(): void {
		if (this.unsaved.size === 0) this.options.stored.remove();
		else this.options.stored.write([...this.unsaved.values()]);
	}
}

/** The code the browser kept unsaved; none for none, or for what it can't read. */
function readUnsaved(stored: Slot<Code[]>): Code[] {
	const unsaved = stored.read();
	if (unsaved === null) return [];
	return unsaved;
}
