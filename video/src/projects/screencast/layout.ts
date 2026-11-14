/**
 * Where the recording scene puts things on the 1920x1080 frame. The screen recording is the
 * hero: whole, nothing covering it, as tall as the frame allows. Beside it at the end, a
 * column takes what is left across: the lockup at its top, the camera circle and the
 * presenter's name at its bottom, the title on a pattern of marks between. One margin around
 * and between them, so little of the canvas shows.
 *
 *   a MacBook take, 3456x2234: 1016 tall → 1016 × 3456 / 2234 = 1572 wide
 *   32 | screen 1572 | 32 | column 252 | 32                 32 + 1572 + 32 + 252 + 32 = 1920
 *   screen in focus (focus.ts), margins 16: 1048 tall → 1621 wide,
 *   column 1920 − 1621 − 3 × 16 = 251
 */
import type { Lang } from "@/projects/screencast/language";
import { HEIGHT, WIDTH } from "@/projects/screencast/timeline";
import { space } from "@/shared/theme";

/** The margin around and between the screen and the column: space("md") = 32 px. */
export const MARGIN = space("md");

/**
 * The margin with the screen in focus: space("xs") = 16 px, tighter so the screen grows, but
 * never none, so its rounded corners keep clear of the frame's edges.
 */
export const FOCUS_MARGIN = space("xs");

/** The narrowest the column may be, in px, so a wider screen file still leaves it room. */
const COLUMN = 240;

/**
 * The most room the screen may take with margins of `margin` px: the frame less the margins,
 * and across less the column too. It keeps its file's shape inside it.
 *   margin 32 → 1920 − 3 × 32 − 240 = 1584 wide, 1080 − 2 × 32 = 1016 tall
 *   margin 16 → 1632 wide, 1048 tall
 */
export function areaOf(margin: number): { width: number; height: number } {
	return { width: WIDTH - 3 * margin - COLUMN, height: HEIGHT - 2 * margin };
}

/**
 * Each lockup's height in px, so both fit the column with room at its sides.
 *   English 48 tall → 160 wide;  Arabic 40 tall → 196 wide, in a column of about 250
 */
export const LOCKUP_BY_LANG: Record<Lang, number> = { en: 48, ar: 40 };

/**
 * How much smaller a part is as it steps back or before it rises: Linear's modal scales from
 * 0.96, so 4%.
 *   camera level 0.5 → the screen at scale 1 − 0.04 × 0.5 = 0.98
 */
export const RECEDE = 0.04;
