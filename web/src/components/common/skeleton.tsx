import { cx } from "class-variance-authority";

/**
 * A placeholder in the shape of content still loading: give it that content's size and radius
 * through className. Drawn as DESIGN.md's skeleton bar (§11): a tint of the text's colour, so it
 * shows on any surface, a property card's included, its sheen sweeping across it (the skeleton
 * utility, globals.css). Hidden from screen readers; the loading region announces itself.
 * `inline` draws it as a span, for inside a button or a label, where a div may not go; give it a
 * display there (absolute, block), as a span is inline and takes no size.
 *   <Skeleton className="h-4 w-24" />;  <Skeleton inline className="absolute inset-0" />
 */
export function Skeleton({ className, inline = false }: { className?: string; inline?: boolean }) {
	const look = cx("skeleton rounded-sm", className);
	if (inline) return <span aria-hidden className={look} />;
	return <div aria-hidden className={look} />;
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
