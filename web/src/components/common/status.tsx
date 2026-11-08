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
 *   ⊗ stopped     a filled grey circle with a cross cut out: it went no further (an invitation expired)
 *
 * Each record maps its own statuses onto these (e.g. PUBLICATION below), so the same state looks
 * the same everywhere.
 */

import { type ApplicantState, STATUS_BY_STATE } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { useId } from "react";

/** The statuses an icon can show, from not started to finished. */
export type Status = "backlog" | "todo" | "in-progress" | "in-review" | "done" | "stopped";

/** Each status's colour, DESIGN.md §2's issue-status colours (globals.css' --status-*). */
const COLORS: Record<Status, string> = {
	backlog: "text-status-backlog",
	todo: "text-status-todo",
	"in-progress": "text-status-in-progress",
	"in-review": "text-status-in-progress",
	done: "text-status-done",
	stopped: "text-status-stopped",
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
 * How an applicant's state is marked: by its status (STATUS_BY_STATE), a submitted assessment as
 * under review, as it waits on our evaluation.
 */
export function statusOf(state: ApplicantState): Status {
	if (state === "submitted") return "in-review";
	return STATUS_BY_STATE[state];
}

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
 * How much of a disc of radius 3.5 fills the ring, clockwise from its top (7, 3.5): half, round to
 * the bottom (7, 10.5); most, three quarters, round to the left (3.5, 7).
 */
const PIES = {
	half: "M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z",
	most: "M7 7 V3.5 A3.5 3.5 0 1 1 3.5 7 Z",
};

/** The check cut out of the done disc. */
const CHECK = "M4.2 7.2 L6.2 9.1 L9.8 5.2";

/** The cross cut out of the stopped disc. */
const CROSS = "M5 5 L9 9 M9 5 L5 9";

/**
 * The status's shape inside the icon:
 *   backlog     → the ring, dashed
 *   todo        → the ring
 *   in-progress → the ring, and half a disc inside it
 *   in-review   → the ring, and three quarters of a disc inside it
 *   done        → a disc filling the grid, a check cut out of it
 *   stopped     → a disc filling the grid, a cross cut out of it
 */
function Shape({ status }: { status: Status }) {
	if (status === "backlog") return <circle {...RING} strokeDasharray={BACKLOG_DASHES} />;
	if (status === "todo") return <circle {...RING} />;
	if (status === "in-progress") return <Pie d={PIES.half} />;
	if (status === "in-review") return <Pie d={PIES.most} />;
	if (status === "stopped") return <CutDisc d={CROSS} />;
	return <CutDisc d={CHECK} />;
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
 * A disc with `d` cut out, so whatever is behind the icon (a row lit on hover) shows through it.
 * The mask keeps the disc (white) but the stroke of `d` (black), 1.5 wide with round ends; its id
 * is the icon's own, as several icons share a page.
 */
function CutDisc({ d }: { d: string }) {
	const mask = useId();
	return (
		<>
			<mask id={mask}>
				<circle cx={7} cy={7} r={7} fill="white" />
				<path
					d={d}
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
