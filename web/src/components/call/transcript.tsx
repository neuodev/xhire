"use client";

import { type ReceivedMessage, useSessionMessages } from "@livekit/components-react";
import { cx } from "class-variance-authority";
import { Mic } from "lucide-react";

/**
 * The call's captions: the agent's latest question and the candidate's live answer to it, on the
 * screening call's stage (Transcript) or in the technical interview's call pane (Caption). Neither
 * is a live region: the call's audio already speaks every word.
 */

/** A line of the call's speech, from either side. */
type Line = Extract<ReceivedMessage, { type: "userTranscript" | "agentTranscript" }>;

/** The agent's latest question, and what the candidate has said since, as one text. */
type Turn = { lines: Line[]; question: Line | undefined; answer: string };

/** Whether a message is speech, not chat. */
function isLine(message: ReceivedMessage): message is Line {
	return message.type === "userTranscript" || message.type === "agentTranscript";
}

/** Whether a line is the agent's. */
function isQuestion(line: Line): boolean {
	return line.type === "agentTranscript";
}

/**
 * The call's turn as it stands. Before the first question, every line is the answer:
 *   agent "Tell me about…", user "Sure.", user "I built…" → question "Tell me about…",
 *     answer "Sure. I built…"
 *   user "Hello." → no question, answer "Hello."
 */
function useTurn(): Turn {
	const lines = useSessionMessages().messages.filter(isLine);
	const answer = lines
		.slice(lines.findLastIndex(isQuestion) + 1)
		.map((line) => line.message)
		.join(" ");
	return { lines, question: lines.findLast(isQuestion), answer };
}

/**
 * The agent's latest question and the candidate's live answer under it; nothing until someone
 * speaks, so the agent stays centred. Each box is a whole number of lines tall and anchored to its
 * bottom, so it shows the last words.
 */
export function Transcript({ shown }: { shown: boolean }) {
	const turn = useTurn();
	if (!shown || turn.lines.length === 0) return null;
	return (
		<section className="flex w-full max-w-sm flex-col gap-4 md:w-96">
			<p
				dir="auto"
				className="flex max-h-[6lh] flex-col justify-end overflow-hidden text-center text-body-lg text-ink md:max-h-[9lh] md:text-start"
			>
				<span>{said(turn.question)}</span>
			</p>
			<Answer text={turn.answer} />
		</section>
	);
}

/** An audio tag of the agent's voice, with the space after it: "[warmly] ". */
const AUDIO_TAG = /\[[^\]]*\]\s*/gu;

/**
 * The agent's words as the candidate hears them, without the audio tags its voice acts on and
 * never says (agents/src/tasks/call.ts); nothing before its first question:
 *   "[warmly] Welcome to the interview."  → "Welcome to the interview."
 *   "Tell me more. [pause] Why?"          → "Tell me more. Why?"
 */
function said(line: Line | undefined): string | null {
	if (line === undefined) return null;
	return line.message.replace(AUDIO_TAG, "").trim();
}

/** What the candidate has said since the question, under a microphone; nothing until they speak. */
function Answer({ text }: { text: string }) {
	if (text === "") return null;
	return (
		<p className="flex items-start gap-2 rounded-lg border border-hairline bg-canvas-elevated px-4 py-3 text-start text-body-md text-body">
			<Mic className="mt-0.5 size-4 shrink-0 text-mute" aria-hidden />
			<span dir="auto" className="flex max-h-[4lh] flex-col justify-end overflow-hidden">
				<span>{text}</span>
			</span>
		</p>
	);
}

/**
 * The turn in the technical interview's call pane, as a chat: the agent's question at the start,
 * beside its mark, and the candidate's answer in a bubble at the end, beside their camera. It
 * fills the pane's height and no more: a shorter pane shows fewer of the answer's last lines.
 */
export function Caption({ shown }: { shown: boolean }) {
	const turn = useTurn();
	if (!shown) return null;
	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 self-stretch">
			<Asked question={turn.question} answering={turn.answer !== ""} />
			<Reply text={turn.answer} />
		</div>
	);
}

/**
 * The agent's question in the pane, its last four lines, or its last two once the candidate
 * answers, so both fit the pane's default 224px: 2 × 20 + 8 + 4 × 20 + 26 = 154 of its 164px.
 */
function Asked({ question, answering }: { question: Line | undefined; answering: boolean }) {
	if (question === undefined) return null;
	return (
		<p
			dir="auto"
			className={cx(
				"flex shrink-0 flex-col justify-end overflow-hidden text-start text-body-md text-ink",
				answering ? "max-h-[2lh]" : "max-h-[4lh]",
			)}
		>
			<span>{said(question)}</span>
		</p>
	);
}

/** The candidate's answer as a bubble at the pane's end, its last four lines; nothing until they speak. */
function Reply({ text }: { text: string }) {
	if (text === "") return null;
	return (
		<p className="flex min-h-0 max-w-4/5 flex-col self-end rounded-lg border border-hairline bg-canvas-elevated px-4 py-3 text-body-md text-body">
			<span dir="auto" className="flex min-h-0 max-h-[4lh] flex-col justify-end overflow-hidden">
				<span>{text}</span>
			</span>
		</p>
	);
}
