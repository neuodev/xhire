import { cx } from "class-variance-authority";
import type { ReactNode } from "react";

/**
 * A main panel's look, as Linear's (DESIGN.md §6): a step up from the app's surface (bg-panel),
 * and, from md up, where it is inset, its 12px corners, its 0.5px edge (panel-edge) and Linear's
 * low shadow. The page's panel and the agent's docked one alike (agent/dock.tsx).
 */
export const PANEL_LOOK =
	"bg-panel md:rounded-md md:border-[0.5px] md:border-panel-edge md:shadow-low";

/**
 * A signed-in page, laid out as Linear lays out its app: the sidebar on the app's surface at the
 * start of the line, the whole height of the window, its user's menu at the very bottom; beside
 * it, the page in an inset panel (PANEL_LOOK), a step lighter than the app's surface; at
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
 * stretch the document itself into a band of empty space below the shell. It lays the page out
 * as a column, so a part that fills the rest of it (flex-1, a document under its 44px navbar)
 * ends at the panel's foot instead of overflowing it by the navbar's height.
 *
 * A page's wrapper at least as tall as the panel (min-h-full) must not shrink, or the column squeezes
 * it to one panel's height with its content overflowing it. Its sticky navbar can only stick within
 * the wrapper, so it would scroll away once the page had moved one screen:
 *   panel 300px, content 2,204px, scrolled 900px → shrinking: navbar 644px above the panel;
 *                                                  not shrinking: navbar at the panel's top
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
		<div className="flex h-dvh bg-app">
			{sidebar}
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex min-h-0 flex-1">
					<main
						className={cx(
							"min-h-0 min-w-0 flex-1 overflow-hidden md:mt-2 md:me-2",
							PANEL_LOOK,
							bar === undefined && "md:mb-2",
						)}
					>
						<div className="relative flex h-full flex-col overflow-y-auto [&>.min-h-full]:shrink-0">
							{children}
						</div>
					</main>
					{panel}
				</div>
				{bar}
			</div>
		</div>
	);
}
