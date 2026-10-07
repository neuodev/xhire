import { FPS, words } from "@/projects/explainer/timeline";

export type Logo = "xhire";
export type Part = string | { logo: Logo };

// One caption line: `say` is the transcript's words it covers, in order, which ties the line
// to the voice; `show` is what the viewer reads, with Xhire as its logo and other brands by
// name. `show: null` keeps the line silent where the frame already shows the same words.
type Line = { say: string; show: Part[] | null };

const lines: Line[] = [
	{ say: "كنا محتاجين سينيور software engineer", show: ["كنا محتاجين senior software engineer"] },
	{ say: "نزلنا الاعلان على لينكد ان", show: ["نزّلنا الإعلان على LinkedIn"] },
	{ say: "والمتقدمين عدوا ال300", show: ["والمتقدمين عدّوا الـ 300"] },
	{ say: "بس المشكلة ما كانتش في العدد", show: ["بس المشكلة ماكانتش في العدد"] },
	{ say: "المشكلة في الحسبة", show: null },
	{ say: "ضيعنا وقت كتير نراجع CVs وجيتهاب", show: ["ضيّعنا وقت كتير نراجع CVs وGitHub"] },
	{ say: "ناس مش مناسبين اصلا", show: ["ناس مش مناسبين أصلًا"] },
	{ say: "وبعدها 4 من الفريق", show: ["وبعدها 4 من الفريق"] },
	{ say: "7 انترفيوز في الاسبوع", show: ["7 interviews في الأسبوع"] },
	{ say: "كل انترفيو ساعة", show: ["كل interview ساعة"] },
	{ say: "وفضلنا كدة اكتر من شهر", show: ["وفضلنا كده أكتر من شهر"] },
	{ say: "وبرضو قابلنا اقل من 10٪", show: ["وبرضه قابلنا أقل من 10%"] },
	{ say: "واخترنا اول حد ينفع", show: ["واخترنا أول حد ينفع"] },
	{ say: "على القد", show: null },
	{ say: "واحسن واحد", show: ["وأحسن واحد؟"] },
	{ say: "يمكن محدش كلمه اصلا", show: ["يمكن محدش كلّمه أصلًا"] },
	{ say: "واللي قابلناهم", show: ["واللي قابلناهم؟"] },
	{ say: "كتير منهم كان الـ AI بيجاوب عنهم", show: ["كتير منهم كان الـ AI بيجاوب عنهم"] },
	{ say: "في التاسك", show: ["في الـ task"] },
	{ say: "وحتى في الانترفيو نفسه", show: ["وحتى في الـ interview نفسه"] },
	{ say: "فبنينا XHire", show: ["فبنينا ", { logo: "xhire" }] },
	{ say: "بيقرا كل CV", show: ["بيقرا كل CV"] },
	{
		say: "ويدخل على جيت هاب ولينكد ان",
		show: ["ويدخل على GitHub وLinkedIn"],
	},
	{ say: "ويراجع كل حاجة في الـ portfolio", show: ["ويراجع كل حاجة في الـ portfolio"] },
	{ say: "واللي يستاهل بيبعتله technical task", show: ["واللي يستاهل بيبعتله technical task"] },
	{ say: "ويكشف لو اتحل بالـ AI", show: ["ويكشف لو اتحل بالـ AI"] },
	{
		say: "وبعدها بيعمل live interview مع اللي عدى",
		show: ["وبعدها بيعمل live interview مع اللي عدّى"],
	},
	{ say: "بالعربي او بالانجليزي", show: ["بالعربي أو بالإنجليزي"] },
	{ say: "ومش واحد ورا التاني", show: ["ومش واحد ورا التاني"] },
	{ say: "كلهم في نفس الوقت", show: ["كلهم في نفس الوقت"] },
	{ say: "اللي كان هياخد مننا 7 اسابيع", show: ["اللي كان هياخد مننا 7 أسابيع"] },
	{ say: "بقى ميعاد واحد", show: ["بقى ميعاد واحد"] },
	{ say: "عشان توظف احسن حد اتقدم", show: ["عشان توظّف أحسن حد اتقدّم"] },
	{ say: "مش اول حد لحقت تكلمه", show: ["مش أول حد لحقت تكلّمه"] },
	{ say: "سجل في الويتلست على xhire.net", show: null },
];

// Frames a line shows before its first word, and holds after its last one at most.
const LEAD = 2;
const HOLD = 12;

export type Cue = { show: Part[]; from: number; to: number };

type Timed = { show: Part[] | null; start: number; end: number };

// Walks the transcript once, line by line, so a line that drifts from the voice fails loudly
// instead of showing at the wrong time.
function timeLines(): Timed[] {
	let cursor = 0;
	return lines.map((line) => {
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

// Every visible line in film frames. A line holds until just before the next one starts.
export const cues: Cue[] = timeLines().flatMap((line, index, all) => {
	if (!line.show) return [];
	const next = all.at(index + 1);
	const from = Math.round(line.start * FPS) - LEAD;
	const end = Math.round(line.end * FPS) + HOLD;
	const to = next ? Math.min(end, Math.round(next.start * FPS) - LEAD - 1) : end;
	return [{ show: line.show, from, to }];
});
