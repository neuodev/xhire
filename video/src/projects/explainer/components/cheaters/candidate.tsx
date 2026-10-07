import { interpolate, interpolateColors, useCurrentFrame } from "remotion";
import { Card } from "@/projects/explainer/components/card";
import { card } from "@/projects/explainer/components/cheaters/layout";
import { Peel } from "@/projects/explainer/components/cheaters/peel";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { arabic } from "@/projects/explainer/components/type";
import { LucideCheck, LucideX } from "@/shared/icons";
import { color, radius, space, text } from "@/shared/theme";

const ROWS = [
	{ id: "task", label: "الـ task", tick: beat.tick.task, flip: beat.flip.task },
	{ id: "project", label: "الـ project", tick: beat.tick.project, flip: beat.flip.project },
	{
		id: "interview",
		label: "الـ interview",
		tick: beat.tick.interview,
		flip: beat.flip.interview,
	},
];

type Row = (typeof ROWS)[number];

// The perfect candidate: name, role, three ticked checks and a photo. It turns red when the
// photo peels off, then shrinks into the right column as the index of the reveals.
export function Candidate() {
	const frame = useCurrentFrame();
	const enter = progress({ frame, at: 0, frames: 10 });
	const move = interpolate(frame, [beat.shrink.from, beat.shrink.to], [0, 1], {
		...clamp,
		easing: glide,
	});
	const edge = interpolateColors(
		frame,
		[beat.alarm, beat.alarm + 4],
		[color("hairline"), color("error")],
	);

	return (
		<div
			style={{
				position: "absolute",
				left: card.centerX - card.width / 2,
				top: card.centerY - card.height / 2,
				width: card.width,
				height: card.height,
				opacity: enter,
				translate: `${move * (card.indexX - card.centerX)}px ${(1 - enter) * 24}px`,
				scale: (1 - move * (1 - card.indexScale)) * (0.97 + 0.03 * enter),
			}}
		>
			<Card
				lifted
				style={{
					width: "100%",
					height: "100%",
					boxSizing: "border-box",
					display: "flex",
					gap: card.gap,
					border: `2px solid ${edge}`,
				}}
			>
				<Details />
				<Peel />
			</Card>
		</div>
	);
}

// The card's start side: who the candidate claims to be and what they passed.
function Details() {
	return (
		<div
			style={{
				flex: 1,
				display: "flex",
				flexDirection: "column",
				justifyContent: "center",
				alignItems: "flex-start",
			}}
		>
			<div style={arabic("heading-md")}>عمر خالد</div>
			<Role />
			<Checks />
		</div>
	);
}

// The claimed role, struck through in red once the photo is gone.
function Role() {
	const frame = useCurrentFrame();
	const strike = progress({ frame, at: beat.alarm + 2, frames: 8 });

	return (
		<div
			style={{
				...text("body-md"),
				direction: "ltr",
				position: "relative",
				color: color("mute"),
			}}
		>
			Senior software engineer
			<div
				style={{
					position: "absolute",
					left: 0,
					top: "50%",
					height: 2,
					width: `${strike * 100}%`,
					background: color("error"),
				}}
			/>
		</div>
	);
}

function Checks() {
	return (
		<div
			style={{
				marginTop: space("md"),
				display: "flex",
				flexDirection: "column",
				gap: space("xs"),
				alignSelf: "stretch",
			}}
		>
			{ROWS.map((row) => (
				<Check
					key={row.id}
					row={row}
				/>
			))}
		</div>
	);
}

// One of the three things the candidate passed: ticked in at first, flipped to a red X when
// its reveal lands.
function Check({ row }: { row: Row }) {
	const frame = useCurrentFrame();
	const failed = frame >= row.flip + 3;

	return (
		<div
			style={{
				height: 64,
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: space("xs") }}>
				<Mark row={row} />
				<div style={arabic("body-lg")}>{row.label}</div>
			</div>
			<div
				style={{
					...arabic("body-md"),
					color: failed ? color("faint") : color("mute"),
					textDecorationLine: failed ? "line-through" : "none",
					textDecorationColor: color("error"),
				}}
			>
				ممتاز
			</div>
		</div>
	);
}

// The round mark before a check: an ink tick that turns over into a red X.
function Mark({ row }: { row: Row }) {
	const frame = useCurrentFrame();
	const turn = interpolate(frame, [row.flip, row.flip + 3, row.flip + 6], [1, 0, 1], clamp);
	const failed = frame >= row.flip + 3;

	return (
		<div
			style={{
				width: 48,
				height: 48,
				borderRadius: radius("full"),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: failed ? `${color("error")}14` : color("hairline-soft"),
				scale: `${turn} 1`,
			}}
		>
			<Glyph
				row={row}
				failed={failed}
			/>
		</div>
	);
}

function Glyph({ row, failed }: { row: Row; failed: boolean }) {
	const frame = useCurrentFrame();
	if (failed) {
		return (
			<LucideX
				size={28}
				color={color("error")}
			/>
		);
	}

	return (
		<LucideCheck
			size={28}
			color={color("ink")}
			draw={progress({ frame, at: row.tick, frames: 6 })}
		/>
	);
}
