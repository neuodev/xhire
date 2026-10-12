import type { ReactNode } from "react";

/**
 * A signed-in page: the sidebar at the start of the line, the page filling the rest. Each page
 * scrolls on its own, so the sidebar stays put. The page is positioned (relative) so that what
 * it positions absolutely, such as an sr-only input, is placed in it and scrolls with it: with
 * no positioned ancestor, such an element would be placed on the document, past the screen,
 * and stretch the document itself into a band of empty space below the shell.
 */
export function Shell({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
	return (
		<div className="flex h-dvh">
			{sidebar}
			<main className="relative min-w-0 flex-1 overflow-y-auto">{children}</main>
		</div>
	);
}
