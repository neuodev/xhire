import { interpolate } from "remotion";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { color } from "@/shared/theme";

/**
 * The mark drawing itself, as on the coming-soon page (brand/black/trace.svg), played once and
 * driven by the frame instead of that file's 4 s CSS loop: a gradient outline draws the two
 * chevrons, the ink fills in as the line fades, then a band of the mesh sweeps across, leaving
 * the plain ink mark. The shape and colours are that file's own.
 */

/** Each chevron of the mark, in the mark's own units (82.463 x 75.284, as brand/black/mark.svg). */
const CHEVRONS = [
	{ id: "left", d: "M10.768 0L36.231 37.642L10.768 75.284L0 68L20.536 37.642L0 7.284Z" },
	{ id: "right", d: "M71.695 0L46.232 37.642L71.695 75.284L82.463 68L61.927 37.642L82.463 7.284Z" },
];
const BOX = { width: 82.463, height: 75.284 };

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

type TraceProps = { frame: number; at: number; height: number };

export function Trace({ frame, at, height }: TraceProps) {
	const local = frame - at;
	const step = (window: { from: number; to: number }) =>
		interpolate(local, [window.from, window.to], [0, 1], { ...clamp, easing: glide });
	const drawn = step(TRACE.draw);
	const line = 1 - step(TRACE.fade);
	// The band starts left of the mark and ends past its right edge (trace.svg's -40 to 150).
	const band = interpolate(step(TRACE.band), [0, 1], [-40, 150]);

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
				<g transform="skewX(-18)">
					<rect
						x={-10 + band}
						y={-4}
						width={34}
						height={84}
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
					strokeWidth={1.4}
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
