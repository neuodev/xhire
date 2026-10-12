import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/pipeline/beats";
import {
	onScreen,
	type Person,
	PODIUM,
	project,
	RIVER,
	SHORTLIST,
} from "@/projects/explainer/components/pipeline/layout";
import { prose } from "@/projects/explainer/language";
import { color, radius } from "@/shared/theme";
import { numeral } from "@/shared/type";

/**
 * Each rank's place in the row, counting from the start (right, where Arabic reads from): the
 * first in the middle where the river ends, the second and third beside it, the fourth and
 * fifth outside them. English mirrors the row with the river: the second to the left of the
 * first, and the row around x 580.
 *
 *   x:     176   312   448   584   720   (left edges, 104 + 32 apart)
 *   rank:   5     3     1     2     4
 */
const PLACES: Record<number, number> = { 1: 0, 2: 1, 3: -1, 4: 2, 5: -2 };

/** Where the river ends on screen, in the language being drawn: the five come out of it. */
function mouth(): { x: number; y: number } {
	const point = project({ point: { x: RIVER.left, y: RIVER.middle }, format: "portrait" });
	return { ...point, x: onScreen({ x: point.x, format: "portrait" }) };
}

/**
 * Portrait's best five: their faces come out of the river's end one by one, the first into the
 * middle, and line up under it. On "أحسن" the first lifts with a blue ring and its rank, and
 * the other four step back.
 */
export function Podium({ gone }: { gone: number }) {
	return (
		<AbsoluteFill style={{ opacity: 1 - gone, scale: 1 - 0.06 * gone }}>
			{SHORTLIST.map((person) => (
				<Face
					key={person.id}
					person={person}
				/>
			))}
		</AbsoluteFill>
	);
}

/**
 * One of the five: it slides out of the river's mouth to its place, growing from a dot.
 * Example: the second starts 3 frames after the first and lands 136 px right of it.
 */
function Face({ person }: { person: Person }) {
	const frame = useCurrentFrame();
	const place = PLACES[person.rank];
	if (place === undefined) throw new Error(`No podium place for rank ${person.rank}`);
	const centre = onScreen({
		x: PODIUM.centre + place * (PODIUM.size + PODIUM.gap),
		format: "portrait",
	});
	const left = centre - PODIUM.size / 2;
	const end = mouth();
	const start = beats.cards + (person.rank - 1) * 3;
	const enter = interpolate(frame, [start, start + 14], [0, 1], { ...clamp, easing: glide });
	const lift = progress({ frame, at: beats.best, frames: 16 });
	const first = person.rank === 1;
	const raise = first ? lift : 0;
	const back = first ? 0 : lift;
	const from = {
		x: end.x - centre,
		y: end.y - (PODIUM.top + PODIUM.size / 2),
	};

	return (
		<div
			style={{
				position: "absolute",
				left,
				top: PODIUM.top,
				width: PODIUM.size,
				height: PODIUM.size,
				opacity: Math.min(1, enter * 2) * (1 - 0.5 * back),
				translate: `${from.x * (1 - enter)}px ${from.y * (1 - enter) - 10 * raise}px`,
				scale: (0.3 + 0.7 * enter) * (1 + 0.1 * raise),
			}}
		>
			<Avatar
				size={PODIUM.size}
				shade={person.shade}
				ring="link"
				ringProgress={raise}
			/>
			<Rank
				person={person}
				shown={raise}
			/>
		</div>
	);
}

/** The first one's rank, a blue badge on its top corner at the start side. */
function Rank({ person, shown }: { person: Person; shown: number }) {
	if (person.rank !== 1 || shown <= 0) return null;

	return (
		<div
			style={{
				...prose("label-sm"),
				position: "absolute",
				top: -8,
				insetInlineStart: -8,
				width: 40,
				height: 40,
				borderRadius: radius("pill"),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: color("link"),
				color: color("on-primary"),
				opacity: shown,
				scale: 0.6 + 0.4 * shown,
			}}
		>
			{numeral(person.rank)}
		</div>
	);
}
