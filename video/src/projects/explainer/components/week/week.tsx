import type { ReactNode } from "react";
import { float } from "@/projects/explainer/components/card";
import {
	LucideChevronLeft,
	LucideChevronRight,
} from "@/projects/explainer/components/week/chevrons";
import {
	type Final,
	type Hire,
	hourLabel,
	type Schedule,
	type Work,
} from "@/projects/explainer/components/week/data";
import {
	FinalEvent,
	type FinalLook,
	HireEvent,
	type HireLook,
	WorkEvent,
	type WorkLook,
} from "@/projects/explainer/components/week/events";
import {
	BAR,
	CARD,
	type Columns,
	cardX,
	columnX,
	FIRST,
	GUTTER,
	HEAD,
	hourY,
	LAST,
	type Place,
	useColumns,
} from "@/projects/explainer/components/week/layout";
import { currentLanguage, pick } from "@/projects/explainer/language";
import { border, color, radius, space, text } from "@/shared/theme";

/**
 * What a scene decides on each frame: how every event looks, and how much of the small type
 * shows (`fine`), which fades out when the card is scaled down too far to read it.
 */
export type Looks = {
	fine: number;
	work: (work: Work) => WorkLook;
	hire: (hire: Hire) => HireLook;
	final: (final: Final) => FinalLook;
};

type WeekProps = {
	schedule: Schedule;
	finals?: Final[];
	place: Place;
	opacity?: number;
	looks: Looks;
	/**
	 * How much of the hour gutter shows, 1 all of it, 0 none. Once the hour labels have faded
	 * on a small card the empty gutter would read as a gap, so it folds away with them.
	 */
	gutter?: number;
	/**
	 * How much of the top bar shows, 1 all of it, 0 none: on a small card Today, the arrows
	 * and the month are gone, so the empty bar folds away too and the days head the card.
	 */
	bar?: number;
};

const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu"];

/** Sunday 11 October 2026 opens the week. */
const SUNDAY = 11;

/**
 * One person's week in Google Calendar's week view, drawn at full size and scaled to `place`.
 * The team scene and the saved scene share it, so the week reads as the same one in both.
 */
export function Week({
	schedule,
	finals = [],
	place,
	opacity = 1,
	looks,
	gutter = 1,
	bar = 1,
}: WeekProps) {
	const columns = useColumns();
	const width = shownWidth({ columns, gutter });
	const height = shownHeight(bar);

	return (
		<div
			style={{
				position: "absolute",
				left: place.x,
				top: place.y,
				width,
				height,
				transform: `scale(${place.scale})`,
				transformOrigin: "0 0",
				opacity,
			}}
		>
			<Sheet />
			<Clip
				width={width}
				height={height}
			>
				<div
					style={{
						position: "absolute",
						inset: 0,
						translate: `${folded({ columns, gutter })}px ${height - CARD.height}px`,
					}}
				>
					<Inside
						schedule={schedule}
						finals={finals}
						looks={looks}
					/>
				</div>
			</Clip>
		</div>
	);
}

/**
 * The card's width with `gutter` of its hour gutter showing: in landscape 1680 in full and
 * 1568 with none, in portrait 768 and 656.
 */
export function shownWidth({ columns, gutter }: { columns: Columns; gutter: number }): number {
	return columns.width - GUTTER * (1 - gutter);
}

/**
 * How far the card's insides shift left as the gutter folds away. The Arabic gutter is on the
 * right, past the shown width, so the clip alone hides it; the English one is on the left, so
 * the days move over it. Example: with the gutter half folded, English shifts by -56.
 */
function folded({ columns, gutter }: { columns: Columns; gutter: number }): number {
	if (currentLanguage() === "ar") return 0;
	return -(columns.width - shownWidth({ columns, gutter }));
}

/** The card's height with `bar` of its top bar showing: 784 in full, 688 with none. */
export function shownHeight(bar: number): number {
	return CARD.height - BAR * (1 - bar);
}

/**
 * Cuts what lies past the card's shown width and height (the folded gutter and bar), inside
 * its rounded corners. The sheet stays outside it, so its shadow is not cut.
 */
function Clip({ width, height, children }: { width: number; height: number; children: ReactNode }) {
	return (
		<div
			style={{
				position: "absolute",
				left: 0,
				top: 0,
				width,
				height,
				overflow: "hidden",
				borderRadius: radius("md"),
			}}
		>
			{children}
		</div>
	);
}

type InsideProps = { schedule: Schedule; finals: Final[]; looks: Looks };

/**
 * Everything drawn on the card, in the card's own full-size coordinates.
 * Only the days the format shows carry events: a portrait card stops at Monday.
 */
function Inside({ schedule, finals, looks }: InsideProps) {
	const { days } = useColumns();
	const shows = ({ day }: { day: number }) => day < days;

	return (
		<>
			<Grid />
			<Bar fine={looks.fine} />
			<Days />
			<Hours fine={looks.fine} />
			{schedule.work.filter(shows).map((work) => (
				<WorkEvent
					key={work.id}
					work={work}
					look={looks.work(work)}
					fine={looks.fine}
				/>
			))}
			{schedule.hires.filter(shows).map((hire) => (
				<HireEvent
					key={hire.id}
					hire={hire}
					look={looks.hire(hire)}
					fine={looks.fine}
				/>
			))}
			{finals.filter(shows).map((final) => (
				<FinalEvent
					key={final.id}
					final={final}
					look={looks.final(final)}
					fine={looks.fine}
				/>
			))}
		</>
	);
}

/** The white card itself, lifted off the canvas. */
function Sheet() {
	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				background: color("canvas-elevated"),
				border: border(),
				borderRadius: radius("md"),
				boxShadow: float(),
			}}
		/>
	);
}

/** The hairlines: under the top bar, one per hour, one between days, and the gutter's edge. */
function Grid() {
	const columns = useColumns();
	const rows = Array.from({ length: LAST - FIRST }, (_, index) => FIRST + index);
	const lines = Array.from({ length: columns.days - 1 }, (_, day) => columnX({ columns, day }));

	return (
		<>
			<Rule
				x={0}
				y={BAR}
				width={columns.width}
				height={2}
			/>
			{rows.map((hour) => (
				<Rule
					key={hour}
					x={0}
					y={hourY(hour)}
					width={hour === FIRST ? columns.width : columns.area}
					height={2}
				/>
			))}
			{lines.map((x) => (
				<Rule
					key={x}
					x={x}
					y={BAR}
					width={2}
					height={CARD.height - BAR}
				/>
			))}
			<Rule
				x={columns.area}
				y={HEAD}
				width={2}
				height={CARD.height - HEAD}
			/>
		</>
	);
}

function Rule({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
	const columns = useColumns();

	return (
		<div
			style={{
				position: "absolute",
				left: cardX({ columns, x, width }),
				top: y,
				width,
				height,
				background: color("hairline"),
			}}
		/>
	);
}

/**
 * The top bar, from the start (the right in Arabic, the left in English): Today, the arrows,
 * the month. The far end is left free for the calendar owner's name (see label.tsx), drawn
 * outside the card so it stays readable. The arrows read back then forward either way: "‹ ›".
 */
function Bar({ fine }: { fine: number }) {
	return (
		<div
			style={{
				position: "absolute",
				[pick({ ar: "right", en: "left" })]: space("xl"),
				top: 0,
				height: BAR,
				display: "flex",
				alignItems: "center",
				gap: space("md"),
				direction: pick({ ar: "rtl", en: "ltr" }),
				// Gone by the time the bar has half folded, so its type is never cut by the fold.
				opacity: Math.max(0, 2 * fine - 1),
			}}
		>
			<Today />
			<div style={{ display: "flex", direction: "ltr", color: color("body") }}>
				<LucideChevronLeft size={32} />
				<LucideChevronRight size={32} />
			</div>
			<div style={{ ...text("heading-md"), direction: "ltr" }}>October 2026</div>
		</div>
	);
}

function Today() {
	return (
		<div
			style={{
				...text("body-sm"),
				fontWeight: 500,
				height: 48,
				padding: `0 ${space("lg")}px`,
				display: "flex",
				alignItems: "center",
				border: border(),
				borderRadius: radius("pill"),
			}}
		>
			Today
		</div>
	);
}

/**
 * Each day's name over its date, centred on its column. Kept at every scale: on a half-size
 * card the dates still read, so the four weeks read as the same week.
 */
function Days() {
	const columns = useColumns();

	return (
		<>
			{NAMES.slice(0, columns.days).map((name, day) => (
				<div
					key={name}
					style={{
						position: "absolute",
						left: cardX({ columns, x: columnX({ columns, day }), width: columns.column }),
						top: BAR,
						width: columns.column,
						height: HEAD - BAR,
						display: "flex",
						flexDirection: "column",
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<div style={{ ...text("body-sm"), fontWeight: 500, color: color("mute") }}>{name}</div>
					<div style={{ ...text("heading-md") }}>{SUNDAY + day}</div>
				</div>
			))}
		</>
	);
}

/**
 * The hour labels in the gutter, each centred on its line: 10 AM to 4 PM (9 AM sits on the
 * header's line and 5 PM on the card's foot, so neither is labelled, as in Google Calendar).
 * Each sits `space("md")` from the grid: past its right edge in Arabic, before its left edge in
 * English, where it ends there.
 */
function Hours({ fine }: { fine: number }) {
	const { area } = useColumns();
	const labelled = Array.from({ length: LAST - FIRST - 1 }, (_, index) => FIRST + 1 + index);
	const side = pick({
		ar: { left: area + space("md"), translate: "0 0" },
		en: { left: GUTTER - space("md"), translate: "-100% 0" },
	});

	return (
		<>
			{labelled.map((hour) => (
				<div
					key={hour}
					style={{
						...text("body-sm"),
						position: "absolute",
						...side,
						top: hourY(hour) - 16,
						color: color("mute"),
						direction: "ltr",
						whiteSpace: "nowrap",
						opacity: fine,
					}}
				>
					{hourLabel(hour)}
				</div>
			))}
		</>
	);
}
