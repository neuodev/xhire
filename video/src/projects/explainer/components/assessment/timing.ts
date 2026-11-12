import { type Language, localized } from "@/projects/explainer/language";
import { type Said, scenesFor, word } from "@/projects/explainer/timeline";

/** Where a word of the scene starts in `language`, in frames from the scene's first frame. */
function at({ said, language }: { said: Said; language: Language }): number {
	return word({ scene: "assessment", said, language }).from;
}

/**
 * The poor task (AI-made, and it shows) is flagged as the voice says "ويكشف" ("catches"); the
 * last genuine one passes on "AI". `at` is the frame a card stands centred in the gate; its
 * verdict shows one frame later.
 */
const moments = localized((language) => ({
	exposed: at({ said: { ar: "ويكشف", en: "catches" }, language }) - 2,
	last: at({ said: { ar: "AI", en: "AI" }, language }) - 2,
	// The files arrive in the cards as the voice says "بيبعتله" ("gets a technical task").
	sent: at({ said: { ar: "بيبعتله", en: "gets" }, language }) - 2,
	// The scene's content fades to the plain canvas over its last frames.
	fade: {
		from: scenesFor(language).assessment.duration - 6,
		to: scenesFor(language).assessment.duration,
	},
}));

/** The frame the files arrive in the cards. */
export function sent(): number {
	return moments.sent;
}

export const fade = localized(() => moments.fade);

/** Frames for each step of a card's trip. */
export const STEPS = {
	/** From the queue's front to the gate's centre. */
	travel: 10,
	/** Centred in the gate, before leaving it. */
	hold: 6,
	/** Out of the gate to the column's top slot. */
	exit: 10,
	/** The column's cards moving down a slot to make room. */
	push: 8,
	/** A flagged card falling out. */
	drop: 12,
	/** The verdict mark appearing. */
	verdict: 6,
	/** The scan line sweeping across, ending as the verdict shows. */
	scan: 8,
};

export type Submission = { file: string; name: string; at: number } & (
	| { verdict: "genuine" }
	| { verdict: "poor"; tilt: number }
);

/**
 * Cards stand in the gate `PACE` frames apart: one card's travel and hold, so each has left
 * the gate before the next arrives and the eye follows one card at a time.
 */
const PACE = STEPS.travel + STEPS.hold;

/**
 * The candidates' submissions, front of the queue first: two genuine ones once the files have
 * arrived (frames 58 and 74), the poor one on "ويكشف" (90), and a genuine one on "AI" (116),
 * after the poor one has fallen clear.
 * In English the names are written in Latin letters, and the poor card tips the other way, as
 * it falls out of the mirrored lane.
 */
const NAMES: Record<Language, [string, string, string, string]> = {
	ar: ["زياد خالد", "عمر سامي", "ياسين علي", "كريم حسن"],
	en: ["Ziad Khaled", "Omar Samy", "Yassin Ali", "Karim Hassan"],
};

export const submissions = localized((language): Submission[] => {
	const { exposed, last } = moments;
	const [ziad, omar, yassin, karim] = NAMES[language];
	return [
		{ file: "solve.ts", name: ziad, at: exposed - 2 * PACE, verdict: "genuine" },
		{ file: "main.go", name: omar, at: exposed - PACE, verdict: "genuine" },
		{
			file: "app.py",
			name: yassin,
			at: exposed,
			verdict: "poor",
			tilt: language === "ar" ? -7 : 7,
		},
		{ file: "server.go", name: karim, at: last, verdict: "genuine" },
	];
});

/** The queue is empty once its last card leaves for the gate. */
export function emptied(): number {
	const final = submissions.at(-1);
	if (!final) throw new Error("The assessment scene needs at least one submission");
	return final.at - STEPS.travel;
}
