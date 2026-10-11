import type { Format } from "@/projects/explainer/format";
import { FPS, words } from "@/projects/explainer/timeline";

export type Logo = "xhire";
export type Part = string | { logo: Logo };

// One caption line: `say` is the transcript's words it covers, in order, which ties the line
// to the voice; `show` is what the viewer reads, with Xhire as its logo and other brands by
// name. `show: null` keeps the line silent where the frame already shows the same words.
// `halves` splits a line too long for the narrow portrait frame into two, each tied to its own
// words, so portrait lines stay at six words or fewer and fit one 48 px line in the safe
// zone's 800 px (captions.tsx).
type Line = { say: string; show: Part[] | null; halves?: [Line, Line] };

const lines: Line[] = [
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

// Frames a line shows before its first word, and holds after its last one at most.
const LEAD = 2;
const HOLD = 12;

export type Cue = { show: Part[]; from: number; to: number };

type Timed = { show: Part[] | null; start: number; end: number };

// The lines a format shows: portrait takes each split line as its two halves.
// Example: "من غير ما فريقك يضيّع وقته على حد مش مناسب" (9 words) is one landscape line and
// two portrait ones, "من غير ما فريقك يضيّع وقته" then "على حد مش مناسب".
function linesFor(format: Format): Line[] {
	if (format === "landscape") return lines;
	return lines.flatMap((line) => line.halves ?? [line]);
}

// Walks the transcript once, line by line, so a line that drifts from the voice fails loudly
// instead of showing at the wrong time.
function timeLines(format: Format): Timed[] {
	let cursor = 0;
	return linesFor(format).map((line) => {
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

// Every visible line of a format in film frames. A line holds until just before the next one
// starts.
function cuesFor(format: Format): Cue[] {
	return timeLines(format).flatMap((line, index, all) => {
		if (!line.show) return [];
		const next = all.at(index + 1);
		const from = Math.round(line.start * FPS) - LEAD;
		const end = Math.round(line.end * FPS) + HOLD;
		const to = next ? Math.min(end, Math.round(next.start * FPS) - LEAD - 1) : end;
		return [{ show: line.show, from, to }];
	});
}

export const cues: Record<Format, Cue[]> = {
	landscape: cuesFor("landscape"),
	portrait: cuesFor("portrait"),
};
