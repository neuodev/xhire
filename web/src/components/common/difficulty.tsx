import type { DIFFICULTIES } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import type { StaticImageData } from "next/image";

import easy from "@/components/common/bars/easy.svg";
import hard from "@/components/common/bars/hard.svg";
import medium from "@/components/common/bars/medium.svg";
import { Masked } from "@/components/common/mask";
import { Tooltip } from "@/components/common/tooltip";

/**
 * How hard something is (an assessment, a question), drawn as Linear draws an issue's priority:
 * three bars of rising height, filled up to its level, the word only in a tooltip.
 *
 *   easy ▂░░   medium ▂▄░   hard ▂▄▆   unset ░░░
 */

/** How hard something is: easy, medium or hard (questions' QUESTION_DIFFICULTIES are the same). */
export type Difficulty = (typeof DIFFICULTIES)[number];

/**
 * The bars each difficulty fills, as a file in bars/: medium fills the first two. Hard fills all
 * three, so it is also the faint track drawn under them.
 */
const BARS_BY_DIFFICULTY: Record<Difficulty, StaticImageData> = { easy, medium, hard };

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
	return (
		<Tooltip content={label}>
			<span role="img" aria-label={label} className="flex shrink-0">
				<DifficultyIcon difficulty={difficulty} className="size-4" />
			</span>
		</Tooltip>
	);
}

/**
 * The bars alone, hidden from screen readers, for a difficulty whose word shows beside them: the
 * three in a faint track, its own filled over them in the body's colour.
 *   <DifficultyIcon difficulty="hard" className="size-3.5" /> Senior
 */
export function DifficultyIcon({
	difficulty,
	className,
}: {
	difficulty: Difficulty | null;
	className: string;
}) {
	return (
		<span aria-hidden className={cx("relative inline-block shrink-0", className)}>
			<Masked src={hard} className="absolute inset-0 text-faint opacity-35" />
			<Filled difficulty={difficulty} />
		</span>
	);
}

/** The bars a difficulty fills, in the body's colour; none while it is unset. */
function Filled({ difficulty }: { difficulty: Difficulty | null }) {
	if (difficulty === null) return null;
	return <Masked src={BARS_BY_DIFFICULTY[difficulty]} className="absolute inset-0 text-body" />;
}
