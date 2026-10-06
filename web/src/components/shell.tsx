import type { ReactNode } from "react";

// A signed-in page: the sidebar at the start of the line, the page filling the rest. Each page
// scrolls on its own, so the sidebar stays put.
export function Shell({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
	return (
		<div className="flex h-dvh">
			{sidebar}
			<main className="min-w-0 flex-1 overflow-y-auto">{children}</main>
		</div>
	);
}
