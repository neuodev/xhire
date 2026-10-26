import { z } from "zod";
import english from "@/projects/explainer/assets/en/transcript.json";
import arabic from "@/projects/explainer/assets/transcript.json";
import { type Language, localized } from "@/projects/explainer/language";

export const FPS = 30;

export const SCENES = [
	"flood",
	"sea",
	"calls",
	"cheaters",
	"team",
	"picked",
	"screening",
	"call",
	"assessment",
	"interviews",
	"saved",
	"pipeline",
] as const;

export type Scene = (typeof SCENES)[number];

type Cut = { from: number; duration: number };

/**
 * Each scene's first frame and length in the film, per language, cut in the silences between
 * the voice's lines (measured in public/explainer/voice.wav and public/explainer/en/voice.wav).
 * Each scene opens about as long before its first word in English as in Arabic, and never less
 * than 6 frames after the last word of the scene before.
 *
 *   flood       "كنا محتاجين senior software engineer… عدّوا التلتمية"
 *               "We needed a senior software engineer… over 300 people applied"
 *   sea         "بحر من CVs، وGitHub، وportfolios… وكله لازم يتراجع"
 *               "A sea of CVs, GitHub profiles, and portfolios… had to be reviewed"
 *   calls       "وبعدها screening calls، واحد واحد"
 *               "Then came the screening calls, one by one"
 *   cheaters    "والـ technical task؟ … وهو بيقرا"
 *               "The technical task? … they just read it out"
 *   team        "أربعة من الفريق وقّفوا شغلهم… ناس مش مناسبين"
 *               "Four people on our team stopped their work… never a fit"
 *   picked      "وفي الآخر؟ اخترنا أوّل حد ينفع… محدش كلّمه أصلًا"
 *               "And in the end? We hired the first one… nobody ever called them"
 *   screening   "فبنينا إكس هاير. بيقرا كل CV… كل portfolio"
 *               "So we built Xhire. It reads every CV… every portfolio"
 *   call        "واللي يستاهل، بيعمله screening call عن خبرته"
 *               "Whoever deserves it gets a screening call about their experience"
 *   assessment  "واللي يعدّيها، بيبعتله technical task… بالـ AI"
 *               "Whoever passes gets a technical task… if AI solved it"
 *   interviews  "وبعدها live interview… كلهم في نفس الوقت"
 *               "Then a live interview… at the same time"
 *   saved       "من غير ما فريقك يضيّع وقته على حد مش مناسب"
 *               "Without your team losing an hour on someone who isn't a fit"
 *   pipeline    "عشان توظّف أحسن حد اتقدم… وأوّل وظيفة علينا"
 *               "So you hire the best person who applied… your first job is on us"
 *
 * index.tsx reads the lengths from here, so the film and each scene's own composition agree.
 */
const CUTS: Record<Language, Record<Scene, Cut>> = {
	ar: {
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
		pipeline: { from: 1799, duration: 265 },
	},
	en: {
		flood: { from: 0, duration: 200 },
		sea: { from: 200, duration: 221 },
		calls: { from: 421, duration: 75 },
		cheaters: { from: 496, duration: 218 },
		team: { from: 714, duration: 175 },
		picked: { from: 889, duration: 251 },
		screening: { from: 1140, duration: 218 },
		call: { from: 1358, duration: 108 },
		assessment: { from: 1466, duration: 147 },
		interviews: { from: 1613, duration: 226 },
		saved: { from: 1839, duration: 111 },
		pipeline: { from: 1950, duration: 297 },
	},
};

/** The scenes' cuts in the language being drawn (language.ts), for the scenes themselves. */
export const scenes = localized((language) => CUTS[language]);

/** The scenes' cuts in a given language, for Root, which registers every language at once. */
export function scenesFor(language: Language): Record<Scene, Cut> {
	return CUTS[language];
}

/**
 * The whole film in frames. Each voice-over (67.29 s in Arabic, 73.40 s in English) is followed
 * by 1.5 s of end card so the address can be read.
 *   Arabic: 67.29 s x 30 = 2019 frames + 45 = 2064
 *   English: 73.40 s x 30 = 2202 frames + 45 = 2247
 */
export const DURATION: Record<Language, number> = { ar: 2064, en: 2247 };

const TranscriptSchema = z.array(
	z.strictObject({ word: z.string(), start: z.number(), end: z.number() }),
);

type Word = z.infer<typeof TranscriptSchema>[number];

/**
 * Each voice's words as said, with their start and end in seconds. Arabic is in the script's
 * spelling without diacritics; English without punctuation, with "Xhire" as one word. The
 * timings come from Whisper's word timestamps, snapped to the pauses measured in each
 * voice.wav. The calls to action ("سجل… علينا" spliced in at 64.50 s, "Join… on us" at
 * 70.52 s) are timed from their own pauses and dips in loudness instead.
 */
const WORDS: Record<Language, Word[]> = {
	ar: TranscriptSchema.parse(arabic),
	en: TranscriptSchema.parse(english),
};

export function wordsOf(language: Language): Word[] {
	return WORDS[language];
}

export type Spoken = { text: string; from: number; to: number };

function toFrame(seconds: number): number {
	return Math.round(seconds * FPS);
}

/** Every word whose start falls inside `scene`, in frames from the scene's own first frame. */
export function spoken({ scene, language }: { scene: Scene; language: Language }): Spoken[] {
	const { from, duration: length } = CUTS[language][scene];
	return WORDS[language]
		.map((entry) => ({
			text: entry.word,
			from: toFrame(entry.start) - from,
			to: toFrame(entry.end) - from,
		}))
		.filter((entry) => entry.from >= 0 && entry.from < length);
}

/** The same word in each language: { ar: "وبعدها", en: "Then" }. */
export type Said = Record<Language, string>;

type WordQuery = { scene: Scene; said: Said; language: Language; nth?: number };

/**
 * One word of a scene in `language`, as the voice says it (`said` holds each transcript's
 * spelling). `nth` picks a word said more than once in the scene, counting from 1.
 * Example: word({ scene: "calls", said: { ar: "واحد", en: "one" }, language: "en", nth: 2 })
 * is the second "one" of "one by one".
 */
export function word({ scene, said, language, nth = 1 }: WordQuery): Spoken {
	const text = said[language];
	const found = spoken({ scene, language })
		.filter((entry) => entry.text === text)
		.at(nth - 1);
	if (!found) throw new Error(`"${text}" (#${nth}) is not spoken in the ${scene} scene`);
	return found;
}
