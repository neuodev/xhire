import { interpolate } from "remotion";
import { LINE, type View } from "@/projects/explainer/components/line/layout";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { BEST, beats, PICKED } from "@/projects/explainer/components/picked/beats";

// One camera move: from frame `at`, over `frames`, a glide from wherever the last move left
// the camera to `view`.
type Shot = { at: number; frames: number; view: View };

// The opening: the front of the line on the right, big enough for faces to read, with the 12
// the team met from x 1600 to 1600 - 11 x 104 x 0.62 = 890 and the rest running off the left.
const opening: View = { anchor: 1600, focus: 0, scale: 0.62 };

const shots: Shot[] = [
	// "اخترنا": in on the one picked, centred, with the others the team met still on the right.
	{ at: beats.chose, frames: 24, view: { anchor: 960, focus: PICKED * LINE.spacing, scale: 1.1 } },
	// "وأحسن واحد": far back along the line to the best one, just left of centre so the three
	// behind them and the line's end show.
	{ at: beats.best, frames: 24, view: { anchor: 900, focus: BEST * LINE.spacing, scale: 1.15 } },
];

function toward({ from, shot, frame }: { from: View; shot: Shot; frame: number }): View {
	const moved = interpolate(frame, [shot.at, shot.at + shot.frames], [0, 1], {
		...clamp,
		easing: glide,
	});

	return {
		anchor: interpolate(moved, [0, 1], [from.anchor, shot.view.anchor]),
		focus: interpolate(moved, [0, 1], [from.focus, shot.view.focus]),
		scale: interpolate(moved, [0, 1], [from.scale, shot.view.scale]),
	};
}

// Where the camera is at `frame`: every move up to then applied in turn.
export function camera(frame: number): View {
	return shots.reduce<View>((from, shot) => toward({ from, shot, frame }), opening);
}
