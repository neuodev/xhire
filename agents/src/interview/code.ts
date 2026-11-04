import { llm, log } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import {
	CODE_TOPIC,
	HIGHLIGHT_TOPIC,
	type Highlight,
	HighlightSchema,
	type InterviewId,
	safeAsync,
} from "@xhire/common";
import { type Code, CodeSchema, type InterviewCode } from "@xhire/db/node";

import { models } from "@/database";
import { tell } from "@/interview/tools";

/**
 * The candidate's code during the technical interview, as the agent knows it: the latest the page
 * sent (CODE_TOPIC), or what D1 holds from before a dropped call. Code arriving never calls the
 * model: it shows in the note before the candidate's next reply, and the model reads it with
 * read-solution and selects its lines with highlight-code.
 */

/** What read-solution returns: the whole code, or a sentence for the model. */
type Reading = Code | string;

/** Whether the code holds nothing but whitespace. */
function isEmpty(code: Code): boolean {
	return code.code.trim() === "";
}

/** Whether two codes are the same, language included. */
function isSame(a: Code, b: Code): boolean {
	return a.language === b.language && a.code === b.code;
}

/**
 * The code with its lines numbered as the editor's gutter numbers them, for the model to name:
 *
 *   "a = 1\nb = 2" → "1: a = 1\n2: b = 2"
 */
export function numberCode(code: Code): Code {
	const lines = code.code.split("\n").map((line, index) => `${index + 1}: ${line}`);
	return { language: code.language, code: lines.join("\n") };
}

/** The code the agent knows of, and what it last read. */
export class LiveCode {
	/** The latest code; null before any. */
	private latest: Code | null = null;
	/** The code as the agent last read it; null before its first read. */
	private seen: Code | null = null;

	/** Code from the page, which replaces the code before it. */
	receive(code: Code): void {
		this.latest = code;
	}

	/** Code saved before this call, unless the page has already sent newer. */
	seed(saved: InterviewCode | null): void {
		if (saved === null || this.latest !== null) return;
		this.receive({ language: saved.language, code: saved.code });
	}

	/** The line telling the model the code changed since it last read it; null while it has not. */
	readChangeNote(): string | null {
		if (this.latest === null) return null;
		if (this.seen !== null && isSame(this.latest, this.seen)) return null;
		return "The code changed since your last read.";
	}

	/**
	 * The code for the model, and marks it as read:
	 *
	 *   none yet               → "the candidate has not written any code yet"
	 *   same as the last read  → "unchanged since your last read"
	 *   cleared                → "the candidate's python code is empty"
	 *   anything else          → the whole code, its lines numbered
	 */
	readForModel(): Reading {
		if (this.latest === null) return "the candidate has not written any code yet";
		const code = this.latest;
		const seen = this.seen;
		this.seen = code;
		if (seen !== null && isSame(code, seen)) return "unchanged since your last read";
		if (isEmpty(code)) return `the candidate's ${code.language} code is empty`;
		return numberCode(code);
	}

	/**
	 * Refuses lines that could mark the wrong code:
	 *
	 *   the code changed since the last read, or was never read → read it first
	 *   lines 8 to 7, or line 13 of 12                          → the lines to use
	 */
	checkLines(lines: Highlight): void {
		const seen = this.seen;
		if (seen === null || this.readChangeNote() !== null)
			throw new llm.ToolError("Read the latest code first: call read-solution.");
		/** The last line of the code as read: "a\nb" → 2. */
		const last = seen.code.split("\n").length;
		if (lines.start > lines.end || lines.end > last)
			throw new llm.ToolError(`Invalid lines: use 1 to ${last}, with start no later than end.`);
	}
}

/**
 * The interview's code: listens for what the page sends, then reads D1 once, in that order so code
 * sent during the read is not missed. A message that is not code is logged and ignored.
 */
export async function loadLiveCode(room: Room, interviewId: InterviewId): Promise<LiveCode> {
	const code = new LiveCode();
	/** Each message the page sends, parsed; only what parses as code is kept. */
	room.registerTextStreamHandler(CODE_TOPIC, async (reader) => {
		const received = await safeAsync(async () =>
			CodeSchema.parse(JSON.parse(await reader.readAll())),
		);
		if (received.errored()) return log().warn(received.error(), "ignored a code message");
		code.receive(received.unwrap());
	});
	code.seed(await models.interviews.readCode(interviewId));
	return code;
}

/** The tool the model reads the candidate's code with. */
export function buildReadSolutionTool(code: LiveCode) {
	return llm.tool({
		name: "read-solution",
		description:
			"Read the candidate's code as it is now. Returns its language and numbered lines, or a sentence when there is nothing new to read.",
		execute: async () => code.readForModel(),
	});
}

/**
 * The tool the model selects lines of the candidate's code with. It returns a value so the model
 * goes on to speak: LiveKit asks for no reply after a tool that returns nothing. The send is best
 * effort: it answers without waiting, so the model's next words are not held up, and a send that
 * fails is dropped, so `shown` means sent on its way, not seen.
 */
export function buildHighlightCodeTool(code: LiveCode, room: Room) {
	return llm.tool({
		name: "highlight-code",
		description: "Select lines of the candidate's code on their screen, with your cursor.",
		parameters: HighlightSchema,
		execute: async (lines) => {
			code.checkLines(lines);
			void safeAsync(() => tell(room, { topic: HIGHLIGHT_TOPIC, message: lines }));
			return { shown: true };
		},
	});
}
