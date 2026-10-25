import { cx } from "class-variance-authority";

/**
 * A placeholder in the shape of content still loading: give it that content's size and radius
 * through className. Hidden from screen readers; the loading region announces itself.
 */
export function Skeleton({ className }: { className?: string }) {
	return <div aria-hidden className={cx("animate-pulse rounded-sm bg-hairline-soft", className)} />;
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
