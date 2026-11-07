/**
 * The candidate's code during the technical interview, as the agent knows it. read-solution asks the
 * candidate's page for its editor as it is on screen (READ_CODE_METHOD), with the lines they
 * selected; when the page cannot answer, the agent reads the latest the page sent (CODE_TOPIC, once
 * typing stops), or what D1 holds from before a dropped call. Code arriving never calls the model:
 * it shows in the note before the candidate's next reply, and the model reads it with read-solution
 * and selects its lines with highlight-code.
 */
import { llm, log } from "@livekit/agents";
import { ParticipantKind, type RemoteParticipant, type Room } from "@livekit/rtc-node";
import {
	CODE_TOPIC,
	HIGHLIGHT_TOPIC,
	type Highlight,
	HighlightSchema,
	type InterviewId,
	type LineRange,
	READ_CODE_METHOD,
	safe,
} from "@xhire/common";
import {
	type Code,
	CodeSchema,
	type EditorCode,
	EditorCodeSchema,
	type InterviewCode,
} from "@xhire/db/node";

import { models } from "@/database";
import { safeTell } from "@/interview/tools";

/**
 * How long the candidate's page has to answer the agent's read, in ms: the model waits on it before
 * it speaks, so it is short, and a page that misses it leaves the last snapshot to read.
 */
const ASK_TIMEOUT_MS = 2_000;

/** What read-solution returns: the whole code, with the lines selected when any are, or a sentence. */
type Reading = Code | (Code & { selected: LineRange }) | string;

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

/**
 * The code read, with the lines selected beside it when any are:
 *   no selection    → { language, code }
 *   lines 4 to 9    → { language, code, selected: { start: 4, end: 9 } }
 */
function markSelected(code: Code, selection: LineRange | null): Reading {
	if (selection === null) return code;
	return { ...code, selected: selection };
}

/**
 * The words on the selection after a sentence, for a read with no code to give:
 *   none → "";  lines 4 to 9 → "; lines 4-9 selected"
 */
function describeSelected(selection: LineRange | null): string {
	if (selection === null) return "";
	return `; lines ${selection.start}-${selection.end} selected`;
}

/** The code the agent knows of, and what it last read. */
export class LiveCode {
	/** The latest code; null before any. */
	private latest: Code | null = null;
	/** The lines selected in the latest code, as the page last answered; null when none or unknown. */
	private selection: LineRange | null = null;
	/** The code as the agent last read it; null before its first read. */
	private seen: Code | null = null;

	/** A snapshot from the page, which replaces the code before it; it says nothing of a selection. */
	receive(code: Code): void {
		this.latest = code;
		this.selection = null;
	}

	/** The editor as the page answered a read: its code replaces the code before it. */
	receiveEditor(editor: EditorCode): void {
		this.latest = { language: editor.language, code: editor.code };
		this.selection = editor.selection;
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
	 *   same as the last read  → "unchanged since your last read", and "; lines 4-9 selected" if so
	 *   cleared                → "the candidate's python code is empty"
	 *   anything else          → the whole code, its lines numbered, and the lines selected if any
	 */
	readForModel(): Reading {
		if (this.latest === null) return "the candidate has not written any code yet";
		const code = this.latest;
		const seen = this.seen;
		this.seen = code;
		if (seen !== null && isSame(code, seen))
			return `unchanged since your last read${describeSelected(this.selection)}`;
		if (isEmpty(code)) return `the candidate's ${code.language} code is empty`;
		return markSelected(numberCode(code), this.selection);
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
		const received = await safe(async () => CodeSchema.parse(JSON.parse(await reader.readAll())));
		if (received.errored()) return log().warn(received.error(), "ignored a code message");
		code.receive(received.unwrap());
	});
	code.seed(await models.interviews.readCode(interviewId));
	return code;
}

/** The candidate in the room: a person, never the recording's Egress or another agent. */
function findCandidate(room: Room): RemoteParticipant | undefined {
	return [...room.remoteParticipants.values()].find(
		(participant) => participant.kind === ParticipantKind.STANDARD,
	);
}

/**
 * The candidate's editor as it is on their screen now, asked of their page (READ_CODE_METHOD); null
 * when the page cannot answer: no candidate in the room, no answer within ASK_TIMEOUT_MS, or one
 * that is not an editor's code. A page that fails is logged, as the model then reads the last
 * snapshot.
 */
export async function askEditor(room: Room): Promise<EditorCode | null> {
	const candidate = findCandidate(room);
	const local = room.localParticipant;
	if (candidate === undefined || local === undefined) return null;

	/** The page's answer, as it sent it. */
	const answered = await safe(
		local.performRpc({
			destinationIdentity: candidate.identity,
			method: READ_CODE_METHOD,
			payload: "",
			responseTimeout: ASK_TIMEOUT_MS,
		}),
	);
	if (answered.errored()) {
		log().warn(answered.error(), "the candidate's page did not answer a read of its editor");
		return null;
	}

	/** The answer, parsed as an editor's code. */
	const parsed = safe(() => EditorCodeSchema.parse(JSON.parse(answered.unwrap())));
	if (parsed.errored()) {
		log().warn(parsed.error(), "ignored an answer that is not an editor's code");
		return null;
	}
	return parsed.unwrap();
}

/**
 * The tool the model reads the candidate's code with: the editor as their page shows it now, or the
 * last snapshot when the page cannot answer.
 */
export function buildReadSolutionTool(code: LiveCode, room: Room) {
	return llm.tool({
		name: "read-solution",
		description:
			"Read the candidate's code as it is on their screen now. Returns its language, its numbered lines and the lines they selected if any, or a sentence when there is nothing new to read.",
		execute: async () => {
			const editor = await askEditor(room);
			if (editor !== null) code.receiveEditor(editor);
			return code.readForModel();
		},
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
			void safeTell(room, { topic: HIGHLIGHT_TOPIC, message: lines });
			return { shown: true };
		},
	});
}
