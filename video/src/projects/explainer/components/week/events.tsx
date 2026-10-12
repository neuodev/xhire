import type { ReactNode } from "react";
import { interpolate, interpolateColors } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { clamp } from "@/projects/explainer/components/motion";
import type { Final, Hire, Shade, Work } from "@/projects/explainer/components/week/data";
import {
	type Box,
	cardX,
	FACE,
	SIDE_GAP,
	SPLIT,
	slot,
	useColumns,
} from "@/projects/explainer/components/week/layout";
import { pick } from "@/projects/explainer/language";
import { color, radius, text } from "@/shared/theme";

/**
 * How each kind of event looks on a frame, every value 0 to 1.
 *   shown: it is on the calendar (it rises into place as it comes in).
 *   aside: a hiring event has landed on it and taken the start side of its column.
 *   declined: it is struck through and drawn hollow, as Google Calendar shows a declined event.
 *   red: the candidate turned out unfit.
 *   ring: the best candidate's blue ring, drawing in.
 */
export type WorkLook = { shown: number; aside: number; declined: number };
/** How a hiring event looks on a frame, every value 0 to 1 (see WorkLook). */
export type HireLook = { shown: number; red: number };
/** How a final event looks on a frame, every value 0 to 1 (see WorkLook). */
export type FinalLook = { shown: number; ring: number };

/** The hairline every event is drawn with, in the card's own pixels. */
const LINE = 2;

/**
 * One line of 24 px type (the title) at its 32 px line height. The hour gutter already says when
 * each event is, so events carry their title alone.
 */
const TITLE = 32;

/**
 * The team's own work: a soft grey event with a grey stripe at its start (right) edge. When a
 * hiring event lands on it, it narrows to the end side; when the person stops it, it turns
 * hollow and its title is struck through.
 */
export function WorkEvent({ work, look, fine }: { work: Work; look: WorkLook; fine: number }) {
	const box = slot({ columns: useColumns(), ...work });
	const width = interpolate(look.aside, [0, 1], [box.width, box.width - SPLIT - SIDE_GAP], clamp);
	const declined = look.declined;
	// On a small card (`fine` 0) a declined event is gone altogether, so the hiring event that
	// took its hour fills the column alone and the week reads as clean blocks.
	const kept = 1 - declined * (1 - fine);

	return (
		<Event
			box={{ ...box, width }}
			fill={interpolateColors(declined, [0, 1], [color("hairline-soft"), color("canvas-elevated")])}
			edge={interpolateColors(declined, [0, 1], [color("hairline-soft"), color("hairline")])}
			shown={look.shown * kept}
			rise={12}
		>
			<Stripe
				tint={color("faint")}
				opacity={1 - declined}
			/>
			<Lines
				box={box}
				fine={fine}
				inset={interpolate(look.aside, [0, 1], [24, 14], clamp)}
			>
				<Struck
					title={work.title}
					declined={declined}
				/>
			</Lines>
		</Event>
	);
}

/**
 * A hiring event: a solid ink event with the candidate's face. It takes the start side of a
 * busy hour, or the whole column in a free one, and turns red when the candidate is unfit. On
 * a small card the work it pushed aside is gone, so it widens to the whole column.
 */
export function HireEvent({ hire, look, fine }: { hire: Hire; look: HireLook; fine: number }) {
	const box = slot({ columns: useColumns(), day: hire.day, from: hire.from, to: hire.from + 1 });
	const width = hire.over ? interpolate(fine, [0, 1], [box.width, SPLIT]) : box.width;
	const fill = interpolateColors(look.red, [0, 1], [color("ink"), color("error")]);

	return (
		<Event
			box={{ ...box, x: box.x + box.width - width, width }}
			fill={fill}
			edge={color("canvas-elevated")}
			shown={look.shown}
			rise={-24}
		>
			<Lines
				box={box}
				fine={fine}
				tint={color("on-primary")}
				inset={16}
			>
				<span>{hire.title}</span>
			</Lines>
			<Face shade={hire.shade} />
		</Event>
	);
}

/**
 * One of the best five on the team's week, blue for the good outcome, with a blue ring drawing
 * round the candidate's face. The team hires one person, so only the best (rank 1) gets the job
 * offer, in solid blue; the other four are the shortlist behind them, in soft blue.
 */
export function FinalEvent({ final, look, fine }: { final: Final; look: FinalLook; fine: number }) {
	const box = slot({ columns: useColumns(), day: final.day, from: final.from, to: final.from + 1 });
	const offer = final.rank === 1;
	const ink = offer ? color("on-primary") : color("link-deep");

	return (
		<Event
			box={box}
			fill={offer ? color("link") : color("link-soft")}
			edge={offer ? color("link") : color("link-soft")}
			shown={look.shown}
			rise={0}
		>
			<Stripe tint={offer ? color("on-primary") : color("link")} />
			<Lines
				box={box}
				fine={fine}
				tint={ink}
			>
				<span>{offer ? "Job offer" : "Shortlisted"}</span>
			</Lines>
			<Face
				shade={final.shade}
				ring={look.ring}
			/>
		</Event>
	);
}

type EventProps = {
	box: Box;
	fill: string;
	edge: string;
	shown: number;
	/** How far it travels as it comes in: positive rises from below, negative drops from above. */
	rise: number;
	children: ReactNode;
};

/** Drawn at its Arabic box, mirrored on the card in English (cardX). */
function Event({ box, fill, edge, shown, rise, children }: EventProps) {
	const columns = useColumns();

	return (
		<div
			style={{
				position: "absolute",
				left: cardX({ columns, x: box.x, width: box.width }),
				top: box.y,
				width: box.width,
				height: box.height,
				boxSizing: "border-box",
				borderRadius: radius("sm"),
				background: fill,
				border: `${LINE}px solid ${edge}`,
				overflow: "hidden",
				opacity: shown,
				translate: `0 ${rise * (1 - shown)}px`,
			}}
		>
			{children}
		</div>
	);
}

/**
 * The colour bar along an event's start edge (right in Arabic, left in English). A declined
 * event loses it, as in Google Calendar.
 */
function Stripe({ tint, opacity = 1 }: { tint: string; opacity?: number }) {
	return (
		<div
			style={{
				position: "absolute",
				[start()]: 8,
				top: 8,
				bottom: 8,
				width: 4,
				borderRadius: 2,
				background: tint,
				opacity,
			}}
		/>
	);
}

/** The event's start and end sides, as CSS sides. */
function start(): "right" | "left" {
	return pick({ ar: "right", en: "left" });
}

/** The event's end side, as a CSS side. */
function end(): "right" | "left" {
	return pick({ ar: "left", en: "right" });
}

/**
 * The title, aligned at the start edge. A one-hour event centres it (68 px tall, 32 of
 * text); a longer one keeps it 12 px from its top, as Google Calendar does.
 * `inset` clears the stripe; an event without one sits closer to its edge.
 */
function Lines({
	box,
	fine,
	tint = color("ink"),
	inset = 24,
	children,
}: {
	box: Box;
	fine: number;
	tint?: string;
	inset?: number;
	children: ReactNode;
}) {
	return (
		<div
			style={{
				...text("body-sm"),
				fontWeight: 500,
				position: "absolute",
				[start()]: inset - LINE,
				top: Math.min(12, (box.height - TITLE) / 2 - LINE),
				display: "flex",
				flexDirection: "column",
				alignItems: pick({ ar: "flex-end", en: "flex-start" }),
				direction: "ltr",
				whiteSpace: "nowrap",
				color: tint,
				opacity: fine,
			}}
		>
			{children}
		</div>
	);
}

/**
 * A work title that greys and gets a line drawn through it, from its start edge, as the work
 * is declined.
 */
function Struck({ title, declined }: { title: string; declined: number }) {
	return (
		<span
			style={{
				position: "relative",
				color: interpolateColors(declined, [0, 1], [color("ink"), color("mute")]),
			}}
		>
			{title}
			<span
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					top: "50%",
					height: LINE,
					background: color("mute"),
					transform: `scaleX(${declined})`,
					transformOrigin: start(),
				}}
			/>
		</span>
	);
}

/**
 * The candidate's face at the event's end (left in Arabic, right in English), centred on its
 * height.
 */
function Face({ shade, ring }: { shade: Shade; ring?: number }) {
	const tone = ring === undefined ? undefined : "link";

	return (
		<div
			style={{
				position: "absolute",
				[end()]: 12 - LINE,
				top: "50%",
				translate: `0 ${-FACE / 2}px`,
				display: "flex",
			}}
		>
			<Avatar
				size={FACE}
				shade={shade}
				ring={tone}
				ringProgress={ring}
			/>
		</div>
	);
}
