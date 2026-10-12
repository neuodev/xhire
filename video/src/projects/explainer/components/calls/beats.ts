import { interpolate } from "remotion";
import { FADE_OUT } from "@/projects/explainer/components/line/fade";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { localized } from "@/projects/explainer/language";
import { type Said, scenesFor, word } from "@/projects/explainer/timeline";

/** When things happen, in frames from the scene's first frame, each on the voice's word. */
export const beats = localized((language) => {
	const at = (said: Said, nth = 1) => word({ scene: "calls", said, language, nth }).from;
	const one = { ar: "واحد", en: "one" };

	return {
		// "وبعدها", "Then came": the call card and the count come in beside the line.
		card: at({ ar: "وبعدها", en: "Then" }) - 4,
		// Each call starts as its person leaves the line: the first on "screening", then one on
		// each "واحد" ("one by one"). They come quicker and quicker, one by one.
		calls: [at({ ar: "screening", en: "screening" }) - 4, at(one) - 4, at(one, 2) - 4],
		end: scenesFor(language).calls.duration,
	};
});

/** Frames from leaving the line to sitting in the card, and from the call's end to gone. */
export const GO = 8;
/** Frames from the call's end to gone. */
export const LEAVE = 4;
/** The longest a call runs on screen, when the next one is not waiting. */
const LONGEST = 24;

/**
 * One screening call: `index` is its person's place in the line (0 the front), then when they
 * leave the line, sit down, the call ends, and they get up to leave the card.
 */
export type Call = { index: number; start: number; seated: number; over: number; out: number };

/**
 * A call ends after `LONGEST` frames, or 1 frame after the next one starts, so the seat is
 * free (`LEAVE` frames later) just before the next person reaches it. The last call ends as the
 * scene fades, and its person stays seated through the fade.
 * Example: the second call starts at 39 and the third at 64: it is seated at 47, ends at 65
 * (18 frames for its 15 minutes) and is gone by 69, before the third person sits down at 72.
 */
function callOf({ start, index }: { start: number; index: number }): Call {
	const seated = start + GO;
	const next = beats.calls.at(index + 1);
	if (next === undefined) {
		const over = Math.min(seated + LONGEST, beats.end - FADE_OUT);
		return { index, start, seated, over, out: beats.end };
	}
	const over = Math.min(seated + LONGEST, next + 1);
	return { index, start, seated, over, out: over };
}

export const calls = localized(() => beats.calls.map((start, index) => callOf({ start, index })));

/** How far the call has run, 0 to 1, at an even pace: the clock reads 15:00 at 1. */
export function elapsed({ call, frame }: { call: Call; frame: number }): number {
	return interpolate(frame, [call.seated, call.over], [0, 1], clamp);
}

/** The call in the card at `frame`, if any: from sitting down until its person gets up. */
export function live(frame: number): Call | undefined {
	return calls.find((call) => frame >= call.seated && frame <= call.out);
}

/** Frames between two people starting to move up, front first, and the frames each takes. */
const RIPPLE = 1;
/** The frames each person takes to move up. */
const STEP = 10;

/**
 * How many places the person at line `position` has moved up so far: one for every call that
 * took someone ahead of them, starting 4 frames after the call does and rippling back.
 * Example: the second call (index 1) starts at 39. Position 3 starts moving at
 * 39 + 4 + (3 - 1 - 1) = 44 and is one place further up by 54.
 */
export function advance({ frame, position }: { frame: number; position: number }): number {
	return calls
		.filter((call) => call.index < position)
		.reduce((moved, call) => {
			const at = call.start + 4 + (position - call.index - 1) * RIPPLE;
			return moved + interpolate(frame, [at, at + STEP], [0, 1], { ...clamp, easing: glide });
		}, 0);
}
