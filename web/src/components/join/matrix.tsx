"use client";

import { cx } from "class-variance-authority";
import { type Ref, useEffect, useRef } from "react";

import { CHEVRONS, MARK } from "@/components/join/mark";
import type { Point } from "@/components/landing/motion";

/**
 * /join's art: the mark lit on a dot grid. Light ripples out from its centre across the field
 * while the mark breathes, its dots brightening inward along both chevrons. Joining rolls out
 * one brighter ripple and settles a dot in the mark's gap.
 * The ripples are SMIL, since browsers do not run CSS animations inside an SVG mask.
 */

/** The art's viewBox, in px. */
const WIDTH = 1200;
const HEIGHT = 416;
const CENTRE: Point = { x: WIDTH / 2, y: HEIGHT / 2 };

/** The field's spacing, in px: a dot every 8, on multiples of 8, so the centre is on one. */
const GRID = 8;

/** The mark drawn 3 times its own size (see join/mark.ts). */
const SCALE = 3;

/** Half the mark as drawn: 72.858 × 3 / 2 = 109.3 across, 75.284 × 3 / 2 = 112.9 down. */
const HALF: Point = { x: (MARK.width * SCALE) / 2, y: (MARK.height * SCALE) / 2 };

/** The mark's top-left corner, centred: 600 − 109.3 = 490.7, 208 − 112.9 = 95.1. */
const CORNER: Point = { x: CENTRE.x - HALF.x, y: CENTRE.y - HALF.y };

/** Both chevrons as polygons in the art's px. */
const SHAPES = CHEVRONS.map((chevron) => chevron.map(toArt));

/** How much earlier a dot at the mark's side and top breathes than one at its centre, in s. */
const LAG = { x: 2, y: 0.35 };

/** The ripples' rings, in px: from just round the gap to past the art's corners (635 away). */
const RING = { from: 18, to: 648 };

/** The ripples' ease-out, as SMIL's keySplines. */
const EASE = ".33 0 .2 1";

/** How soft the ripples' edges are: their blur's standard deviation, in px. */
const SOFTNESS = 12;

/** The wave repeats on its own, a beat after the page opens. */
const WAVE = { begin: "1.13s", repeatCount: "indefinite" };

/** The burst waits for beginElement() and holds its end. */
const BURST = { begin: "indefinite", fill: "freeze" };

/** The dots' radii, in px: the grid's three layers, the mark's, the visitor's and its halo. */
const RADIUS = { field: 0.9, lit: 1.25, flash: 1.6, mark: 2.1, you: 4, halo: 14 };

/**
 * The mark's dots: every grid point inside a chevron, each breathing earlier the farther it is
 * from the centre, so light runs inward. A dot at the side, 104 px out, is 104 / 109.3 × 2 =
 * 1.9 s ahead of one on the centre line.
 */
const DOTS = across(CORNER.x, 2 * HALF.x)
	.flatMap((x) => across(CORNER.y, 2 * HALF.y).map((y) => ({ x, y })))
	.filter((dot) => SHAPES.some((shape) => inside(dot, shape)))
	.map((dot) => ({ ...dot, delay: -(lag(dot, "x") + lag(dot, "y")) }));

/** One of DOTS: its centre and its breath's delay, in s. */
type Dot = Point & { delay: number };

/** The grid points along a span: across(490.7, 218.6) → 496, 504, …, 704. */
function across(from: number, length: number): number[] {
	const first = Math.ceil(from / GRID) * GRID;
	const count = Math.floor((from + length - first) / GRID) + 1;
	return Array.from({ length: count }, (_, i) => first + i * GRID);
}

/** A point of the mark, in its own units, where the art draws it. */
function toArt({ x, y }: Point): Point {
	return { x: CORNER.x + x * SCALE, y: CORNER.y + y * SCALE };
}

/** Whether a point is inside a polygon: a ray from it crosses its edges an odd number of times. */
function inside(point: Point, polygon: Point[]): boolean {
	return polygon.reduce((hit, to, i) => {
		const from = polygon.at(i - 1);
		if (from === undefined || from.y > point.y === to.y > point.y) return hit;
		const crossing = ((to.x - from.x) * (point.y - from.y)) / (to.y - from.y) + from.x;
		return point.x < crossing ? !hit : hit;
	}, false);
}

/** A dot's lag along one axis: its distance from the centre over the mark's half size. */
function lag(dot: Point, axis: "x" | "y"): number {
	return (Math.abs(dot[axis] - CENTRE[axis]) / HALF[axis]) * LAG[axis];
}

/** The art, idle or joined. Visitors who ask for less motion get it still. */
export function Matrix({ joined, className }: { joined: boolean; className?: string }) {
	const svg = useRef<SVGSVGElement>(null);
	const burst = useRef<SVGCircleElement>(null);

	/** SMIL ignores prefers-reduced-motion, so the ripples are paused by hand. */
	useEffect(() => {
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) svg.current?.pauseAnimations();
	}, []);

	/** The last ripple, played once as they join. */
	useEffect(() => {
		if (!joined) return;
		burst.current?.querySelectorAll("animate").forEach((animation) => {
			animation.beginElement();
		});
	}, [joined]);

	return (
		<svg ref={svg} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden className={className}>
			<defs>
				<Grid id="join-field" radius={RADIUS.field} className="fill-faint" />
				<Grid id="join-lit" radius={RADIUS.lit} className="fill-ink" />
				<Grid id="join-flash" radius={RADIUS.flash} className="fill-ink" />
				<Vignette />
				<filter id="join-soft" x="-50%" y="-50%" width="200%" height="200%">
					<feGaussianBlur stdDeviation={SOFTNESS} />
				</filter>
				<Ripple id="join-wave" timing={WAVE} seconds={2.8} widths={[7, 260]} peak={0.1} />
				<Ripple
					id="join-burst"
					ref={burst}
					timing={BURST}
					seconds={2.4}
					widths={[10, 300]}
					peak={0.08}
				/>
			</defs>
			<g mask="url(#join-vignette)">
				<Layer fill="join-field" className="opacity-55" />
				<Layer fill="join-lit" mask="join-wave" className="opacity-75" />
				<Layer fill="join-flash" mask="join-burst" />
			</g>
			<g>
				{DOTS.map((dot) => (
					<MarkDot key={`${dot.x},${dot.y}`} dot={dot} />
				))}
			</g>
			<You joined={joined} />
		</svg>
	);
}

/** The grid as a fill: a dot of this radius on every multiple of 8. */
function Grid({ id, radius, className }: { id: string; radius: number; className: string }) {
	return (
		<pattern
			id={id}
			width={GRID}
			height={GRID}
			x={-GRID / 2}
			y={-GRID / 2}
			patternUnits="userSpaceOnUse"
		>
			<circle cx={GRID / 2} cy={GRID / 2} r={radius} className={className} />
		</pattern>
	);
}

/** The field fading out from an ellipse round the mark, as wide as the art and 0.36 as tall. */
function Vignette() {
	const { x, y } = CENTRE;
	return (
		<>
			<radialGradient
				id="join-fade"
				gradientUnits="userSpaceOnUse"
				cx={x}
				cy={y}
				r={x}
				gradientTransform={`translate(${x} ${y}) scale(1 0.36) translate(${-x} ${-y})`}
			>
				<stop offset={0} stopColor="white" />
				<stop offset={0.35} stopColor="white" />
				<stop offset={1} stopColor="black" />
			</radialGradient>
			<mask id="join-vignette" maskUnits="userSpaceOnUse" x={0} y={0} width={WIDTH} height={HEIGHT}>
				<rect width={WIDTH} height={HEIGHT} fill="url(#join-fade)" />
			</mask>
		</>
	);
}

/**
 * A ripple's start (WAVE or BURST), length, its ring's stroke from start to end, and when it is
 * brightest (0 to 1).
 */
type RippleProps = {
	id: string;
	timing: typeof WAVE | typeof BURST;
	seconds: number;
	widths: [number, number];
	peak: number;
	/** The burst's ring, which beginElement() starts. */
	ref?: Ref<SVGCircleElement>;
};

/** A soft ring of light widening from the centre, as a mask: what it crosses shows. */
function Ripple({ id, timing, seconds, widths: [from, to], peak, ref }: RippleProps) {
	const grow = { dur: `${seconds}s`, calcMode: "spline", keyTimes: "0;1", keySplines: EASE };

	return (
		<mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={WIDTH} height={HEIGHT}>
			<circle
				ref={ref}
				cx={CENTRE.x}
				cy={CENTRE.y}
				r={RING.from}
				strokeWidth={from}
				opacity={0}
				filter="url(#join-soft)"
				className="fill-none stroke-white"
			>
				<animate attributeName="r" values={`${RING.from};${RING.to}`} {...grow} {...timing} />
				<animate attributeName="stroke-width" values={`${from};${to}`} {...grow} {...timing} />
				<animate
					attributeName="opacity"
					values="0;1;0"
					keyTimes={`0;${peak};1`}
					dur={`${seconds}s`}
					{...timing}
				/>
			</circle>
		</mask>
	);
}

/** One layer of the field: the grid in this fill, through a ripple's mask when it has one. */
function Layer({ fill, mask, className }: { fill: string; mask?: string; className?: string }) {
	return (
		<rect
			width={WIDTH}
			height={HEIGHT}
			fill={`url(#${fill})`}
			mask={mask && `url(#${mask})`}
			className={className}
		/>
	);
}

/** One of the mark's dots, breathing in turn with the others. */
function MarkDot({ dot }: { dot: Dot }) {
	return (
		<circle
			cx={dot.x}
			cy={dot.y}
			r={RADIUS.mark}
			style={{ animationDelay: `${dot.delay}s` }}
			className="animate-breathe fill-ink motion-reduce:animate-none"
		/>
	);
}

/** The visitor's place once joined: a dot settling in the mark's gap, a halo widening from it. */
function You({ joined }: { joined: boolean }) {
	return (
		<>
			<circle
				cx={CENTRE.x}
				cy={CENTRE.y}
				r={RADIUS.halo}
				strokeWidth={1}
				className={cx(
					"origin-center fill-none stroke-ink opacity-0 transform-fill",
					joined && "animate-halo motion-reduce:animate-none",
				)}
			/>
			<circle
				cx={CENTRE.x}
				cy={CENTRE.y}
				r={RADIUS.you}
				className={cx(
					"origin-center fill-ink transition-[opacity,scale] delay-250 duration-300 ease-out transform-fill motion-reduce:transition-none",
					joined ? "scale-100 opacity-100" : "scale-0 opacity-0",
				)}
			/>
		</>
	);
}
