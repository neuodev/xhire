import { Easing, type InterpolateOptions, interpolate } from "remotion";

export const clamp = {
	extrapolateLeft: "clamp",
	extrapolateRight: "clamp",
} satisfies InterpolateOptions;

/** Entrances: fast out, long settle. */
export const ease = Easing.bezier(0.16, 1, 0.3, 1);

/** Moves from one place to another: slow in, slow out. */
export const glide = Easing.bezier(0.65, 0, 0.35, 1);

type Window = { frame: number; at: number; frames: number };

/** 0 before `at`, 1 after `at + frames`, eased in between. */
export function progress({ frame, at, frames }: Window): number {
	return interpolate(frame, [at, at + frames], [0, 1], { ...clamp, easing: ease });
}
