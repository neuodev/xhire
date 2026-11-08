/**
 * How the recruiter shows a job's applicants: as a list or a board, from the view switch
 * (common/views.tsx); how they are grouped and ordered, whether stages no one is at still show,
 * and what each applicant shows, from the display menu (menu.tsx). Kept in a cookie for every
 * job, as Linear keeps a view's display, so the server draws the next page as they left it.
 */

import { STAGES, type Stage, safe } from "@xhire/common";
import { APPLICANT_SORTS } from "@xhire/db/schemas";
import { z } from "zod";

/** The cookie keeping the display, as JSON. */
export const DISPLAY_COOKIE = "applicants-display";

/**
 * How the applicants are laid out: a list, or a board of a column per stage, named as the
 * candidate's applications name theirs (applications/view.ts).
 */
export const LAYOUTS = ["list", "columns"] as const;

/** See LAYOUTS. */
export type Layout = (typeof LAYOUTS)[number];

/** How the applicants are grouped: by stage, or in one list. */
export const GROUPINGS = ["stage", "none"] as const;

/** What an applicant's line can show beside their name. */
export const PROPERTIES = ["location", "experience", "state", "salary", "applied", "time"] as const;

/** See PROPERTIES. */
export type Property = (typeof PROPERTIES)[number];

/** The display's choices. */
export const DisplaySchema = z.strictObject({
	/** How they are laid out. */
	layout: z.enum(LAYOUTS),
	/** How the list groups them; the board always groups them by stage (groupingOf). */
	grouping: z.enum(GROUPINGS),
	/** The order they are listed in, inside each group. */
	sort: z.enum(APPLICANT_SORTS),
	/** Whether a stage no one is at still shows. */
	empty: z.boolean(),
	/** What each line or card shows, in PROPERTIES' order. */
	properties: z.array(z.enum(PROPERTIES)),
});

/** See DisplaySchema. */
export type Display = z.infer<typeof DisplaySchema>;

/**
 * The display until the recruiter changes it: a list by stage, newest first, all but time in
 * stage.
 */
const DEFAULT_DISPLAY: Display = {
	layout: "list",
	grouping: "stage",
	sort: "newest",
	empty: false,
	properties: PROPERTIES.filter((property) => property !== "time"),
};

/**
 * The display the cookie keeps; the default for none, or anything that is not one.
 *   '{"layout":"list","grouping":"none","sort":"salary","empty":false,"properties":["state"]}'
 *     → that display
 *   undefined, "{", '{"grouping":"board"}' → DEFAULT_DISPLAY
 */
export function readDisplay(value: string | undefined): Display {
	if (value === undefined) return DEFAULT_DISPLAY;
	const json = safe(() => JSON.parse(value));
	if (json.errored()) return DEFAULT_DISPLAY;
	const display = DisplaySchema.safeParse(json.unwrap());
	return display.success ? display.data : DEFAULT_DISPLAY;
}

/**
 * How the applicants are grouped as laid out: the board's columns are its stages, whatever the
 * list's grouping.
 *   { layout: "list", grouping: "none" } → "none";  { layout: "columns", grouping: "none" } → "stage"
 */
export function groupingOf(display: Pick<Display, "layout" | "grouping">): Display["grouping"] {
	if (display.layout === "columns") return "stage";
	return display.grouping;
}

/** The stages as the list runs them, the latest first. */
export const LATEST_FIRST = [...STAGES].reverse();

/**
 * The stages in the order the applicants are laid out under them; null for one ungrouped list.
 *   { layout: "list", grouping: "stage" }   → technical first
 *   { layout: "columns", grouping: "none" } → analysis first, as the board's columns run
 *   { layout: "list", grouping: "none" }    → null
 */
export function stageOrderOf(
	display: Pick<Display, "layout" | "grouping">,
): readonly Stage[] | null {
	if (groupingOf(display) === "none") return null;
	return display.layout === "columns" ? STAGES : LATEST_FIRST;
}
