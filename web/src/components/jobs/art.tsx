import { cx } from "class-variance-authority";
import type { ReactNode } from "react";

/**
 * The line art over a draft's empty steps, as Linear draws its empty states (DESIGN.md §13): 1.5px
 * strokes in two neutrals, the outline tertiary and its detail secondary, each shape filled with
 * the panel so it hides what is behind it, in either theme. Decorative, 100 × 84 px.
 */

/** A shape's outline. */
const OUTLINE = "stroke-tertiary";

/** A detail drawn over the outline: what the art says. */
const DETAIL = "stroke-body";

/** The panel's fill, so a shape hides what is behind it. */
const FILL = "fill-panel";

/** The canvas every art is drawn on. */
function Art({ children }: { children: ReactNode }) {
	return (
		<svg
			viewBox="0 0 100 84"
			width={100}
			height={84}
			fill="none"
			strokeWidth={1.5}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden
			className="shrink-0"
		>
			{children}
		</svg>
	);
}

/**
 * An assessment, as it is graded: Linear's status coins for a check not started (dashed), one
 * under way (half filled) and one passed (checked), each overlapping the one before.
 */
export function GradingArt() {
	return (
		<Art>
			<circle className={cx(OUTLINE, FILL)} cx={25} cy={42} r={18} strokeDasharray="4 3.6" />
			<circle className={cx(OUTLINE, FILL)} cx={50} cy={42} r={18} />
			<circle className={DETAIL} cx={50} cy={42} r={8.5} />
			<path className="fill-body" d="M50 33.5a8.5 8.5 0 0 1 0 17z" />
			<circle className={cx(OUTLINE, FILL)} cx={75} cy={42} r={18} />
			<path className={DETAIL} d="m67.5 42.5 5 5 10-10.5" />
		</Art>
	);
}

/**
 * A technical question, as an algorithm: a binary tree, the path a search takes from its root to a
 * leaf traced in the detail's colour, the leaf it finds marked.
 */
export function AlgorithmArt() {
	return (
		<Art>
			<path className={OUTLINE} d="M50 13 30 42M30 42l-10 28M30 42l10 28" />
			<path className={DETAIL} d="M50 13l20 29 10 28" />
			<circle className={cx(DETAIL, FILL)} cx={50} cy={13} r={7} />
			<circle className={cx(OUTLINE, FILL)} cx={30} cy={42} r={7} />
			<circle className={cx(DETAIL, FILL)} cx={70} cy={42} r={7} />
			<circle className={cx(OUTLINE, FILL)} cx={20} cy={70} r={6} />
			<circle className={cx(OUTLINE, FILL)} cx={40} cy={70} r={6} />
			<circle className={cx(DETAIL, FILL)} cx={80} cy={70} r={6} />
			<circle className="fill-body" cx={80} cy={70} r={2.25} />
		</Art>
	);
}
