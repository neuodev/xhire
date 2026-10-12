import { cx } from "class-variance-authority";

/**
 * A placeholder in the shape of content still loading: give it that content's size and radius
 * through className. Hidden from screen readers; the loading region announces itself.
 */
export function Skeleton({ className }: { className?: string }) {
	return <div aria-hidden className={cx("animate-pulse rounded-sm bg-hairline-soft", className)} />;
}
