import { scenes, word } from "@/projects/explainer/timeline";

const scene = "assessment";

// The first AI-made task is flagged as Ahmed says "ويكشف", the second on "AI". `at` is the
// frame a card stands centred in the gate; its verdict shows one frame later.
const exposed = word({ scene, text: "ويكشف" }).from - 2;
const caught = word({ scene, text: "AI" }).from - 2;

// The files arrive in the cards as he says "بيبعتله", the label on "technical task".
export const sent = word({ scene, text: "بيبعتله" }).from - 2;
export const titled = word({ scene, text: "technical" }).from - 2;

// The scene's content fades to the plain canvas over its last frames.
export const fade = { from: scenes.assessment.duration - 6, to: scenes.assessment.duration };

// Frames for each step of a card's trip.
export const STEPS = {
	// From the queue's front to the gate's centre.
	travel: 6,
	// Centred in the gate, before leaving it.
	hold: 3,
	// Out of the gate to the column's top slot.
	exit: 7,
	// The column's cards moving down a slot to make room.
	push: 5,
	// A flagged card falling out.
	drop: 8,
	// The verdict mark appearing.
	verdict: 5,
	// The scan line sweeping across, ending as the verdict shows.
	scan: 4,
};

export type Submission = { file: string; name: string; at: number } & (
	| { verdict: "genuine" }
	| { verdict: "ai"; tilt: number }
);

// The candidates' submissions, front of the queue first. The rhythm is steady, with a short
// pause after the first flagged card so the next one never meets it falling. "ويكشف" and "AI"
// are close, so only one card passes between the two flagged ones.
export const submissions: Submission[] = [
	{ file: "solve.ts", name: "منى خالد", at: exposed - 33, verdict: "genuine" },
	{ file: "main.go", name: "عمر سامي", at: exposed - 22, verdict: "genuine" },
	{ file: "index.ts", name: "سارة نبيل", at: exposed - 11, verdict: "genuine" },
	{ file: "app.py", name: "ياسين علي", at: exposed, verdict: "ai", tilt: -7 },
	{ file: "server.go", name: "كريم حسن", at: caught - 9, verdict: "genuine" },
	{ file: "graph.py", name: "نور طارق", at: caught, verdict: "ai", tilt: 6 },
];

const last = submissions.at(-1);
if (!last) throw new Error("The assessment scene needs at least one submission");

// The queue is empty once its last card leaves for the gate.
export const emptied = last.at - STEPS.travel;
