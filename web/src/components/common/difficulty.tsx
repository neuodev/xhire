import type { DIFFICULTIES } from "@xhire/db/schemas";

import { Tooltip } from "@/components/common/tooltip";

/**
 * How hard something is (an assessment, a question), drawn as Linear draws an issue's priority:
 * three bars of rising height, filled up to its level, the word only in a tooltip.
 *
 *   easy ▂░░   medium ▂▄░   hard ▂▄▆   unset ░░░
 */

/** How hard something is: easy, medium or hard (questions' QUESTION_DIFFICULTIES are the same). */
export type Difficulty = (typeof DIFFICULTIES)[number];

/** How many bars each difficulty fills, from the shortest: medium fills the first two. */
const FILLED: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 };

/** The bars, by their place from the shortest. */
const BARS = [0, 1, 2] as const;

/** A bar's width and corner radius, and the gap between two, in the 16-unit box. */
const BAR_WIDTH = 3;
const BAR_RADIUS = 1;
const BAR_GAP = 2;

/** The shortest bar's height, how much taller each next one is, and where they all stand. */
const BAR_HEIGHT = 4;
const BAR_STEP = 3;
const BAR_BOTTOM = 14;

/** The box the bars are drawn in, the size of an icon. */
const BOX = 16;

/**
 * A difficulty as its bars, with what it is (`label`, "Senior", "Hard") in a tooltip and to
 * screen readers. An unset one fills none.
 *   <DifficultyBars difficulty="medium" label="Mid-level" />
 */
export function DifficultyBars({
	difficulty,
	label,
}: {
	difficulty: Difficulty | null;
	label: string;
}) {
	/** How many bars it fills: none while unset. */
	const filled = difficulty === null ? 0 : FILLED[difficulty];
	return (
		<Tooltip content={label}>
			<span role="img" aria-label={label} className="flex shrink-0">
				<svg viewBox={`0 0 ${BOX} ${BOX}`} className="size-4" aria-hidden>
					{BARS.map((bar) => (
						<Bar key={bar} place={bar} filled={bar < filled} />
					))}
				</svg>
			</span>
		</Tooltip>
	);
}

/**
 * The bar at `place` from the shortest, in the body's colour when filled, else faint. Each is
 * BAR_WIDTH + BAR_GAP = 5 units after the last and BAR_STEP = 3 taller, all standing on y = 14:
 *   place 0 → x 2, y 10, height 4;  place 1 → x 7, y 7, height 7;  place 2 → x 12, y 4, height 10
 */
function Bar({ place, filled }: { place: number; filled: boolean }) {
	const height = BAR_HEIGHT + place * BAR_STEP;
	return (
		<rect
			x={BAR_GAP + place * (BAR_WIDTH + BAR_GAP)}
			y={BAR_BOTTOM - height}
			width={BAR_WIDTH}
			height={height}
			rx={BAR_RADIUS}
			data-filled={filled}
			className="fill-faint opacity-35 data-[filled=true]:fill-body data-[filled=true]:opacity-100"
		/>
	);
}
