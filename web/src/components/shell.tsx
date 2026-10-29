import { cx } from "class-variance-authority";
import type { ReactNode } from "react";

/**
 * A signed-in page, laid out as Linear lays out its app: the sidebar on the canvas at the start of
 * the line, the whole height of the window, its user's menu at the very bottom; beside it, the
 * page in an inset panel, rounded and edged with a hairline, a step lighter than the canvas; at
 * the panel's end a side's `panel` when it has one (the recruiter's agent, which sizes itself and
 * is no width while closed); and under them a side's `bar` when it has one (the recruiter's, with
 * the agent's button). On a phone, where the sidebar hides, the page fills the screen.
 *
 *   ┌ sidebar ┐ ┌ page ──────────────────┐ ┌ panel ───┐
 *   │         │ │                         │ │          │
 *   │         │ └─────────────────────────┘ └──────────┘
 *   └─────────┘                                  bar ⟶ [⌖]
 *
 * Each page scrolls on its own, inside its panel, so the sidebar stays put. It scrolls in an
 * element of its own within the panel, which clips its scrollbar to the rounded corners; a
 * rounded element does not clip its own. That element is positioned (relative) so that what the
 * page positions absolutely, such as an sr-only input, is placed in it and scrolls with it: with
 * no positioned ancestor, such an element would be placed on the document, past the screen, and
 * stretch the document itself into a band of empty space below the shell.
 */
export function Shell({
	sidebar,
	panel,
	bar,
	children,
}: {
	sidebar: ReactNode;
	panel?: ReactNode;
	bar?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="flex h-dvh bg-canvas">
			{sidebar}
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex min-h-0 flex-1">
					<main
						className={cx(
							"min-h-0 min-w-0 flex-1 overflow-hidden bg-canvas-elevated md:mt-2 md:me-2 md:rounded-lg md:border md:border-hairline",
							bar === undefined && "md:mb-2",
						)}
					>
						<div className="relative h-full overflow-y-auto">{children}</div>
					</main>
					{panel}
				</div>
				{bar}
			</div>
		</div>
	);
}
