import type { MouseEvent } from "react";

/** Whether a click opens its link elsewhere (a new tab or window), which the browser does itself. */
export function opensElsewhere(event: MouseEvent<HTMLAnchorElement>): boolean {
	return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}
