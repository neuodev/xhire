import { cx } from "class-variance-authority";

/**
 * A placeholder in the shape of content still loading: give it that content's size and radius
 * through className, or its width through `width` (a run of bars, each its own, see `varied`).
 * Drawn as DESIGN.md's skeleton bar (§11): a tint of the text's colour, so it shows on any
 * surface, a property card's included, its sheen sweeping across it (the skeleton utility,
 * globals.css). Hidden from screen readers; the loading region announces itself. `inline` draws it
 * as a span, for inside a button or a label, where a div may not go; give it a display there
 * (absolute, block), as a span is inline and takes no size.
 *   <Skeleton className="h-4 w-24" />;  <Skeleton inline className="absolute inset-0" />
 *   <Skeleton className="h-4" width={varied(index, { min: 4, max: 8, unit: "rem" })} />
 */
export function Skeleton({
	className,
	width,
	inline = false,
}: {
	className?: string;
	width?: string;
	inline?: boolean;
}) {
	const look = cx("skeleton", cornersOf(className), className);
	const style = width === undefined ? undefined : { width };
	if (inline) return <span aria-hidden className={look} style={style} />;
	return <div aria-hidden className={look} style={style} />;
}

/** A class that sets corners: rounded-pill, rounded-full, rounded-md, rounded-[8px]… */
const CORNERS = /(^|\s)rounded(-|$|\s)/u;

/**
 * A bar's corners: a line of text's 6px, unless `className` gives its own (a button's pill, an
 * avatar's circle, a card's 12px). Both on one element, the stylesheet's order would pick between
 * them, not the caller, and a button's skeleton came out square.
 *   "h-4 w-24" → "rounded-sm";  "h-7 w-24 rounded-pill" → none, the pill is kept
 */
function cornersOf(className: string | undefined): string | undefined {
	if (className !== undefined && CORNERS.test(className)) return undefined;
	return "rounded-sm";
}

/**
 * The golden ratio's fraction: stepping by it, a run of positions spreads over the range without
 * two neighbours close or a pattern the eye picks up (0, 0.618, 0.236, 0.854, 0.472, 0.090…).
 */
const GOLDEN = 0.618_033_988_75;

/**
 * The width of the bar at `index` of a run (a card's values, a list's rows), so the run is as
 * uneven as the text it stands for, and the same each time the page loads: from `min` to `max`,
 * in `unit`, stepped by the golden ratio and rounded to a tenth.
 *   varied(0, { min: 4, max: 8, unit: "rem" }) → "4rem"
 *   varied(1, …) → 4 + 0.618 × 4 = "6.5rem";  varied(2, …) → 4 + 0.236 × 4 = "4.9rem"
 *   varied(3, …) → 4 + 0.854 × 4 = "7.4rem";  varied(1, { min: 50, max: 90, unit: "%" }) → "74.7%"
 */
export function varied(
	index: number,
	{ min, max, unit }: { min: number; max: number; unit: "rem" | "%" },
): string {
	const share = (index * GOLDEN) % 1;
	const width = Math.round((min + share * (max - min)) * 10) / 10;
	return `${width}${unit}`;
}

/** A text's lines while it loads, the last one short. */
export function TextSkeleton() {
	return (
		<div className="flex flex-col gap-2.5">
			{TEXT_LINES.map((line) => (
				<Skeleton key={line} className="h-4 w-full last:w-2/3" />
			))}
		</div>
	);
}

/** As many lines as a short text takes. */
const TEXT_LINES = [1, 2, 3, 4, 5, 6, 7];
