/**
 * Focus moments: stretches of the take, set by `moments` in the props, where one part takes
 * the stage. Either way the camera circle leaves and the stage grows as the margins tighten;
 * on "camera" the recording also steps back and the camera rises in its place. The lockup
 * and the title stay throughout. Each eases in and out the way Linear moves between states.
 */
import { Easing, interpolate } from "remotion";
import { z } from "zod";

/** What a moment puts on the stage: the screen recording or the camera. */
export const FocusSchema = z.enum(["screen", "camera"]);

/** What a moment puts on the stage. */
export type Focus = z.infer<typeof FocusSchema>;

/**
 * One focus moment, in seconds of the take: where it starts and how long it lasts, the
 * transitions in and out included, and what it puts on the stage.
 *   { from: 4, duration: 5, focus: "camera" } → the camera alone from 4.5 s to 8.5 s, easing
 *   in from 4 s and out to 9 s
 */
export const MomentSchema = z.strictObject({
	/** When the transition in starts, in seconds from the take's start. */
	from: z.number().nonnegative(),
	/** How long it lasts in seconds, from the start of the way in to the end of the way out. */
	duration: z.number().positive(),
	/** What takes the stage. */
	focus: FocusSchema,
});

/** One focus moment. */
export type Moment = z.infer<typeof MomentSchema>;

/**
 * How far the frame is into each focus, from 0 (the regular layout) to 1 (that part alone).
 *   { screen: 1, camera: 0 } → full-screen recording, no camera circle
 */
export type Levels = Record<Focus, number>;

/** How long each transition in or out takes: 0.5 s, 15 frames at 30 fps. */
const TRANSITION_SECONDS = 0.5;

/**
 * DESIGN.md's ease-in-out-quart, Linear's curve for moving between two states: slow off the
 * mark, quick through the middle, settling gently.
 */
const EASE = Easing.bezier(0.77, 0, 0.175, 1);

/** The frame to measure at, the frame rate, and the take's moments. */
type LevelsInput = { frame: number; fps: number; moments: Moment[] };

/**
 * How far into each focus the frame is: for each, the largest level of its moments, so
 * overlapping moments of one focus never dip between them.
 *   moments [{ from: 4, duration: 5, focus: "screen" }] at 30 fps:
 *   frame 120 → screen 0;  127 → 0.5;  135 to 255 → 1;  262 → 0.5;  270 → 0;  camera 0 all along
 */
export function levelsAt({ frame, fps, moments }: LevelsInput): Levels {
	return {
		screen: focusLevel({ frame, fps, moments, focus: "screen" }),
		camera: focusLevel({ frame, fps, moments, focus: "camera" }),
	};
}

/**
 * How far the frame is into either focus: the stage's one part, whichever it is, grows the
 * same way and the camera circle leaves the same way.
 *   { screen: 0.3, camera: 0 } → 0.3;  { screen: 0, camera: 1 } → 1
 */
export function focusOf(levels: Levels): number {
	return Math.max(levels.screen, levels.camera);
}

/**
 * One focus's level at a frame: the largest of its moments' levels, 0 with none.
 *   two camera moments at 0.3 and 1 → 1
 */
function focusLevel({ frame, fps, moments, focus }: LevelsInput & { focus: Focus }): number {
	const levels = moments
		.filter((moment) => moment.focus === focus)
		.map((moment) => momentLevel({ frame, fps, moment }));
	return Math.max(0, ...levels);
}

/**
 * One moment's level at a frame: rising over the transition from its start, falling over the
 * transition to its end, whichever is lower. A moment shorter than two transitions spends half
 * its length on each way.
 *   { from: 4, duration: 5 } → in over frames 120 to 135, out over 255 to 270
 *   { from: 4, duration: 0.6 } → in over 120 to 129, out over 129 to 138
 */
function momentLevel({ frame, fps, moment }: { frame: number; fps: number; moment: Moment }) {
	const start = moment.from * fps;
	const end = (moment.from + moment.duration) * fps;
	const transition = Math.min(TRANSITION_SECONDS * fps, (end - start) / 2);
	const rise = interpolate(frame, [start, start + transition], [0, 1], {
		easing: EASE,
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});
	const fall = interpolate(frame, [end - transition, end], [1, 0], {
		easing: EASE,
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});
	return Math.min(rise, fall);
}
