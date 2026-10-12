import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { float } from "@/projects/explainer/components/card";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { appear } from "@/projects/explainer/components/screening/beats";
import {
	DOT,
	NODE,
	REACH,
	SOURCES,
	type Source,
	useLayout,
} from "@/projects/explainer/components/screening/layout";
import { pick } from "@/projects/explainer/language";
import { LogosLinkedinIcon, LucideGlobe, SimpleIconsGithub } from "@/shared/icons";
import { border, color, space, text } from "@/shared/theme";

/** Frames a node takes to settle in, and its connector to draw once it has. */
export const SETTLE = 12;
/** Frames a node's connector takes to draw once the node has settled in. */
const DRAW = 10;

/** The frame a source's connector starts drawing, and the frame it reaches the lens. */
function drawing(source: Source): number {
	return appear[source] + SETTLE / 2;
}

function connected(source: Source): number {
	return drawing(source) + DRAW;
}

type Point = { x: number; y: number };

/** A connector's ends: from the node's edge to the ring around the lens. */
function wire({ node, lens }: { node: Point; lens: Point }) {
	const dx = lens.x - node.x;
	const dy = lens.y - node.y;
	const length = Math.hypot(dx, dy);
	const from = NODE.size / 2;
	const to = length - REACH;
	return {
		x1: node.x + (dx / length) * from,
		y1: node.y + (dy / length) * from,
		x2: node.x + (dx / length) * to,
		y2: node.y + (dy / length) * to,
	};
}

/** The thin lines from each source into the lens, with dots of data travelling along them. */
export function Connectors() {
	const { width, height } = useVideoConfig();

	return (
		<svg
			width={width}
			height={height}
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			{SOURCES.map((source) => (
				<Connector
					key={source}
					source={source}
				/>
			))}
		</svg>
	);
}

/** One connector, drawn from the node towards the lens once the node has settled. */
function Connector({ source }: { source: Source }) {
	const frame = useCurrentFrame();
	const { nodes, lens } = useLayout();
	const drawn = progress({ frame, at: drawing(source), frames: DRAW });
	if (drawn <= 0) return null;

	const { x1, y1, x2, y2 } = wire({ node: nodes[source], lens });

	return (
		<g>
			<line
				x1={x1}
				y1={y1}
				x2={x1 + (x2 - x1) * drawn}
				y2={y1 + (y2 - y1) * drawn}
				stroke={color("faint")}
				strokeWidth={2}
				strokeLinecap="round"
			/>
			<Dots
				source={source}
				frame={frame}
			/>
		</g>
	);
}

/** A new dot leaves the node every DOT.interval frames once the connector is drawn. */
function Dots({ source, frame }: { source: Source; frame: number }) {
	const first = connected(source);
	if (frame < first) return null;

	const newest = Math.floor((frame - first) / DOT.interval);
	const oldest = Math.max(0, Math.ceil((frame - first - DOT.travel) / DOT.interval));
	const births = Array.from(
		{ length: newest - oldest + 1 },
		(_, step) => first + (oldest + step) * DOT.interval,
	);

	return births.map((born) => (
		<Dot
			key={born}
			source={source}
			born={born}
			frame={frame}
		/>
	));
}

/** One dot moving along the connector into the lens, fading in and out at the ends. */
function Dot({ source, born, frame }: { source: Source; born: number; frame: number }) {
	const along = interpolate(frame, [born, born + DOT.travel], [0, 1], clamp);
	const opacity = interpolate(along, [0, 0.2, 0.8, 1], [0, 1, 1, 0], clamp);
	const { nodes, lens } = useLayout();
	const { x1, y1, x2, y2 } = wire({ node: nodes[source], lens });

	return (
		<circle
			cx={x1 + (x2 - x1) * along}
			cy={y1 + (y2 - y1) * along}
			r={DOT.radius}
			fill={color("body")}
			opacity={opacity}
		/>
	);
}

/** The three sources Xhire reads, each appearing as Ahmed names it. */
export function Sources() {
	return SOURCES.map((source) => (
		<Node
			key={source}
			source={source}
		/>
	));
}

/** A lifted white circle holding the source's logo. */
function Node({ source }: { source: Source }) {
	const frame = useCurrentFrame();
	const { nodes } = useLayout();
	const shown = progress({ frame, at: appear[source], frames: SETTLE });
	if (shown <= 0) return null;

	const node = nodes[source];

	return (
		<div style={{ opacity: shown }}>
			<div
				style={{
					position: "absolute",
					left: node.x - NODE.size / 2,
					top: node.y - NODE.size / 2,
					width: NODE.size,
					height: NODE.size,
					boxSizing: "border-box",
					borderRadius: "50%",
					background: color("canvas-elevated"),
					border: border(),
					boxShadow: float(),
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					scale: 0.9 + 0.1 * shown,
				}}
			>
				<Logo
					source={source}
					shown={shown}
				/>
			</div>
			<Label source={source} />
		</div>
	);
}

/** A source's logo; the portfolio's globe draws itself in as the node settles. */
function Logo({ source, shown }: { source: Source; shown: number }) {
	if (source === "github") return <Github />;
	if (source === "linkedin") return <LogosLinkedinIcon size={NODE.icon} />;
	return (
		<LucideGlobe
			size={NODE.icon}
			color={color("ink")}
			draw={shown}
		/>
	);
}

/** GitHub's logo in ink. */
function Github() {
	return (
		<SimpleIconsGithub
			size={NODE.icon}
			color={color("ink")}
		/>
	);
}

/**
 * The portfolio has no logo, so its node carries a small label on its outer side: its left in
 * Arabic, where the arc ends on the left, and its right in English, where it ends on the right.
 */
function Label({ source }: { source: Source }) {
	const { width } = useVideoConfig();
	const { nodes } = useLayout();
	if (source !== "portfolio") return null;

	const node = nodes[source];
	const side = pick({
		ar: { right: width - (node.x - NODE.size / 2 - space("xs")) },
		en: { left: node.x + NODE.size / 2 + space("xs") },
	});

	return (
		<div
			style={{
				...text("label-sm"),
				direction: "ltr",
				color: color("body"),
				position: "absolute",
				...side,
				top: node.y - NODE.size / 2,
				height: NODE.size,
				display: "flex",
				alignItems: "center",
			}}
		>
			portfolio
		</div>
	);
}
