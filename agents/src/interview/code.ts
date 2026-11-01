import { llm, log } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import { CODE_TOPIC, type DiffLine, diffLines, hunksOf, safeAsync } from "@xhire/common";
import { type Code, CodeSchema, type InterviewCode } from "@xhire/db/node";

import { models } from "@/database";
import { MINUTE_MS } from "@/interview/clock";

/**
 * The candidate's code during the technical interview, as the agent knows it: the latest the page
 * sent (CODE_TOPIC), or what D1 holds from before a dropped call. Code arriving never calls the
 * model: it shows in the note before the candidate's next reply, and the model reads it with
 * read-solution.
 */

/** A second, in ms. */
const SECOND_MS = 1_000;

/** Each kind of diff line's mark, as a code review shows it. */
const MARKS: Record<DiffLine["kind"], string> = { same: " ", removed: "-", added: "+" };

/** What read-solution returns: the whole code, what changed in it, or a sentence for the model. */
type Reading = Code | { language: Code["language"]; diff: string } | string;

/**
 *   1 → "1 line";  9 → "9 lines"
 */
function count(amount: number, unit: string): string {
	return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

/**
 * How long a span reads in the note; a span under 0, from a clock ahead of ours, reads as none.
 *   8,400 → "8 seconds";  125,000 → "2 minutes";  −40 → "0 seconds"
 */
function spanOf(ms: number): string {
	if (ms < MINUTE_MS) return count(Math.max(Math.floor(ms / SECOND_MS), 0), "second");
	return count(Math.floor(ms / MINUTE_MS), "minute");
}

/** Whether the code holds nothing but whitespace. */
function isEmpty(code: Code): boolean {
	return code.code.trim() === "";
}

/** How much code there is, in the note: "empty", "1 line", "9 lines". */
function sizeOf(code: Code): string {
	if (isEmpty(code)) return "empty";
	return count(code.code.split("\n").length, "line");
}

/** Whether two codes are the same, language included. */
function isSame(a: Code, b: Code): boolean {
	return a.language === b.language && a.code === b.code;
}

/**
 * What changed from one text to the other, each line marked, with @@ between distant changes:
 *   "a\nb", "a\nB" → " a\n-b\n+B"
 */
function diffOf(before: string, after: string): string {
	return hunksOf(diffLines(before, after))
		.map((hunk) => hunk.map((line) => `${MARKS[line.kind]}${line.text}`).join("\n"))
		.join("\n@@\n");
}

/** The code the agent knows of, and what it last read. */
export class LiveCode {
	/** The latest code and when it arrived, in ms since the epoch; null before any. */
	private latest: { code: Code; at: number } | null = null;
	/** The code as the agent last read it; null before its first read. */
	private seen: Code | null = null;

	/** Code from the page, which replaces the code before it. */
	receive(code: Code, at: number): void {
		this.latest = { code, at };
	}

	/** Code saved before this call, unless the page has already sent newer. */
	seed(saved: InterviewCode | null): void {
		if (saved === null || this.latest !== null) return;
		this.receive({ language: saved.language, code: saved.code }, saved.savedAt);
	}

	/**
	 * The line telling the model the code changed since it last read it; null while it has not:
	 *   "The code changed 8 seconds ago: python, 9 lines."
	 */
	note(): string | null {
		if (this.latest === null) return null;
		if (this.seen !== null && isSame(this.latest.code, this.seen)) return null;
		const code = this.latest.code;
		return `The code changed ${spanOf(Date.now() - this.latest.at)} ago: ${code.language}, ${sizeOf(code)}.`;
	}

	/**
	 * The code for the model, and marks it as read:
	 *
	 *   none yet                                → "the candidate has not written any code yet"
	 *   same as the last read                   → "unchanged since your last read"
	 *   cleared                                 → "the candidate's python code is empty"
	 *   first read, or another language         → the whole code
	 *   a diff shorter than the whole code      → the diff
	 *   a diff as long as the whole code or more → the whole code
	 */
	read(): Reading {
		if (this.latest === null) return "the candidate has not written any code yet";
		const code = this.latest.code;
		const seen = this.seen;
		this.seen = code;
		if (seen !== null && isSame(code, seen)) return "unchanged since your last read";
		if (isEmpty(code)) return `the candidate's ${code.language} code is empty`;
		if (seen === null || seen.language !== code.language) return code;
		const diff = diffOf(seen.code, code.code);
		if (diff.length < code.code.length) return { language: code.language, diff };
		return code;
	}
}

/**
 * The interview's code: listens for what the page sends, then reads D1 once, in that order so code
 * sent during the read is not missed. A message that is not code is logged and ignored.
 */
export async function liveCode(room: Room, interviewId: string): Promise<LiveCode> {
	const code = new LiveCode();
	room.registerTextStreamHandler(CODE_TOPIC, async (reader) => {
		const received = await safeAsync(async () =>
			CodeSchema.parse(JSON.parse(await reader.readAll())),
		);
		if (received.errored()) return log().warn(received.error(), "ignored a code message");
		code.receive(received.unwrap(), Date.now());
	});
	code.seed(await models.interviews.code(interviewId));
	return code;
}

/** The tool the model reads the candidate's code with. */
export function readSolution(code: LiveCode) {
	return llm.tool({
		name: "read-solution",
		description:
			"Read the candidate's code as it is now. Returns its language and the whole code, or, after a small change, a diff against your last read (+ added, - removed, @@ between distant changes), or a sentence when there is nothing new to read.",
		execute: async () => code.read(),
	});
}
