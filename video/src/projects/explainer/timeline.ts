import { z } from "zod";
import transcript from "@/projects/explainer/assets/transcript.json";

export const FPS = 30;

// Each scene's first frame and length in the film, cut in the silences between Ahmed's lines.
// index.tsx repeats the lengths as literals for Studio; keep both in step.
export const scenes = {
	flood: { from: 0, duration: 310 },
	queue: { from: 310, duration: 425 },
	cheaters: { from: 735, duration: 220 },
	screening: { from: 955, duration: 217 },
	assessment: { from: 1172, duration: 124 },
	interviews: { from: 1296, duration: 225 },
	calendar: { from: 1521, duration: 105 },
	pipeline: { from: 1626, duration: 252 },
};

export type Scene = keyof typeof scenes;

// The voice-over runs 61.08 s; the end card holds 1.5 s past it so xhire.net can be read.
export const duration = 1878;

const TranscriptSchema = z.array(
	z.strictObject({ word: z.string(), start: z.number(), end: z.number() }),
);

// Ahmed's words as he says them, with their start and end in seconds. The timings were fitted
// to the pauses measured in public/explainer/voice.wav.
export const words = TranscriptSchema.parse(transcript);

export type Spoken = { text: string; from: number; to: number };

function toFrame(seconds: number): number {
	return Math.round(seconds * FPS);
}

// Every word whose start falls inside `scene`, in frames from the scene's own first frame.
export function spoken(scene: Scene): Spoken[] {
	const { from, duration: length } = scenes[scene];
	return words
		.map((entry) => ({
			text: entry.word,
			from: toFrame(entry.start) - from,
			to: toFrame(entry.end) - from,
		}))
		.filter((entry) => entry.from >= 0 && entry.from < length);
}

type WordQuery = { scene: Scene; text: string; nth?: number };

// One word of a scene, as Ahmed says it (`text` is the transcript's spelling). `nth` picks a
// word said more than once in the scene, counting from 1.
export function word({ scene, text, nth = 1 }: WordQuery): Spoken {
	const found = spoken(scene)
		.filter((entry) => entry.text === text)
		.at(nth - 1);
	if (!found) throw new Error(`"${text}" (#${nth}) is not spoken in the ${scene} scene`);
	return found;
}
