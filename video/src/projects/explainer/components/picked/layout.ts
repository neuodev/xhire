import { LINE, onScreen, place } from "@/projects/explainer/components/line/layout";
import { ringed, visibility } from "@/projects/explainer/components/line/window";
import { progress } from "@/projects/explainer/components/motion";
import { beats, LIFT, PICKED } from "@/projects/explainer/components/picked/beats";
import { camera, lens, through } from "@/projects/explainer/components/picked/camera";
import type { Format } from "@/projects/explainer/format";

/**
 * The picked scene in two shapes.
 *   landscape: the line in one row across the frame; the one picked steps up out of it.
 *   portrait: the line wound in rows that fill the safe zone (camera.ts), seen as through a
 *     window that fades everything out just before the zone's edge (line/window.ts). Neighbours
 *     stand on every side, so the one picked steps forward instead: they grow by a tenth.
 */

/**
 * How much larger the one picked is drawn in portrait at full step. Their ring still keeps
 * clear of the neighbours': in the close shot, 263 px apart, it reaches 187 x 1.1 x 29 / 48 =
 * 124 px out against the neighbour's 113, leaving 26 px.
 */
const GROW = 0.1;

/**
 * Where someone is drawn at `frame`: their centre and size on screen, and how much of them
 * shows (0 when off the frame or past the window's edge).
 */
export type Shown = { x: number; y: number; size: number; shown: number };

export function located({
	format,
	frame,
	position,
}: {
	format: Format;
	frame: number;
	position: number;
}): Shown {
	const step = stepOf({ frame, position });
	if (format === "landscape") {
		const spot = place({ view: camera(frame), position });
		const shown = onScreen(spot) ? 1 : 0;
		return { x: spot.x, y: LINE.y - step * LIFT, size: spot.size, shown };
	}
	const spot = through({ view: lens(frame), position });
	const at = { ...spot, size: spot.size * (1 + step * GROW) };
	return { ...at, shown: visibility(ringed(at)) };
}

/** How far out of the line an applicant has stepped, 0 to 1: only the one picked moves. */
function stepOf({ frame, position }: { frame: number; position: number }): number {
	if (position !== PICKED) return 0;
	return progress({ frame, at: beats.chose, frames: 14 });
}
