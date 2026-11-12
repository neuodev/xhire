import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { Card, float } from "@/projects/explainer/components/card";
import { progress } from "@/projects/explainer/components/motion";
import { beats, leaving } from "@/projects/explainer/components/pipeline/beats";
import { type Person, SHORTLIST, STACK } from "@/projects/explainer/components/pipeline/layout";
import { Podium } from "@/projects/explainer/components/pipeline/podium";
import { FRAMES, useFormat } from "@/projects/explainer/format";
import { currentLanguage, leftOf, pick, prose } from "@/projects/explainer/language";
import { color, radius, space } from "@/shared/theme";
import { numeral } from "@/shared/type";

const AVATAR = 64;

/**
 * The best five where the river ends, ranked. On "أحسن" the first lifts off with a blue ring
 * and its rank, and the other four step back. Landscape lists them by name beside the river's
 * end; portrait lines up their faces under it (podium.tsx).
 */
export function Ranking() {
	const frame = useCurrentFrame();
	const format = useFormat();
	const gone = leaving(frame);
	if (gone >= 1) return null;
	if (format === "portrait") return <Podium gone={gone} />;

	return (
		<AbsoluteFill style={{ opacity: 1 - gone, scale: 1 - 0.06 * gone }}>
			{SHORTLIST.map((person) => (
				<Row
					key={person.id}
					person={person}
				/>
			))}
		</AbsoluteFill>
	);
}

/**
 * One of the five: it slides out of the river, the fifth first and the first last. The stack
 * sits where the river ends: on its left in Arabic (x 140), on its right in English (x 1340).
 */
function Row({ person }: { person: Person }) {
	const frame = useCurrentFrame();
	const enter = progress({
		frame,
		at: beats.cards + (SHORTLIST.length - person.rank) * 3,
		frames: 12,
	});
	const lift = progress({ frame, at: beats.best, frames: 16 });
	const first = person.rank === 1;
	const raise = first ? lift : 0;
	const back = first ? 0 : lift;

	return (
		<div
			style={{
				position: "absolute",
				left: leftOf({
					language: currentLanguage(),
					left: STACK.left,
					size: STACK.width,
					width: FRAMES.landscape.width,
				}),
				top: STACK.top + (person.rank - 1) * (STACK.height + STACK.gap),
				width: STACK.width,
				height: STACK.height,
				opacity: enter * (1 - 0.45 * back),
				translate: `${pick({ ar: 1, en: -1 }) * (1 - enter) * 48}px ${-12 * raise}px`,
				scale: 1 + 0.03 * raise,
			}}
		>
			<Shadow strength={raise} />
			<Card
				style={{
					position: "absolute",
					inset: 0,
					boxSizing: "border-box",
					padding: `0 ${space("sm")}px`,
					display: "flex",
					alignItems: "center",
					gap: space("sm"),
				}}
			>
				<Avatar
					size={AVATAR}
					shade={person.shade}
					ring="link"
					ringProgress={raise}
				/>
				<div
					style={{
						...prose("body-lg"),
						flex: 1,
						fontWeight: 500,
						color: color("ink"),
						// "Mazen Hassan", the longest name, is 218 px of the 228 beside the rank; a
						// longer one would run into the gap rather than break onto a second line.
						whiteSpace: "nowrap",
					}}
				>
					{person.name}
				</div>
				<Rank
					person={person}
					shown={raise}
				/>
			</Card>
		</div>
	);
}

/** DESIGN.md's floating shadow under a row, faded in as it lifts. */
function Shadow({ strength }: { strength: number }) {
	if (strength <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				borderRadius: radius("md"),
				boxShadow: float(),
				opacity: strength,
			}}
		/>
	);
}

/** The first one's rank, at the end of its row. */
function Rank({ person, shown }: { person: Person; shown: number }) {
	if (person.rank !== 1 || shown <= 0) return null;

	return (
		<div
			style={{
				...prose("label-sm"),
				width: 48,
				height: 48,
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
