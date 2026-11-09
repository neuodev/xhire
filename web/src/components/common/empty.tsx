import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";

/** How the block lines up: to its start, as an empty page's, or centred, inside a frame. */
const block = cva("flex max-w-85 flex-col", {
	variants: { align: { start: "items-start", center: "items-center text-center" } },
	defaultVariants: { align: "start" },
});

/**
 * A page while it has nothing to list, as Linear introduces an empty page (DESIGN.md §13): in the
 * middle of the space it is given, a block as wide as its words, 340px at most, of its picture, its
 * name, what it is for, and the way to make the first, aligned to its start. A page whose name
 * says it all (no applicant matches a search) has no intro; one with nothing to do about it (a
 * closed job's applicants) has no action, and so nothing under its words.
 *   <Empty picture={<EmptyPosts />} title="Blog" intro="Posts are written here…" action={<NewPost />} />
 */
export function Empty({
	picture,
	title,
	intro,
	action,
	align,
}: {
	picture: ReactNode;
	title: string;
	intro?: string;
	action?: ReactNode;
} & VariantProps<typeof block>) {
	return (
		<section className="flex flex-1 items-center justify-center px-8 py-16">
			<div className={block({ align })}>
				{picture}
				<h1 className="mt-6 text-ink text-section">{title}</h1>
				<Intro text={intro} />
				<Action>{action}</Action>
			</div>
		</section>
	);
}

/** What the empty page is for, 12px under its name; nothing for a page without it. */
function Intro({ text }: { text?: string }) {
	if (text === undefined) return null;
	return <p className="mt-3 text-body text-menu leading-[18.2px]">{text}</p>;
}

/** The empty page's action, 24px under its words; nothing for a page without one. */
function Action({ children }: { children: ReactNode }) {
	if (children === undefined || children === null) return null;
	return <div className="mt-6">{children}</div>;
}

/**
 * Three cards stacked, the front one holding `children` (what the page lists, drawn in its
 * 128 × 90 face, from x 10 and y 32), and a plus badge at its corner, cut out of the page behind
 * it. Drawn in the text colour on the theme's own surfaces, so it suits light and dark alike. Its
 * view is cropped to the drawing, strokes included (x and y from 9.25), so its edge lines up with
 * the text under it.
 */
export function EmptyCards({ children }: { children: ReactNode }) {
	return (
		<svg
			width="80"
			height="71"
			viewBox="9.25 9.25 144.5 128.5"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="text-mute"
		>
			<rect x="26" y="10" width="96" height="70" rx="8" fill="var(--hairline-soft)" opacity=".5" />
			<rect
				x="18"
				y="20"
				width="112"
				height="80"
				rx="8"
				fill="var(--hairline-soft)"
				opacity=".75"
			/>
			<rect x="10" y="32" width="128" height="90" rx="8" fill="var(--hairline-soft)" />
			{children}
			<circle cx="138" cy="122" r="15" fill="var(--canvas-elevated)" />
			<path d="M138 115 v14 M131 122 h14" />
		</svg>
	);
}
