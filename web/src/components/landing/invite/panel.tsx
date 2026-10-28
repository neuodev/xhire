import type { ReactNode } from "react";

/**
 * One column of the invite's illustrations, after DESIGN.md's isometric wireframes: the art,
 * then a line saying what it shows. Columns are split by hairlines, with no card: a rule above
 * each but the first on a phone, beside each but the first from sm up.
 */
export function Panel({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex flex-col gap-6 border-hairline px-6 py-10 not-first:border-t sm:not-first:border-t-0 sm:not-first:border-s">
			{children}
			<p className="text-start text-label-sm text-ink">{label}</p>
		</div>
	);
}

/**
 * The stage every illustration is drawn on, in px round the world's origin (see iso.tsx):
 * 360 × 240, enough for the widest, the queue, which reaches 168 px either side and 99 above.
 */
const VIEW = { x: -180, y: -120, width: 360, height: 240 };

/** An illustration's SVG, scaling to its column; the line under it says what it shows, so it is hidden. */
export function Art({ children }: { children: ReactNode }) {
	return (
		<svg
			aria-hidden
			viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
			className="mx-auto w-full max-w-[360px] overflow-visible"
		>
			{children}
		</svg>
	);
}
