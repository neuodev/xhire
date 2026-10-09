import { scenes, word } from "@/projects/explainer/timeline";

const scene = "assessment";

// The poor task (AI-made, and it shows) is flagged as Ahmed says "ويكشف"; the last genuine one
// passes on "AI". `at` is the frame a card stands centred in the gate; its verdict shows one
// frame later.
const exposed = word({ scene, text: "ويكشف" }).from - 2;
const last = word({ scene, text: "AI" }).from - 2;

// The files arrive in the cards as he says "بيبعتله".
export const sent = word({ scene, text: "بيبعتله" }).from - 2;

// The scene's content fades to the plain canvas over its last frames.
export const fade = { from: scenes.assessment.duration - 6, to: scenes.assessment.duration };

// Frames for each step of a card's trip.
export const STEPS = {
	// From the queue's front to the gate's centre.
	travel: 10,
	// Centred in the gate, before leaving it.
	hold: 6,
	// Out of the gate to the column's top slot.
	exit: 10,
	// The column's cards moving down a slot to make room.
	push: 8,
	// A flagged card falling out.
	drop: 12,
	// The verdict mark appearing.
	verdict: 6,
	// The scan line sweeping across, ending as the verdict shows.
	scan: 8,
};

export type Submission = { file: string; name: string; at: number } & (
	| { verdict: "genuine" }
	| { verdict: "poor"; tilt: number }
);

// Cards stand in the gate `PACE` frames apart: one card's travel and hold, so each has left
// the gate before the next arrives and the eye follows one card at a time.
const PACE = STEPS.travel + STEPS.hold;

// The candidates' submissions, front of the queue first: two genuine ones once the files have
// arrived (frames 58 and 74), the poor one on "ويكشف" (90), and a genuine one on "AI" (116),
// after the poor one has fallen clear.
export const submissions: Submission[] = [
	{ file: "solve.ts", name: "منى خالد", at: exposed - 2 * PACE, verdict: "genuine" },
	{ file: "main.go", name: "عمر سامي", at: exposed - PACE, verdict: "genuine" },
	{ file: "app.py", name: "ياسين علي", at: exposed, verdict: "poor", tilt: -7 },
	{ file: "server.go", name: "كريم حسن", at: last, verdict: "genuine" },
];

const final = submissions.at(-1);
if (!final) throw new Error("The assessment scene needs at least one submission");

// The queue is empty once its last card leaves for the gate.
export const emptied = final.at - STEPS.travel;
