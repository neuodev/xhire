/**
 * How the candidate views their applications, as Linear lets a list be viewed: a list grouped by
 * stage, or a board of a column per stage. Kept in a cookie for a year (panes/cookie.ts,
 * keepCookie), so the server draws the next visit as they left it.
 */

/** The cookie keeping the view, kebab-case as every cookie of ours. */
export const VIEW_COOKIE = "applications-view";

/** The views: a list grouped by stage, or a column per stage. */
export const VIEWS = ["list", "columns"] as const;

/** One of VIEWS. */
export type View = (typeof VIEWS)[number];

/**
 * The view the cookie keeps; the list on a first visit, or for anything else it holds.
 *   "columns" → columns;  "list", undefined, "board" → list
 */
export function readView(value: string | undefined): View {
	if (value === "columns") return "columns";
	return "list";
}

/** The cookie keeping whether the board still shows the stages holding none. */
export const EMPTY_COOKIE = "applications-empty";

/**
 * Whether the cookie keeps those stages shown; not on a first visit.
 *   "true" → true;  "false", undefined → false
 */
export function readEmpty(value: string | undefined): boolean {
	return value === "true";
}
