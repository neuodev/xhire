import { interpolate, random } from "remotion";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { scenes, word } from "@/projects/explainer/timeline";

function at(text: string) {
	return word({ scene: "queue", text });
}

// When things happen, in frames from the scene's first frame, each on Ahmed's word.
export const beat = {
	enter: 0,
	// "ضيعنا وقت كتير نراجع CVs وجيتهاب ناس مش مناسبين اصلا": the team's hours climb while
	// every CV is read.
	review: { from: at("ضيعنا").from, to: at("اصلا").to },
	// "وبعدها 4 من الفريق": the four people of the team step in.
	team: at("4").from - 2,
	teamLabel: at("الفريق").from - 2,
	// "7 انترفيوز في الاسبوع": week one, one interview at a time.
	firstInterview: at("7").from,
	// "وفضلنا كدة اكتر من شهر": the other three weeks go by fast.
	month: at("وفضلنا").from,
	// The 28th interview lands near the end of "10٪".
	lastInterview: at("10٪").from + 9,
	// "واخترنا": the last one reached steps out of the line.
	chose: at("واخترنا").from - 2,
	// "على القد"
	barely: at("على").from - 2,
	// "واحسن واحد": the long glide back to the best one.
	best: at("واحسن").from - 3,
	// The ring draws as the glide settles, by the end of "واحد".
	bestRing: at("واحد").to - 6,
	end: scenes.queue.duration,
};

// Frames the whole scene takes to fade to the plain canvas at its end.
export const FADE_OUT = 6;

// The interviews: four people, 7 a week, an hour each, over the month.
export const PER_WEEK = 7;
export const WEEKS = 4;
export const INTERVIEWS = PER_WEEK * WEEKS;
export const HOURS_EACH = 1;

// Frames between two interviews in the first week, said out loud: at most 13, and tighter
// when the month starts sooner, so week one is full before the quick run.
const WEEKLY_STEP = Math.min(13, Math.floor((beat.month - beat.firstInterview) / PER_WEEK));

// The frame interview `index` (0 first) is held: week one in step with the words, the rest
// of the month in a quick run.
export function interviewAt(index: number): number {
	if (index < PER_WEEK) return beat.firstInterview + index * WEEKLY_STEP;
	const step = (beat.lastInterview - beat.month) / (INTERVIEWS - PER_WEEK - 1);
	return Math.round(beat.month + (index - PER_WEEK) * step);
}

// The top band, one row read right to left: "شهر" over the row's start, the four weeks, then
// the team's hours closing the row on the left. All share one top and one height.
export const EYEBROW_TOP = 120;
export const ROW = { top: 176, height: 120, gap: 24 };
export const WEEK = { width: 312 };
export const STRIP = { x: 480, width: 1320 };
export const HOURS = { x: 120, width: 336 };
export const BLOCK = { width: 32, height: 56, gap: 8 };

// The queue band. Positions count from the front (0) back; the front stands at `front`,
// next to the team, and the line runs left off the frame.
export const QUEUE = {
	total: 300,
	y: 600,
	avatar: 88,
	spacing: 104,
	front: 1420,
	// How far the camera pulls back once the month is up: the most that still fits all 28
	// between the team chip and x 120.
	wide: 0.45,
	// The close-up on the one picked, centred.
	chosenX: 960,
	chosenScale: 1.05,
	// The best applicant, among the last to apply: only three stand behind them, so the line's
	// end shows in the shot. And where the camera holds them.
	best: 296,
	bestX: 900,
	bestScale: 1.15,
	// How far the chosen one steps up out of the line.
	lift: 32,
};

// Reading every applicant's CV first: 5 minutes each, as in the cost model's CV screening
// (scripts/src/cost/savings.ts).
export const REVIEW_HOURS = (QUEUE.total * 5) / 60;

// The last one reached, who is picked.
export const CHOSEN = INTERVIEWS - 1;

// The team chip, right of the queue's front.
export const TEAM = { right: 1800, member: 56 };

export const FRAME_WIDTH = 1920;

export type Shade = 0 | 1 | 2;
export type Applicant = { position: number; shade: Shade };

// A steady mix of grey tones so the crowd is not one flat grey: mostly light.
function shadeOf(position: number): Shade {
	const roll = random(`queue-applicant-${position}`);
	if (roll < 0.5) return 0;
	if (roll < 0.85) return 1;
	return 2;
}

// All 300 applicants, in order of arrival.
export const applicants: Applicant[] = Array.from({ length: QUEUE.total }, (_, position) => ({
	position,
	shade: shadeOf(position),
}));

// The camera over the queue: which distance along the line (`focus`, px from the front)
// sits at screen x `anchor`, and the zoom.
type View = { anchor: number; focus: number; scale: number };

type Shot = { at: number; frames: number; view: View };

// Close on the front for week one.
const opening: View = { anchor: QUEUE.front, focus: 0, scale: 1 };

// The camera's moves, each a glide from wherever the last one left it.
const shots: Shot[] = [
	// "وفضلنا كدة اكتر من شهر": pull back until the team and all 28 fit.
	{ at: beat.month - 3, frames: 29, view: { anchor: QUEUE.front, focus: 0, scale: QUEUE.wide } },
	// "واخترنا": back in on the one picked.
	{
		at: beat.chose,
		frames: 24,
		view: {
			anchor: QUEUE.chosenX,
			focus: (INTERVIEWS - 1) * QUEUE.spacing,
			scale: QUEUE.chosenScale,
		},
	},
	// "واحسن واحد": far back along the line to the best one.
	{
		at: beat.best,
		frames: 21,
		view: { anchor: QUEUE.bestX, focus: QUEUE.best * QUEUE.spacing, scale: QUEUE.bestScale },
	},
];

function toward({ from, shot, frame }: { from: View; shot: Shot; frame: number }): View {
	const moved = interpolate(frame, [shot.at, shot.at + shot.frames], [0, 1], {
		...clamp,
		easing: glide,
	});

	return {
		anchor: interpolate(moved, [0, 1], [from.anchor, shot.view.anchor], clamp),
		focus: interpolate(moved, [0, 1], [from.focus, shot.view.focus], clamp),
		scale: interpolate(moved, [0, 1], [from.scale, shot.view.scale], clamp),
	};
}

export function camera(frame: number): View {
	return shots.reduce<View>((from, shot) => toward({ from, shot, frame }), opening);
}

export type Place = { x: number; size: number };

// Where one applicant's centre sits on screen, and how big they are drawn.
export function place({ view, position }: { view: View; position: number }): Place {
	return {
		x: view.anchor - (position * QUEUE.spacing - view.focus) * view.scale,
		size: QUEUE.avatar * view.scale,
	};
}

export function onScreen({ x, size }: Place): boolean {
	return x + size > 0 && x - size < FRAME_WIDTH;
}

// The top band steps back while the camera travels to the best one.
export function dim(frame: number): number {
	return interpolate(frame, [beat.best, beat.best + 20], [1, 0.4], clamp);
}
