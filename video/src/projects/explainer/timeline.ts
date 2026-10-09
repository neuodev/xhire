import { z } from "zod";
import transcript from "@/projects/explainer/assets/transcript.json";

export const FPS = 30;

// Each scene's first frame and length in the film, cut in the silences between Ahmed's lines
// (measured in public/explainer/voice.wav). index.tsx repeats the lengths as literals for
// Studio; keep both in step.
//
//   flood       "كنا محتاجين senior software engineer… عدّوا التلتمية"
//   sea         "بحر من CVs، وGitHub، وportfolios… وكله لازم يتراجع"
//   calls       "وبعدها screening calls، واحد واحد"
//   cheaters    "والـ technical task؟ … وهو بيقرا"
//   team        "أربعة من الفريق وقّفوا شغلهم… ناس مش مناسبين"
//   picked      "وفي الآخر؟ اخترنا أوّل حد ينفع… محدش كلّمه أصلًا"
//   screening   "فبنينا إكس هاير. بيقرا كل CV… كل portfolio"
//   call        "واللي يستاهل، بيعمله screening call عن خبرته"
//   assessment  "واللي يعدّيها، بيبعتله technical task… بالـ AI"
//   interviews  "وبعدها live interview… كلهم في نفس الوقت"
//   saved       "من غير ما فريقك يضيّع وقته على حد مش مناسب"
//   pipeline    "عشان توظّف أحسن حد اتقدم… وخد خصم عشرين في المية"
export const scenes = {
	flood: { from: 0, duration: 201 },
	sea: { from: 201, duration: 150 },
	calls: { from: 351, duration: 101 },
	cheaters: { from: 452, duration: 220 },
	team: { from: 672, duration: 122 },
	picked: { from: 794, duration: 226 },
	screening: { from: 1020, duration: 224 },
	call: { from: 1244, duration: 94 },
	assessment: { from: 1338, duration: 150 },
	interviews: { from: 1488, duration: 198 },
	saved: { from: 1686, duration: 113 },
	pipeline: { from: 1799, duration: 293 },
};

export type Scene = keyof typeof scenes;

// The voice-over runs 68.24 s; the end card holds 1.5 s past it so xhire.net can be read.
export const duration = 2092;

const TranscriptSchema = z.array(
	z.strictObject({ word: z.string(), start: z.number(), end: z.number() }),
);

// Ahmed's words as he says them, with their start and end in seconds, in the script's
// spelling without diacritics. The timings come from Whisper's word timestamps, snapped to the
// pauses measured in public/explainer/voice.wav.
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
