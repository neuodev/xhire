import type { Format } from "@/projects/explainer/format";
import type { Language } from "@/projects/explainer/language";
import { FPS, wordsOf } from "@/projects/explainer/timeline";

export type Logo = "xhire";
export type Part = string | { logo: Logo };

/**
 * One caption line: `say` is the transcript's words it covers, in order, which ties the line
 * to the voice; `show` is what the viewer reads, with Xhire as its logo and other brands by
 * name. `show: null` keeps the line silent where the frame already shows the same words.
 * `halves` splits a line too long for the narrow portrait frame into two, each tied to its own
 * words, so portrait lines stay at six words or fewer and fit one 48 px line in the safe
 * zone's 800 px (captions.tsx).
 */
type Line = { say: string; show: Part[] | null; halves?: [Line, Line] };

const arabic: Line[] = [
	{
		say: "كنا محتاجين senior software engineer",
		show: ["كنا محتاجين senior software engineer"],
		halves: [
			{ say: "كنا محتاجين", show: ["كنا محتاجين"] },
			{ say: "senior software engineer", show: ["senior software engineer"] },
		],
	},
	{ say: "نزلنا الإعلان على LinkedIn", show: ["نزّلنا الإعلان على LinkedIn"] },
	{ say: "والمتقدمين عدوا التلتمية", show: ["والمتقدمين عدّوا الـ 300"] },
	{ say: "CVs وGitHub وportfolios", show: ["CVs، وGitHub، وportfolios"] },
	{ say: "وكله لازم يتراجع", show: ["وكله لازم يتراجع"] },
	{ say: "وبعدها screening calls واحد واحد", show: ["وبعدها screening calls، واحد واحد"] },
	{ say: "والـ technical task", show: ["والـ technical task؟"] },
	{ say: "راجع محلول بالـ AI", show: ["راجع محلول بالـ AI"] },
	{ say: "وفي الـ interview", show: ["وفي الـ interview؟"] },
	{ say: "الـ AI بيجاوب وهو بيقرا", show: ["الـ AI بيجاوب، وهو بيقرا"] },
	{ say: "أربعة من الفريق وقفوا شغلهم", show: ["أربعة من الفريق وقّفوا شغلهم"] },
	{ say: "عشان يقابلوا ناس مش مناسبين", show: ["عشان يقابلوا ناس مش مناسبين"] },
	{ say: "وفي الآخر", show: ["وفي الآخر؟"] },
	{ say: "اخترنا أول حد ينفع", show: ["اخترنا أول حد ينفع"] },
	{ say: "على القد", show: null },
	{ say: "وأحسن واحد", show: ["وأحسن واحد؟"] },
	{ say: "يمكن محدش كلمه أصلا", show: ["يمكن محدش كلّمه أصلًا"] },
	{ say: "فبنينا إكس هاير", show: ["فبنينا ", { logo: "xhire" }] },
	{ say: "بيقرا كل CV", show: ["بيقرا كل CV"] },
	{ say: "ويدخل على GitHub وLinkedIn", show: ["ويدخل على GitHub وLinkedIn"] },
	{ say: "ويراجع كل portfolio", show: ["ويراجع كل portfolio"] },
	{
		say: "واللي يستاهل بيعمله screening call عن خبرته",
		show: ["واللي يستاهل، بيعمله screening call عن خبرته"],
		halves: [
			{ say: "واللي يستاهل", show: ["واللي يستاهل،"] },
			{ say: "بيعمله screening call عن خبرته", show: ["بيعمله screening call عن خبرته"] },
		],
	},
	{ say: "واللي يعديها بيبعتله technical task", show: ["واللي يعدّيها، بيبعتله technical task"] },
	{ say: "ويكشف لو اتحل بالـ AI", show: ["ويكشف لو اتحل بالـ AI"] },
	{ say: "وبعدها live interview", show: ["وبعدها live interview"] },
	{ say: "بالعربي أو بالإنجليزي", show: ["بالعربي أو بالإنجليزي"] },
	{ say: "ومش واحد ورا التاني", show: ["ومش واحد ورا التاني"] },
	{ say: "كلهم في نفس الوقت", show: ["كلهم في نفس الوقت"] },
	{
		say: "من غير ما فريقك يضيع وقته على حد مش مناسب",
		show: ["من غير ما فريقك يضيّع وقته على حد مش مناسب"],
		halves: [
			{ say: "من غير ما فريقك يضيع وقته", show: ["من غير ما فريقك يضيّع وقته"] },
			{ say: "على حد مش مناسب", show: ["على حد مش مناسب"] },
		],
	},
	{ say: "عشان توظف أحسن حد اتقدم", show: ["عشان توظّف أحسن حد اتقدّم"] },
	{ say: "مش أول حد لحقت تكلمه", show: ["مش أول حد لحقت تكلّمه"] },
	{ say: "سجل في الـ waitlist على إكس هاير دوت نت", show: null },
	{ say: "وخد خصم عشرين في المية", show: null },
];

/**
 * The same lines in English. Lines longer than a landscape caption holds comfortably are cut
 * into two lines for every format ("…about their experience", "…on someone who isn't a fit").
 */
const english: Line[] = [
	{
		say: "We needed a senior software engineer",
		show: ["We needed a senior software engineer"],
		halves: [
			{ say: "We needed a senior", show: ["We needed a senior"] },
			{ say: "software engineer", show: ["software engineer"] },
		],
	},
	{ say: "We posted the job on LinkedIn", show: ["We posted the job on LinkedIn"] },
	{ say: "and over 300 people applied", show: ["and over 300 people applied"] },
	{
		say: "A sea of CVs GitHub profiles and portfolios",
		show: ["A sea of CVs, GitHub profiles, and portfolios"],
		halves: [
			{ say: "A sea of CVs", show: ["A sea of CVs,"] },
			{ say: "GitHub profiles and portfolios", show: ["GitHub profiles, and portfolios"] },
		],
	},
	{ say: "And everyone had to be reviewed", show: ["And every one had to be reviewed"] },
	{
		say: "Then came the screening calls one by one",
		show: ["Then came the screening calls, one by one"],
		halves: [
			{ say: "Then came the screening calls", show: ["Then came the screening calls,"] },
			{ say: "one by one", show: ["one by one"] },
		],
	},
	{ say: "The technical task", show: ["The technical task?"] },
	{ say: "Solved by AI", show: ["Solved by AI"] },
	{ say: "The interview", show: ["The interview?"] },
	{
		say: "The AI answers and they just read it out",
		show: ["The AI answers, and they just read it out"],
		halves: [
			{ say: "The AI answers", show: ["The AI answers,"] },
			{ say: "and they just read it out", show: ["and they just read it out"] },
		],
	},
	{
		say: "Four people on our team stopped their work",
		show: ["Four people on our team stopped their work"],
		halves: [
			{ say: "Four people on our team", show: ["Four people on our team"] },
			{ say: "stopped their work", show: ["stopped their work"] },
		],
	},
	{
		say: "To interview people who were never a fit",
		show: ["to interview people who were never a fit"],
		halves: [
			{ say: "To interview people", show: ["to interview people"] },
			{ say: "who were never a fit", show: ["who were never a fit"] },
		],
	},
	{ say: "And in the end", show: ["And in the end?"] },
	{
		say: "we hired the first one who was good enough",
		show: ["We hired the first one who was good enough"],
		halves: [
			{ say: "we hired the first one", show: ["We hired the first one"] },
			{ say: "who was good enough", show: ["who was good enough"] },
		],
	},
	{ say: "Barely", show: null },
	{ say: "And the best one", show: ["And the best one?"] },
	{ say: "Maybe nobody ever called them", show: ["Maybe nobody ever called them"] },
	{ say: "So we built Xhire", show: ["So we built ", { logo: "xhire" }] },
	{ say: "It reads every CV", show: ["It reads every CV"] },
	{ say: "checks GitHub and LinkedIn", show: ["checks GitHub and LinkedIn"] },
	{ say: "and reviews every portfolio", show: ["and reviews every portfolio"] },
	{
		say: "Whoever deserves it gets a screening call",
		show: ["Whoever deserves it gets a screening call"],
		halves: [
			{ say: "Whoever deserves it", show: ["Whoever deserves it"] },
			{ say: "gets a screening call", show: ["gets a screening call"] },
		],
	},
	{ say: "about their experience", show: ["about their experience"] },
	{
		say: "Whoever passes gets a technical task",
		show: ["Whoever passes gets a technical task"],
		halves: [
			{ say: "Whoever passes", show: ["Whoever passes"] },
			{ say: "gets a technical task", show: ["gets a technical task"] },
		],
	},
	{
		say: "And it catches it if AI solved it",
		show: ["and it catches it if AI solved it"],
		halves: [
			{ say: "And it catches it", show: ["and it catches it"] },
			{ say: "if AI solved it", show: ["if AI solved it"] },
		],
	},
	{ say: "Then a live interview", show: ["Then a live interview"] },
	{ say: "in Arabic or English", show: ["in Arabic or English"] },
	{ say: "And not one after another", show: ["And not one after another"] },
	{
		say: "All of them At the same time",
		show: ["all of them, at the same time"],
		halves: [
			{ say: "All of them", show: ["all of them,"] },
			{ say: "At the same time", show: ["at the same time"] },
		],
	},
	{ say: "Without your team losing an hour", show: ["Without your team losing an hour"] },
	{ say: "on someone who isn't a fit", show: ["on someone who isn't a fit"] },
	{
		say: "So you hire the best person who applied",
		show: ["So you hire the best person who applied"],
		halves: [
			{ say: "So you hire", show: ["So you hire"] },
			{ say: "the best person who applied", show: ["the best person who applied"] },
		],
	},
	{
		say: "Not the first one you got around to calling",
		show: ["not the first one you got around to calling"],
		halves: [
			{ say: "Not the first one", show: ["not the first one"] },
			{ say: "you got around to calling", show: ["you got around to calling"] },
		],
	},
	{ say: "Join the waitlist at xhire.net", show: null },
	{ say: "and get 20% off", show: null },
];

const LINES: Record<Language, Line[]> = { ar: arabic, en: english };

/** Frames a line shows before its first word, and holds after its last one at most. */
const LEAD = 2;
/** Frames a line holds after its last word, at most. */
const HOLD = 12;

export type Cue = { show: Part[]; from: number; to: number };

type Timed = { show: Part[] | null; start: number; end: number };

type Version = { format: Format; language: Language };

/**
 * The lines a version shows: portrait takes each split line as its two halves.
 * Example: "من غير ما فريقك يضيّع وقته على حد مش مناسب" (9 words) is one landscape line and
 * two portrait ones, "من غير ما فريقك يضيّع وقته" then "على حد مش مناسب".
 */
function linesFor({ format, language }: Version): Line[] {
	const lines = LINES[language];
	if (format === "landscape") return lines;
	return lines.flatMap((line) => line.halves ?? [line]);
}

/**
 * Walks the transcript once, line by line, so a line that drifts from the voice fails loudly
 * instead of showing at the wrong time.
 */
function timeLines(version: Version): Timed[] {
	const words = wordsOf(version.language);
	let cursor = 0;
	return linesFor(version).map((line) => {
		const said = line.say.split(" ");
		const covered = words.slice(cursor, cursor + said.length);
		const first = covered.at(0);
		const last = covered.at(-1);
		const heard = covered.map((entry) => entry.word).join(" ");
		if (!first || !last || heard !== line.say) {
			throw new Error(`Caption "${line.say}" does not match the transcript ("${heard}")`);
		}
		cursor += said.length;
		return { show: line.show, start: first.start, end: last.end };
	});
}

/**
 * Every visible line of a version in film frames. A line holds until just before the next one
 * starts.
 */
function cuesFor(version: Version): Cue[] {
	return timeLines(version).flatMap((line, index, all) => {
		if (!line.show) return [];
		const next = all.at(index + 1);
		const from = Math.round(line.start * FPS) - LEAD;
		const end = Math.round(line.end * FPS) + HOLD;
		const to = next ? Math.min(end, Math.round(next.start * FPS) - LEAD - 1) : end;
		return [{ show: line.show, from, to }];
	});
}

export const cues: Record<Language, Record<Format, Cue[]>> = {
	ar: {
		landscape: cuesFor({ format: "landscape", language: "ar" }),
		portrait: cuesFor({ format: "portrait", language: "ar" }),
	},
	en: {
		landscape: cuesFor({ format: "landscape", language: "en" }),
		portrait: cuesFor({ format: "portrait", language: "en" }),
	},
};
