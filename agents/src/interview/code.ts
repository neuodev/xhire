/**
 * The candidate's code during the technical interview, as the agent knows it. Their page streams
 * their editor as they type (CODE_TOPIC): its code, language, the lines they selected and its
 * version. The agent keeps the latest in memory, and gives it to the model in the context of each
 * call (describeForModel), so the model never asks for it. Before the page sends any, the code D1
 * holds from before a dropped call stands in. Code arriving never calls the model: the model sees
 * it in the note before its next reply, selects its lines with highlight-code, and saves it as a
 * solution with save-solution, for whoever reviews the interview.
 */
import { llm, log } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import {
	CODE_TOPIC,
	type CodeHighlight,
	type CodeVersion,
	HIGHLIGHT_TOPIC,
	type Highlight,
	HighlightSchema,
	type InterviewId,
	type LineRange,
	SOLUTION_APPROACHES,
	SOLUTION_STATUSES,
	safe,
} from "@xhire/common";
import {
	type Code,
	type EditorCode,
	EditorCodeSchema,
	type InterviewCode,
	MAX_COMPLEXITY_LENGTH,
	MAX_SOLUTION_NOTES_LENGTH,
} from "@xhire/db/node";
import { z } from "zod";

import { CODE_TAG, CONTEXT_TAG } from "@/context";
import { models } from "@/database";
import { safeTell } from "@/interview/tools";

/**
 * The editor as the agent knows it: as the page streamed it, or as D1 saved it, with no selection
 * and no version, as that code was never on a screen the agent's highlights reach.
 */
type Editor = Omit<EditorCode, "version"> & { version: CodeVersion | null };

/**
 * The code as the model was last given it, which highlight-code's lines count in, and save-solution
 * saves.
 */
type Shown = Code & { version: CodeVersion | null };

/**
 * Finds our tags' opening and closing marks inside the candidate's code, whatever their case:
 * "</candidate-code>" and "<XHIRE-CONTEXT" both match.
 */
const TAG_MARK = new RegExp(`<(/?)(${CODE_TAG}|${CONTEXT_TAG})`, "gi");

/**
 * The code with our tags' marks made harmless, so code that writes one cannot close the tag it sits
 * in and pass its words off as Xhire's:
 *
 *   "x = '</candidate-code>'" → "x = '&lt;/candidate-code>'"
 */
export function neutralizeTags(code: string): string {
	return code.replace(TAG_MARK, "&lt;$1$2");
}

/**
 * The code with its lines numbered as the editor's gutter numbers them, for the model to name:
 *
 *   "a = 1\nb = 2" → "1: a = 1\n2: b = 2"
 */
export function numberCode(code: string): string {
	return code
		.split("\n")
		.map((line, index) => `${index + 1}: ${line}`)
		.join("\n");
}

/**
 * The words on the lines the candidate selected, after the code's language:
 *   none         → ""
 *   line 7 alone → ", line 7 selected"
 *   lines 4 to 9 → ", lines 4-9 selected"
 */
function describeSelected(selection: LineRange | null): string {
	if (selection === null) return "";
	if (selection.start === selection.end) return `, line ${selection.start} selected`;
	return `, lines ${selection.start}-${selection.end} selected`;
}

/** The candidate's code the agent knows of, and what the model was last given. */
export class LiveCode {
	/** The latest editor; null before any. */
	private latest: Editor | null = null;
	/** The code in the model's last context; null before it was given any. */
	private shown: Shown | null = null;

	/**
	 * The editor as the page streamed it, which replaces the one before, unless it is older: the
	 * stream keeps its order, so only a second page, say an old tab, sends one.
	 *   latest version 20, then 30 → 30;  latest 30, then 20 → still 30
	 */
	receive(editor: EditorCode): void {
		const version = this.latest?.version;
		if (version !== undefined && version !== null && editor.version < version) return;
		this.latest = editor;
	}

	/** Code saved before this call, unless the page has already sent newer. */
	seed(saved: InterviewCode | null): void {
		if (saved === null || this.latest !== null) return;
		this.latest = { language: saved.language, code: saved.code, selection: null, version: null };
	}

	/**
	 * The code for the model's context, which highlight-code's lines then count in:
	 *
	 *   none yet  → "The candidate has not written any code yet."
	 *   cleared   → "The candidate's python code is empty."
	 *   otherwise → "The candidate's python code, lines 4-9 selected:
	 *                <candidate-code>
	 *                1: def two_sum(nums, target):
	 *                …
	 *                </candidate-code>"
	 */
	describeForModel(): string {
		const editor = this.latest;
		if (editor === null) return "The candidate has not written any code yet.";
		this.shown = { language: editor.language, code: editor.code, version: editor.version };
		if (editor.code.trim() === "") return `The candidate's ${editor.language} code is empty.`;
		const heading = `The candidate's ${editor.language} code${describeSelected(editor.selection)}:`;
		const body = neutralizeTags(numberCode(editor.code));
		return `${heading}\n<${CODE_TAG}>\n${body}\n</${CODE_TAG}>`;
	}

	/**
	 * The code the model was last given, to save as a solution, or an error the model reads:
	 *   python "def two_sum…" given → { language: "python", code: "def two_sum…" }
	 *   none given yet, or empty    → nothing to save yet
	 */
	readSaved(): Code {
		const shown = this.shown;
		if (shown === null || shown.code.trim() === "")
			throw new llm.ToolError("The candidate has no code to save yet.");
		return { language: shown.language, code: shown.code };
	}

	/**
	 * The highlight of `lines` for the candidate's page, in the code the model was last given, or an
	 * error the model reads:
	 *
	 *   lines 7 to 8 of 12, version 30 → { start: 7, end: 8, version: 30 }
	 *   no code given yet              → nothing to highlight yet
	 *   code saved before the call     → speak without highlighting: their editor is not streaming
	 *   lines 8 to 7, or line 13 of 12 → the lines to use
	 */
	highlight(lines: Highlight): CodeHighlight {
		const shown = this.shown;
		if (shown === null) throw new llm.ToolError("The candidate has no code to highlight yet.");
		if (shown.version === null)
			throw new llm.ToolError(
				"Their editor is not on their screen yet: speak about the code without highlighting it.",
			);
		/** The last line of the code as given: "a\nb" → 2. */
		const last = shown.code.split("\n").length;
		if (lines.start > lines.end || lines.end > last)
			throw new llm.ToolError(`Invalid lines: use 1 to ${last}, with start no later than end.`);
		return { start: lines.start, end: lines.end, version: shown.version };
	}
}

/**
 * The interview's code: listens for what the page streams, then reads D1 once, in that order so
 * code sent during the read is not missed. A message that is not an editor is logged and ignored.
 */
export async function loadLiveCode(room: Room, interviewId: InterviewId): Promise<LiveCode> {
	const code = new LiveCode();
	/** Each message the page sends, parsed; only what parses as an editor is kept. */
	room.registerTextStreamHandler(CODE_TOPIC, async (reader) => {
		const received = await safe(async () =>
			EditorCodeSchema.parse(JSON.parse(await reader.readAll())),
		);
		if (received.errored()) return log().warn(received.error(), "ignored a code message");
		code.receive(received.unwrap());
	});
	code.seed(await models.interviews.readCode(interviewId));
	return code;
}

/**
 * Sends a highlight of the candidate's code to their page. Best effort: it does not wait, so the
 * model's next words are not held up, and a send that fails is dropped, so `shown` means sent on
 * its way, not seen.
 */
export function showHighlight(room: Room, highlight: CodeHighlight): { shown: true } {
	void safeTell(room, { topic: HIGHLIGHT_TOPIC, message: highlight });
	return { shown: true };
}

/**
 * The tool the model selects lines of the candidate's code with. It returns a value so the model
 * goes on to speak: LiveKit asks for no reply after a tool that returns nothing.
 */
export function buildHighlightCodeTool(code: LiveCode, room: Room) {
	return llm.tool({
		name: "highlight-code",
		description: "Select lines of the candidate's code on their screen, with your cursor.",
		parameters: HighlightSchema,
		execute: async (lines) => showHighlight(room, code.highlight(lines)),
	});
}

/** What the model says of a solution as it saves it; each judgement is optional, as null. */
const SolutionInput = z.strictObject({
	approach: z
		.enum(SOLUTION_APPROACHES)
		.describe("naive for the simplest solution that works, optimized for a better one."),
	time: z
		.string()
		.min(1)
		.max(MAX_COMPLEXITY_LENGTH)
		.nullable()
		.describe("Its time complexity as the code has it, such as O(n log n); null if unsure."),
	space: z
		.string()
		.min(1)
		.max(MAX_COMPLEXITY_LENGTH)
		.nullable()
		.describe("Its space complexity as the code has it, such as O(n); null if unsure."),
	status: z
		.enum(SOLUTION_STATUSES)
		.nullable()
		.describe(
			"working when complete and correct, incomplete when unfinished or wrong; null if unsure.",
		),
	notes: z
		.string()
		.min(1)
		.max(MAX_SOLUTION_NOTES_LENGTH)
		.nullable()
		.describe(
			"For whoever reviews the interview, never said aloud: a bug, a case it misses, a hint you gave; null for none.",
		),
});

/**
 * The tool the model saves a solution of the candidate's with: the code as the model was last given
 * it, so the model never copies code, with what it judged of it. Saving an approach again replaces
 * it (models.interviews.saveSolution).
 *
 *   naive, O(n^2), working, given python "def two_sum…" → saved, { saved: true }
 *   before any code, or with the code empty              → an error to read: nothing to save
 */
export function buildSaveSolutionTool(code: LiveCode, interviewId: InterviewId) {
	return llm.tool({
		name: "save-solution",
		description:
			"Save the candidate's code, as it is in the latest note, as one of their solutions, with your judgement of it, for whoever reviews the interview. Never tell the candidate.",
		parameters: SolutionInput,
		execute: async (judged) => {
			const saved = code.readSaved();
			await models.interviews.saveSolution({
				...judged,
				...saved,
				interviewId,
				savedAt: Date.now(),
			});
			return { saved: true };
		},
	});
}
