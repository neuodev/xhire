import { z } from "zod";
import transcript from "@/projects/explainer/assets/transcript.json";

export const FPS = 30;

// Each scene's first frame and length in the film, cut in the silences between Ahmed's lines.
// index.tsx repeats the lengths as literals for Studio; keep both in step.
export const scenes = {
	flood: { from: 0, duration: 327 },
	queue: { from: 327, duration: 613 },
	cheaters: { from: 940, duration: 185 },
	screening: { from: 1125, duration: 224 },
	assessment: { from: 1349, duration: 147 },
	interviews: { from: 1496, duration: 241 },
	calendar: { from: 1737, duration: 131 },
	pipeline: { from: 1868, duration: 250 },
};

export type Scene = keyof typeof scenes;

// The voice-over runs 69.08 s; the end card holds 1.5 s past it so xhire.net can be read.
export const duration = 2118;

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
