import { cx } from "class-variance-authority";
import type { ReactNode } from "react";

/**
 * A loading state's verb, shimmering (DESIGN.md §11, the shimmer utility in globals.css): what is
 * under way, said, in place of a spinner. It fades in as it appears, so keyed by what it says, a
 * step that follows another crossfades in 150ms. The region around it announces itself
 * (role="status"); give it the line's type through className.
 *   <Shimmer key={step} className="text-body-md">Connecting…</Shimmer>
 */
export function Shimmer({ children, className }: { children: ReactNode; className?: string }) {
	return <span className={cx("shimmer", className)}>{children}</span>;
}
