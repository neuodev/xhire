import { useCurrentFrame } from "remotion";
import { visibility } from "@/projects/explainer/components/line/window";
import { progress } from "@/projects/explainer/components/motion";
import { BEST, beats, PICKED } from "@/projects/explainer/components/picked/beats";
import { landed, TAG } from "@/projects/explainer/components/picked/camera";
import { located, type Shown } from "@/projects/explainer/components/picked/layout";
import { type Format, useFormat } from "@/projects/explainer/format";
import { pick, prose } from "@/projects/explainer/language";
import { color, radius, space } from "@/shared/theme";

/**
 * Where a tag sits on its person: above in landscape's single row. In portrait's wound rows
 * neighbours stand all round, so the one picked wears theirs as a badge over the foot of their
 * own circle, and the best one, in the last row, has theirs under them, where the line ends.
 */
type Side = "above" | "badge" | "below";

/**
 * The two verdicts over the line: amber "على القد" by the one picked, then blue "أحسن واحد"
 * by the best one, far back.
 * The tags keep their size while the portrait camera pulls back to the whole line, so the amber
 * one fades as the flight starts, and the blue one waits until the camera has landed on the
 * best one, 4 frames before it settles.
 */
export function Tags() {
	const best = { landscape: beats.bestRing, portrait: landed() - 4 }[useFormat()];

	return (
		<>
			<Verdict
				position={PICKED}
				at={beats.barely}
				until={beats.best}
				side={{ landscape: "above", portrait: "badge" }}
				tone={{ fill: "warning-soft", ink: "warning-deep" }}
				label={pick({ ar: "على القد", en: "Barely" })}
			/>
			<Verdict
				position={BEST}
				at={best}
				side={{ landscape: "above", portrait: "below" }}
				tone={{ fill: "link-soft", ink: "link-deep" }}
				label={pick({ ar: "أحسن واحد", en: "The best one" })}
			/>
		</>
	);
}

type VerdictProps = {
	position: number;
	at: number;
	/** When it fades out over 6 frames, if it does. */
	until?: number;
	side: Record<Format, Side>;
	tone: { fill: string; ink: string };
	label: string;
};

/**
 * A small tag beside one applicant, rising in on its word and riding with the camera. In
 * portrait it fades through the same window as the line, so it never crosses the safe zone's
 * edge as the camera moves on.
 */
function Verdict({ position, at, until, side, tone, label }: VerdictProps) {
	const frame = useCurrentFrame();
	const format = useFormat();
	if (frame < at) return null;
	const where = located({ format, frame, position });
	const gone = until === undefined ? 0 : progress({ frame, at: until, frames: 6 });
	const shown = progress({ frame, at, frames: 10 }) * (1 - gone);
	const box = BOX[side[format]](where);
	const through = format === "portrait" ? visibility(box.extent) : 1;

	return (
		<div
			style={{
				...prose("heading-md"),
				position: "absolute",
				left: box.left,
				top: box.top,
				translate: `${box.translate.x} calc(${box.translate.y} + ${(1 - shown) * 8}px)`,
				padding: `${space("xs")}px ${space("sm")}px`,
				background: color(tone.fill),
				color: color(tone.ink),
				borderRadius: radius("sm"),
				whiteSpace: "nowrap",
				opacity: shown * through,
			}}
		>
			{label}
		</div>
	);
}

/** From a person's centre to the edge of their ring, as a share of their size (avatar.tsx). */
const RING = 29 / 48;

type Box = {
	left: number;
	top: number;
	translate: { x: string; y: string };
	extent: { x: number; y: number; halfWidth: number; halfHeight: number };
};

/** The tag as a box centred at `x`, `y`, for the window to judge. */
function extent({ x, y }: { x: number; y: number }) {
	return { x, y, halfWidth: TAG.width / 2, halfHeight: TAG.height / 2 };
}

/**
 * Where a tag sits for each side.
 *   above: landscape's, unchanged: its bottom 0.65 of the person's size, plus `xs`, over their
 *     centre.
 *   badge: centred on the foot of the person's circle. In the close shot the one picked is
 *     206 px, so the tag runs from 103 - 44 = 59 px under their centre, below their face
 *     (which ends 13 px under it), to 147 px, clear of the next row, whose circles start at
 *     263 - 94 = 170 px. It is 184 px wide, inside their circle.
 *   below: its top `xs` under the ring, centred on the person.
 * Example: the best one in portrait, 187 px at y 961: the tag's top is at
 * 961 + 187 x 29 / 48 + 16 = 1090.
 */
const BOX: Record<Side, (where: Shown) => Box> = {
	above: ({ x, y, size }) => {
		const bottom = y - size * 0.65 - space("xs");
		return {
			left: x,
			top: bottom,
			translate: { x: "-50%", y: "-100%" },
			extent: extent({ x, y: bottom - TAG.height / 2 }),
		};
	},
	badge: ({ x, y, size }) => {
		const foot = y + size / 2;
		return {
			left: x,
			top: foot,
			translate: { x: "-50%", y: "-50%" },
			extent: extent({ x, y: foot }),
		};
	},
	below: ({ x, y, size }) => {
		const top = y + size * RING + TAG.gap;
		return {
			left: x,
			top,
			translate: { x: "-50%", y: "0px" },
			extent: extent({ x, y: top + TAG.height / 2 }),
		};
	},
};
