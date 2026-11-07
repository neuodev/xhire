import type { CodeVersion } from "@xhire/common";
import type { EditorCode } from "@xhire/db/schemas";

/**
 * The candidate's editor, streamed to the agent as they type in the technical interview
 * (CODE_TOPIC), so the agent always holds their code as it is on screen and gives it to the model
 * before each reply. Each send is the whole editor, so one that is lost is made good by the next,
 * stamped with a version the agent's highlights name (presence.ts).
 */

/**
 * The least time between two sends while the editor changes, in ms. Typing at 5 keys a second sends
 * at most 1,000 / 300 ≈ 3 times a second, each a solution's few kilobytes.
 */
export const STREAM_MS = 300;

/** The editor as the page reads it to send: everything but its version. */
export type Unversioned = Omit<EditorCode, "version">;

/**
 * The version for a send at `now`, in ms since the epoch: `now`, unless that is not past the last
 * version, as two sends in one ms, or a clock set back, would make it:
 *   none yet,   now 1_000 → 1_000
 *   last 1_000, now 1_300 → 1_300
 *   last 1_000, now 1_000 → 1_001
 */
export function nextVersion(last: CodeVersion | null, now: number): CodeVersion {
	if (last === null || now > last) return now;
	return last + 1;
}

/** Whether two states of the editor read the same to the agent: code, language and selection. */
function isSame(a: Unversioned, b: Unversioned): boolean {
	return (
		a.language === b.language &&
		a.code === b.code &&
		a.selection?.start === b.selection?.start &&
		a.selection?.end === b.selection?.end
	);
}

/**
 * Sends the editor as it changes: right after the change when nothing was sent in the last
 * STREAM_MS, else once that time is up, with the editor as it is then, so the last change is always
 * sent. Always on a timer, never during the change itself: an editor's update listener may not
 * dispatch, and `send` marks the version in the editor.
 *
 *   changes at 0, 100 and 200 ms → sent at 0 and at 300, the second with the change at 200
 *   a cursor move in a line      → nothing: the agent sees the same code and selection
 */
export class CodeStream {
	/** The last version sent; null before any. */
	private last: CodeVersion | null = null;
	/** The editor as last sent, to skip a send that tells the agent nothing new; null before any. */
	private sent: Unversioned | null = null;
	/** When the last send was, in ms since the epoch; null before any. */
	private sentAt: number | null = null;
	/** The send waiting for STREAM_MS to pass; null while none is. */
	private timer: ReturnType<typeof setTimeout> | null = null;

	constructor(
		private readonly options: {
			/** The editor as it is now; null while it is not open, or there is no one to send it to. */
			read: () => Unversioned | null;
			/** Sends the editor to the agent, stamped with its version; whether it went. */
			send: (editor: EditorCode) => Promise<boolean>;
		},
	) {}

	/**
	 * The editor changed: its code, language or selection. The send waits for what is left of
	 * STREAM_MS since the last:
	 *   none sent yet         → 0 ms
	 *   last sent 100 ms ago  → 300 − 100 = 200 ms
	 *   last sent 1 s ago     → 0 ms
	 */
	change(): void {
		if (this.timer !== null) return;
		const waited = this.sentAt === null ? STREAM_MS : Date.now() - this.sentAt;
		this.timer = setTimeout(() => this.flush(false), Math.max(0, STREAM_MS - waited));
	}

	/** Sends the editor now, even unchanged: an agent that just joined has none of it. */
	resend(): void {
		this.flush(true);
	}

	/** Stops a send that waits. */
	stop(): void {
		if (this.timer !== null) clearTimeout(this.timer);
		this.timer = null;
	}

	/**
	 * Sends the editor as it is now, unless it is not open, or, short of `always`, the agent already
	 * has it as it is.
	 */
	private flush(always: boolean): void {
		this.stop();
		const editor = this.options.read();
		if (editor === null) return;
		const known = this.sent !== null && isSame(editor, this.sent);
		if (known && !always) return;
		const now = Date.now();
		const version = nextVersion(this.last, now);
		this.last = version;
		this.sent = editor;
		this.sentAt = now;
		void this.deliver(editor, version);
	}

	/**
	 * Sends the editor, and forgets it was sent when the send fails, so the next change sends it
	 * again even unchanged; one sent after it is left as it is:
	 *   "a" fails                → the next change sends "a" again
	 *   "a" fails after "ab" went → "ab" stays the one the agent has
	 */
	private async deliver(editor: Unversioned, version: CodeVersion): Promise<void> {
		const went = await this.options.send({ ...editor, version });
		if (!went && this.sent === editor) this.sent = null;
	}
}
