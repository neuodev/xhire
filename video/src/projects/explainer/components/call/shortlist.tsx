import type { CSSProperties } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { beats } from "@/projects/explainer/components/call/beats";
import { MINI, rowTop, SHORTLIST, useLayout } from "@/projects/explainer/components/call/layout";
import { ENTRIES, type Entry, FOCUS } from "@/projects/explainer/components/call/people";
import { Card } from "@/projects/explainer/components/card";
import { Wave } from "@/projects/explainer/components/interviews/wave";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { prose } from "@/projects/explainer/language";
import { Mark } from "@/shared/brand";
import { LogosLinkedinIcon, LucideGlobe, SimpleIconsGithub } from "@/shared/icons";
import { color, radius, space, text } from "@/shared/theme";

/** Frames the grey rows take to leave, and the three that stay take to close up after them. */
const LEAVE = 6;
/** Frames the three that stay take to close up after the grey rows leave. */
const CLOSE = 12;

/**
 * The profiles from the screening scene, in its column. On "يستاهل" the three who deserve a
 * call are ringed blue and the rest grey out; then the grey ones leave, the three close up
 * around the middle one and each starts its own small call with Xhire.
 */
export function Shortlist() {
	const sorted = [...ENTRIES].sort((a, b) => Number(a.slot !== null) - Number(b.slot !== null));
	return sorted.map((entry) => (
		<Row
			key={entry.person.name}
			entry={entry}
			order={ENTRIES.indexOf(entry)}
		/>
	));
}

/**
 * One row. `order` is its place in the column of five, top first; the grey rows are drawn
 * first so the ones that stay pass over them while closing up.
 */
function Row({ entry, order }: { entry: Entry; order: number }) {
	const frame = useCurrentFrame();
	const { column } = useLayout();
	const enter = progress({ frame, at: beats.enter + order, frames: 8 });
	const opacity = enter * fate({ frame, slot: entry.slot });
	if (opacity <= 0) return null;

	return (
		<Card
			style={{
				position: "absolute",
				left: column.left + slide({ frame, column }),
				top: top({ frame, order, slot: entry.slot, column }) + 16 * (1 - enter),
				width: SHORTLIST.width,
				height: SHORTLIST.height,
				boxSizing: "border-box",
				padding: `0 ${space("md")}px`,
				display: "flex",
				alignItems: "center",
				gap: space("sm"),
				opacity,
			}}
		>
			<Focus slot={entry.slot} />
			<Avatar
				size={SHORTLIST.avatar}
				shade={entry.person.shade}
				ring="link"
				ringProgress={ring({ frame, slot: entry.slot })}
			/>
			<Identity entry={entry} />
			<End entry={entry} />
		</Card>
	);
}

type Column = { left: number; centred: number; before: number; after: number };

/**
 * How far from its place the column sits: centred in the frame until it glides aside to make
 * room for the call. Landscape: 560 px right (its middle at x 960), gliding left. Portrait:
 * 140 px left (its middle at x 540), gliding right.
 */
function slide({ frame, column }: { frame: number; column: Column }): number {
	const centred = column.centred - SHORTLIST.width / 2 - column.left;
	return interpolate(frame, [beats.slide, beats.slide + 14], [centred, 0], {
		...clamp,
		easing: glide,
	});
}

/**
 * How much of a row shows: a deserving row stays whole; a grey one dims to 35% on "يستاهل"
 * and leaves just before "بيعمله", as the others start closing up.
 */
function fate({ frame, slot }: { frame: number; slot: number | null }): number {
	if (slot !== null) return 1;
	const dim = interpolate(frame, [beats.pick, beats.pick + 8], [1, 0.35], clamp);
	const leave = interpolate(frame, [beats.focus - 2, beats.focus - 2 + LEAVE], [1, 0], clamp);
	return dim * leave;
}

/**
 * A row's top: its place among five, then, for the ones that stay, their slot among three.
 * Landscape: خالد goes from 158 to 278, مصطفى stays at 398 and يوسف rises from 638 to 518.
 * Portrait, where the three also rise to sit beside the call: خالد goes from 458 to 352,
 * مصطفى from 698 to 472 and يوسف from 938 to 592.
 */
function top({
	frame,
	order,
	slot,
	column,
}: {
	frame: number;
	order: number;
	slot: number | null;
	column: Column;
}) {
	const before = rowTop({ slot: order, count: ENTRIES.length, centre: column.before });
	if (slot === null) return before;
	const after = rowTop({ slot, count: 3, centre: column.after });
	const start = beats.focus;
	return interpolate(frame, [start, start + CLOSE], [before, after], { ...clamp, easing: glide });
}

/** How much of the blue ring is drawn: the three deserving rows, top to bottom, two frames apart. */
function ring({ frame, slot }: { frame: number; slot: number | null }): number {
	if (slot === null) return 0;
	return progress({ frame, at: beats.pick + slot * 2, frames: 12 });
}

/** The blue outline of the row whose call we follow, as its call opens beside it. */
function Focus({ slot }: { slot: number | null }) {
	const frame = useCurrentFrame();
	if (slot !== FOCUS) return null;

	return (
		<div
			style={{
				position: "absolute",
				inset: -2,
				border: `2px solid ${color("link")}`,
				borderRadius: radius("md"),
				opacity: progress({ frame, at: beats.focus + 4, frames: 10 }),
			}}
		/>
	);
}

/**
 * The applicant's name in the film's language over their role in English, as in the screening
 * scene.
 */
function Identity({ entry }: { entry: Entry }) {
	return (
		<div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
			<div style={{ ...prose("label-sm"), color: color("ink") }}>{entry.person.name}</div>
			<div style={{ ...text("body-sm"), direction: "ltr", color: color("mute") }}>
				{entry.person.role}
			</div>
		</div>
	);
}

/**
 * The row's far end: the sources the screening read, which give way to a live call once the
 * row's call starts.
 */
function End({ entry }: { entry: Entry }) {
	const frame = useCurrentFrame();
	const on = live({ frame, slot: entry.slot });

	return (
		<div style={{ position: "relative", width: 112, height: MINI.disc }}>
			<Sources opacity={1 - on} />
			<Live
				seed={entry.person.name}
				opacity={on}
			/>
		</div>
	);
}

/**
 * How far a row's call has started: never for a grey row; for the three, top to bottom, two
 * frames apart from just after "بيعمله".
 */
function live({ frame, slot }: { frame: number; slot: number | null }): number {
	if (slot === null) return 0;
	return progress({ frame, at: beats.focus + 4 + slot * 2, frames: 8 });
}

/** GitHub, LinkedIn and the portfolio, as the screening scene's profiles show them. */
function Sources({ opacity }: { opacity: number }) {
	if (opacity <= 0) return null;

	return (
		<div style={{ ...end, gap: space("xs"), opacity }}>
			<SimpleIconsGithub
				size={SHORTLIST.mark}
				color={color("ink")}
			/>
			<LogosLinkedinIcon size={SHORTLIST.mark} />
			<LucideGlobe
				size={SHORTLIST.mark}
				color={color("ink")}
			/>
		</div>
	);
}

/** A small call: the Xhire mark on ink beside its voice, speaking. */
function Live({ seed, opacity }: { seed: string; opacity: number }) {
	if (opacity <= 0) return null;

	return (
		<div style={{ ...end, gap: space("xs") / 2, opacity }}>
			<Disc />
			<Wave
				seed={seed}
				bars={MINI.bars}
				width={MINI.bar}
				gap={MINI.gap}
				height={MINI.height}
				color={color("link")}
				level={opacity}
			/>
		</div>
	);
}

function Disc() {
	return (
		<div
			style={{
				width: MINI.disc,
				height: MINI.disc,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				borderRadius: "50%",
				background: color("ink"),
			}}
		>
			<Mark
				height={MINI.mark}
				inverted
			/>
		</div>
	);
}

/** Both ends sit against the row's end edge (its left, in Arabic), vertically centred. */
const end = {
	position: "absolute",
	insetInlineEnd: 0,
	top: 0,
	bottom: 0,
	display: "flex",
	alignItems: "center",
} satisfies CSSProperties;
