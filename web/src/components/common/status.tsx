/**
 * Where something stands, as Linear marks an issue's status (DESIGN.md §12): a small round icon
 * whose shape and colour carry the meaning, so a list reads at a glance. The chrome stays grey;
 * status is where the hue goes (DESIGN.md §1).
 *
 *   ┄ backlog      a dashed grey ring: not started, not planned yet (a draft)
 *   ○ todo         a grey ring: planned, still ahead (a stage to come)
 *   ◑ in-progress  an amber ring half filled: under way (a job open, a post scheduled)
 *   ◕ in-review    an amber ring three quarters filled: done on our side, awaiting a review
 *   ● done        a filled indigo circle with a check cut out: finished (a post published)
 *
 * Each record maps its own statuses onto these (e.g. PUBLICATION below), so the same state looks
 * the same everywhere.
 */

import { cx } from "class-variance-authority";
import { useId } from "react";

/** The statuses an icon can show, from not started to finished. */
export type Status = "backlog" | "todo" | "in-progress" | "in-review" | "done";

/** Each status's colour, DESIGN.md §2's issue-status colours (globals.css' --status-*). */
const COLORS: Record<Status, string> = {
	backlog: "text-status-backlog",
	todo: "text-status-todo",
	"in-progress": "text-status-in-progress",
	"in-review": "text-status-in-progress",
	done: "text-status-done",
};

/** The icon's size: 14px as Linear draws status in rows, menus and properties; 16px on a timeline. */
const SIZES = { sm: "size-3.5", md: "size-4" } as const;

/**
 * Where a draft, a scheduled item or a published one stands (a post, an assessment, a question):
 * a draft is backlog, a scheduled post under way, a published one done.
 */
export const PUBLICATION = {
	draft: "backlog",
	scheduled: "in-progress",
	published: "done",
} as const satisfies Record<string, Status>;

/**
 * A status's icon, drawn on a 14 × 14 grid in its colour. With `label` it is an image named so
 * for screen readers (where nothing beside it says the status); without, it is decoration.
 */
export function StatusIcon({
	status,
	label,
	size = "sm",
}: {
	status: Status;
	label?: string;
	size?: keyof typeof SIZES;
}) {
	return (
		<svg
			viewBox="0 0 14 14"
			role={label === undefined ? undefined : "img"}
			aria-label={label}
			aria-hidden={label === undefined}
			className={cx("shrink-0", SIZES[size], COLORS[status])}
		>
			<Shape status={status} />
		</svg>
	);
}

/**
 * The ring every status but done is drawn on: radius 6 around the grid's centre, 1.5 wide, so its
 * outer edge meets the grid's (6 + 1.5 / 2 = 6.75 of 7).
 */
const RING = { cx: 7, cy: 7, r: 6, fill: "none", stroke: "currentColor", strokeWidth: 1.5 };

/**
 * The backlog ring's dashes: 12 around its circumference, each 1.4 long.
 *   2π × 6 ≈ 37.7 → 37.7 / 12 ≈ 3.14 per dash and gap → 1.4 drawn, 1.74 left out
 */
const BACKLOG_DASHES = "1.4 1.74";

/**
 * The status's shape inside the icon:
 *   backlog     → the ring, dashed
 *   todo        → the ring
 *   in-progress → the ring, and inside it the right half of a disc of radius 3.5, from the top
 *                 (7, 3.5) round to the bottom (7, 10.5)
 *   in-review   → the ring, and inside it three quarters of that disc, from the top round to
 *                 the left (3.5, 7)
 *   done        → a disc filling the grid, a check cut out of it (Done)
 */
function Shape({ status }: { status: Status }) {
	if (status === "backlog") return <circle {...RING} strokeDasharray={BACKLOG_DASHES} />;
	if (status === "todo") return <circle {...RING} />;
	if (status === "in-progress") return <Pie d="M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z" />;
	if (status === "in-review") return <Pie d="M7 7 V3.5 A3.5 3.5 0 1 1 3.5 7 Z" />;
	return <Done />;
}

/** The ring with part of a disc inside it, drawn by `d`. */
function Pie({ d }: { d: string }) {
	return (
		<>
			<circle {...RING} />
			<path d={d} fill="currentColor" />
		</>
	);
}

/**
 * The done disc with its check cut out, so whatever is behind the icon (a row lit on hover)
 * shows through the check. The mask keeps the disc (white) but the check's stroke (black); its
 * id is the icon's own, as several icons share a page.
 *   check: from (4.2, 7.2) down to (6.2, 9.1), then up to (9.8, 5.2), 1.5 wide with round ends
 */
function Done() {
	const mask = useId();
	return (
		<>
			<mask id={mask}>
				<circle cx={7} cy={7} r={7} fill="white" />
				<path
					d="M4.2 7.2 L6.2 9.1 L9.8 5.2"
					fill="none"
					stroke="black"
					strokeWidth={1.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</mask>
			<circle cx={7} cy={7} r={7} fill="currentColor" mask={`url(#${mask})`} />
		</>
	);
}
