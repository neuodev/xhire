/**
 * Keeps how the user left a pane (its width, whether the agent's panel is open) in its cookie for
 * a year, from the browser, for the server to draw the next page as they left it. Written here
 * rather than by a server action, which would re-render the page on every change, for a value
 * only the next request reads.
 *   keepCookie("agent-open", "open") → agent-open=open; path=/; max-age=31536000; samesite=lax
 */
export function keepCookie(name: string, value: string): void {
	// biome-ignore lint/suspicious/noDocumentCookie: only the next request reads it; a server action would re-render the page.
	document.cookie = `${name}=${value}; path=/; max-age=${ONE_YEAR_S}; samesite=lax`;
}

/** How long a pane's state is kept, in seconds: 60 × 60 × 24 × 365 = 31,536,000, a year. */
const ONE_YEAR_S = 60 * 60 * 24 * 365;
