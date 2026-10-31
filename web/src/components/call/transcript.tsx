"use client";

import { type ReceivedMessage, useSessionMessages } from "@livekit/components-react";
import { Mic } from "lucide-react";

/** A line of the call's speech, from either side. */
type Line = Extract<ReceivedMessage, { type: "userTranscript" | "agentTranscript" }>;

/** Whether a message is speech, not chat. */
function isLine(message: ReceivedMessage): message is Line {
	return message.type === "userTranscript" || message.type === "agentTranscript";
}

/** Whether a line is the agent's. */
function isQuestion(line: Line): boolean {
	return line.type === "agentTranscript";
}

/**
 * The agent's latest question and the candidate's live answer to it; nothing until someone
 * speaks, so the agent stays centred. Before the first question, every line is the answer. Each
 * box is a whole number of lines tall and anchored to its bottom, so it shows the last words.
 * Not a live region: the call's audio already speaks every word.
 */
export function Transcript({ shown }: { shown: boolean }) {
	const lines = useSessionMessages().messages.filter(isLine);
	const question = lines.findLast(isQuestion);
	const answer = lines.slice(lines.findLastIndex(isQuestion) + 1);
	if (!shown || lines.length === 0) return null;
	return (
		<section className="flex w-full max-w-sm flex-col gap-4 md:w-96">
			<p
				dir="auto"
				className="flex max-h-[6lh] flex-col justify-end overflow-hidden text-center text-body-lg text-ink md:max-h-[9lh] md:text-start"
			>
				<span>{said(question)}</span>
			</p>
			<Answer lines={answer} />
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
function Answer({ lines }: { lines: Line[] }) {
	const text = lines.map((line) => line.message).join(" ");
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
