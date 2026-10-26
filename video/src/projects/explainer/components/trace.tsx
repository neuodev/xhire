import mark from "@repo/brand/black/mark.svg?raw";
import { interpolate } from "remotion";
import { z } from "zod";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { boxOf } from "@/shared/brand";
import { color } from "@/shared/theme";

/**
 * The mark drawing itself, as on the coming-soon page (brand/black/trace.svg), played once and
 * driven by the frame instead of that file's 4 s CSS loop: a gradient outline draws the two
 * chevrons, the ink fills in as the line fades, then a band of the mesh sweeps across, leaving
 * the plain ink mark. The shape and colours are that file's own.
 */

/**
 * The mark as brand/black/mark.svg draws it, read from the file's own text, so the trace always
 * matches the brand: its path split into the two chevrons.
 *   d="M1.715 3.583…ZM66.836 0.67…Z" → left "M1.715 3.583…Z", right "M66.836 0.67…Z"
 */
const [, path] = z.tuple([z.string(), z.string()]).parse(mark.match(/ d="([^"]+)"/));
const [left, right] = z.tuple([z.string(), z.string()]).parse(path.match(/M[^M]+/g));

/** The mark's box in its own units. */
const BOX = boxOf(mark);

/** Each chevron of the mark, in the mark's own units. */
const CHEVRONS = [
	{ id: "left", d: left },
	{ id: "right", d: right },
];

/**
 * The band of mesh that sweeps the mark, in the mark's units, as trace.svg's: a 34 x 84 rect
 * from (-10, -4), skewed -18°, moved from 40 left of the mark to 150 right, past its edge.
 */
const BAND = { x: -10, y: -4, width: 34, height: 84, skew: -18, from: -40, to: 150 };

/** The outline's stroke width, in the mark's units. */
const OUTLINE_WIDTH = 1.4;

/**
 * Frames from `at` for each step. From trace.svg's loop, compressed to fit a spoken word:
 * the line draws over 0 to 18, the ink comes up over 14 to 26 while the line fades by 30, and
 * the band sweeps over 26 to 42. `TRACE.length` is when the mark stands finished.
 */
export const TRACE = {
	draw: { from: 0, to: 18 },
	ink: { from: 14, to: 26 },
	fade: { from: 22, to: 30 },
	band: { from: 26, to: 42 },
	length: 42,
};

/** Props of {@link Trace}: the current frame, the frame it starts at, and its height in px. */
type TraceProps = { frame: number; at: number; height: number };

/** The mark drawing itself from frame `at`, `height` px tall; see TRACE for its steps. */
export function Trace({ frame, at, height }: TraceProps) {
	/**
	 * How far through a step it is, 0 to 1, eased; 0 before it and 1 after.
	 *   frame 9 of draw (0 to 18) → about 0.5
	 */
	const local = frame - at;
	const step = (window: { from: number; to: number }) =>
		interpolate(local, [window.from, window.to], [0, 1], { ...clamp, easing: glide });

	/** How much of the outline is drawn, and how visible it still is as it fades. */
	const drawn = step(TRACE.draw);
	const line = 1 - step(TRACE.fade);

	/** Where the band is: from BAND.from left of the mark to BAND.to, past its right edge. */
	const band = interpolate(step(TRACE.band), [0, 1], [BAND.from, BAND.to]);

	return (
		<svg
			width={(height * BOX.width) / BOX.height}
			height={height}
			viewBox={`0 0 ${BOX.width} ${BOX.height}`}
			overflow="visible"
			aria-hidden
		>
			<defs>
				<linearGradient
					id="trace-outline"
					x2="1"
					y2="1"
				>
					<stop
						offset="0"
						stopColor={color("cyan")}
					/>
					<stop
						offset="0.35"
						stopColor={color("gradient-develop-start")}
					/>
					<stop
						offset="0.7"
						stopColor={color("violet")}
					/>
					<stop
						offset="1"
						stopColor={color("pink")}
					/>
				</linearGradient>
				<linearGradient id="trace-sheen">
					<stop
						offset="0"
						stopColor={color("gradient-develop-start")}
						stopOpacity={0}
					/>
					<stop
						offset="0.3"
						stopColor={color("gradient-develop-start")}
					/>
					<stop
						offset="0.6"
						stopColor={color("violet")}
					/>
					<stop
						offset="0.85"
						stopColor={color("pink")}
					/>
					<stop
						offset="1"
						stopColor={color("pink")}
						stopOpacity={0}
					/>
				</linearGradient>
				<clipPath id="trace-clip">
					{CHEVRONS.map((chevron) => (
						<path
							key={chevron.id}
							d={chevron.d}
						/>
					))}
				</clipPath>
			</defs>
			{CHEVRONS.map((chevron) => (
				<path
					key={chevron.id}
					d={chevron.d}
					fill={color("ink")}
					opacity={step(TRACE.ink)}
				/>
			))}
			<g clipPath="url(#trace-clip)">
				<g transform={`skewX(${BAND.skew})`}>
					<rect
						x={BAND.x + band}
						y={BAND.y}
						width={BAND.width}
						height={BAND.height}
						fill="url(#trace-sheen)"
					/>
				</g>
			</g>
			{CHEVRONS.map((chevron) => (
				<path
					key={chevron.id}
					d={chevron.d}
					fill="none"
					stroke="url(#trace-outline)"
					strokeWidth={OUTLINE_WIDTH}
					strokeLinejoin="round"
					strokeLinecap="round"
					pathLength={1}
					strokeDasharray={1}
					strokeDashoffset={1 - drawn}
					opacity={line}
				/>
			))}
		</svg>
	);
}
