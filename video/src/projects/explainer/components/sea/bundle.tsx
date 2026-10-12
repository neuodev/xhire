import { memo, type ReactNode } from "react";
import { random } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { BUNDLE, type Look, PARTS } from "@/projects/explainer/components/sea/layout";
import { useFormat } from "@/projects/explainer/format";
import { LucideGlobe, SimpleIconsGithub } from "@/shared/icons";
import { color, radius, text } from "@/shared/theme";

/**
 * One applicant as their CV, GitHub card and portfolio card, drawn in SVG in the bundle's own
 * units (see layout.ts): x -420 to 462, y -282 to 240 around its centre as drawn here, which
 * PARTS rearranges for portrait.
 */

/** The GitHub activity grid: 20 weeks by 5 days of 14 px squares, 19 px apart, at x -388, y -140. */
export const GRID = { x: -388, y: -140, cols: 20, rows: 5, square: 14, pitch: 19 };

/** Activity levels, from a quiet day to a busy one. */
const LEVELS = ["hairline", "faint", "mute", "body"];

/**
 * The level of one day: mostly quiet, now and then busy. Squaring the random number pushes most
 * days to the low levels: 0.5 becomes 0.25, level 1 of 0 to 3.
 */
function level(seed: string): string {
	const index = Math.min(LEVELS.length - 1, Math.floor(random(seed) ** 2 * LEVELS.length));
	return color(LEVELS.at(index) ?? "hairline");
}

type Day = { key: string; x: number; y: number; col: number; fill: string };

function days(seed: string): Day[] {
	return Array.from({ length: GRID.cols * GRID.rows }, (_, index) => {
		const col = index % GRID.cols;
		const row = Math.floor(index / GRID.cols);
		return {
			key: `${col}-${row}`,
			x: GRID.x + col * GRID.pitch,
			y: GRID.y + row * GRID.pitch,
			col,
			fill: level(`${seed}-${col}-${row}`),
		};
	});
}

function patternId(activity: number): string {
	return `sea-activity-${activity}`;
}

/**
 * The three activity grids every bundle but the focus shares, as SVG patterns: 300 bundles of
 * 100 squares each would be 30,000 shapes on every frame; a pattern is drawn once and reused.
 */
export function Patterns() {
	return (
		<defs>
			<Pattern activity={0} />
			<Pattern activity={1} />
			<Pattern activity={2} />
		</defs>
	);
}

function Pattern({ activity }: { activity: number }) {
	return (
		<pattern
			id={patternId(activity)}
			patternUnits="userSpaceOnUse"
			x={GRID.x}
			y={GRID.y}
			width={GRID.cols * GRID.pitch}
			height={GRID.rows * GRID.pitch}
		>
			{days(`pattern-${activity}`).map((day) => (
				<Square
					key={day.key}
					day={{ ...day, x: day.x - GRID.x, y: day.y - GRID.y }}
				/>
			))}
		</pattern>
	);
}

function Square({ day, opacity = 1 }: { day: Day; opacity?: number }) {
	return (
		<rect
			x={day.x}
			y={day.y}
			width={GRID.square}
			height={GRID.square}
			rx={3}
			fill={day.fill}
			opacity={opacity}
		/>
	);
}

/**
 * A white card with the hairline border. Its stroke keeps 2 px however far the camera pulls
 * back, so a far bundle's cards still show their edges.
 */
function Sheet({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
	return (
		<rect
			x={x}
			y={y}
			width={width}
			height={height}
			rx={radius("md")}
			fill={color("canvas-elevated")}
			stroke={color("hairline")}
			strokeWidth={2}
			vectorEffect="non-scaling-stroke"
		/>
	);
}

/**
 * The CV's extra pages, from the back. `fan` slides them out from behind the first page:
 * 0 stacked exactly under it, 1 each `BUNDLE.page` px further up and right (page 3 at +42, -42).
 */
function Pages({ count, fan }: { count: number; fan: number }) {
	const behind = Array.from({ length: count }, (_, index) => count - index);

	return (
		<>
			{behind.map((page) => (
				<Sheet
					key={page}
					x={60 + BUNDLE.page * page * fan}
					y={-240 - BUNDLE.page * page * fan}
					width={360}
					height={480}
				/>
			))}
		</>
	);
}

type Bar = { key: string; x: number; y: number; width: number; height: number; fill: string };

/**
 * A CV's first page, as bars standing in for its text (x 104 to 376 inside the page's 60 to 420,
 * 44 px in from each side): the name in ink and the role under it beside the photo, a hairline
 * rule, then two sections, each a heading and three lines of varied length, and a row of three
 * skill pills. From the top: name at y -196, role -164, rule -124; the first section's heading
 * at -96 and its lines 28 apart from -64; the second's heading at 32 and lines from 64; the
 * pills at 160 to 188, 52 px above the page's foot. A line is 160 to 272 px wide, so it ends by
 * x 376; a heading 90 to 130.
 */
const SECTIONS = [
	{ id: "experience", heading: -96 },
	{ id: "education", heading: 32 },
];

const LINE = { first: 32, pitch: 28, count: 3, height: 10 };

const PILLS = [
	{ id: "a", width: 64 },
	{ id: "b", width: 84 },
	{ id: "c", width: 56 },
];

const PILL = { y: 160, height: 28, gap: 12 };

function sections(seed: string): Bar[] {
	return SECTIONS.flatMap((section) => [
		{
			key: section.id,
			x: 104,
			y: section.heading,
			width: 90 + random(`${seed}-${section.id}`) * 40,
			height: 12,
			fill: color("mute"),
		},
		...Array.from({ length: LINE.count }, (_, index) => ({
			key: `${section.id}-${index}`,
			x: 104,
			y: section.heading + LINE.first + index * LINE.pitch,
			width: 160 + random(`${seed}-${section.id}-${index}`) * 112,
			height: LINE.height,
			fill: color("hairline"),
		})),
	]);
}

/** The skill pills, left to right from x 104: 64, 84 and 56 px wide, 12 px apart. */
function pills(): Bar[] {
	return PILLS.map((pill, index) => ({
		key: pill.id,
		x: 104 + PILLS.slice(0, index).reduce((sum, before) => sum + before.width + PILL.gap, 0),
		y: PILL.y,
		width: pill.width,
		height: PILL.height,
		fill: color("link-soft"),
	}));
}

function Bars({ bars }: { bars: Bar[] }) {
	return (
		<>
			{bars.map((bar) => (
				<rect
					key={bar.key}
					x={bar.x}
					y={bar.y}
					width={bar.width}
					height={bar.height}
					rx={bar.height / 2}
					fill={bar.fill}
				/>
			))}
		</>
	);
}

/**
 * Whether a bundle is drawn far away, where its text and icons are a few px tall. There each
 * is drawn as a plain shape of the same size and tone: a word as a bar, an icon as a dot, the
 * photo without its own nested SVG. They look the same at that size and cost far less to paint,
 * which matters with 300 bundles on screen.
 */
type Far = { far: boolean };

/** The first page of the CV: photo on the right, name and role beside it, then its sections. */
function Resume({ look, far }: { look: Look } & Far) {
	return (
		<>
			<Sheet
				x={60}
				y={-240}
				width={360}
				height={480}
			/>
			<Photo
				shade={look.shade}
				far={far}
			/>
			<Bars
				bars={[
					{
						key: "name",
						x: 104,
						y: -196,
						width: 120 + random(`${look.seed}-title`) * 60,
						height: 20,
						fill: color("ink"),
					},
					{
						key: "role",
						x: 104,
						y: -164,
						width: 90 + random(`${look.seed}-role`) * 50,
						height: 12,
						fill: color("mute"),
					},
					{ key: "rule", x: 104, y: -124, width: 272, height: 2, fill: color("hairline") },
					...sections(look.seed),
					...pills(),
				]}
			/>
		</>
	);
}

/**
 * The applicant's photo, 72 px, in the CV's top right corner (centre 356, -172). From far, a
 * grey disc with a darker dot for the head.
 */
function Photo({ shade, far }: { shade: 0 | 1 | 2 } & Far) {
	if (far) return <FarPhoto shade={shade} />;

	return (
		<g transform="translate(320 -208)">
			<Avatar
				size={72}
				shade={shade}
			/>
		</g>
	);
}

const SHADES = ["faint", "mute", "body"];

function FarPhoto({ shade }: { shade: 0 | 1 | 2 }) {
	return (
		<>
			<circle
				cx={356}
				cy={-172}
				r={36}
				fill={color("hairline-soft")}
			/>
			<circle
				cx={356}
				cy={-176}
				r={16}
				fill={color(SHADES.at(shade) ?? "faint")}
			/>
		</>
	);
}

/**
 * A monospaced character's width as a share of the font size: Geist Mono's 0.6 em, so a label
 * of 16 characters at 24 px is about 230 px wide.
 */
const MONO_WIDTH = 0.6;

function labelSize(): number {
	const size = text("mono-eyebrow").fontSize;
	if (typeof size !== "number") throw new Error("mono-eyebrow must have a size in px");
	return size;
}

const LABEL_SIZE = labelSize();

/** How an icon looks from far: GitHub's filled logo as a dot, Lucide's outlined globe as a ring. */
type Dot = "filled" | "ring";

type HeadingProps = { y: number; label: string; dot: Dot; children: ReactNode } & Far;

/**
 * A card's heading: an icon and a monospaced name, as GitHub and a browser's address bar show it.
 * From far, a dot for the icon and a bar as long as the name.
 */
function Heading({ y, label, dot, children, far }: HeadingProps) {
	if (far) {
		return (
			<>
				<FarIcon
					y={y}
					dot={dot}
				/>
				<rect
					x={-332}
					y={y + 14}
					width={label.length * LABEL_SIZE * MONO_WIDTH}
					height={12}
					rx={6}
					fill={color("body")}
				/>
			</>
		);
	}

	return (
		<>
			<g transform={`translate(-388 ${y})`}>{children}</g>
			<text
				x={-332}
				y={y + 30}
				fill={color("ink")}
				style={text("mono-eyebrow")}
			>
				{label}
			</text>
		</>
	);
}

/** The 40 px icon box at x -388 and `y`, as a dot or a ring of the same size. */
function FarIcon({ y, dot }: { y: number; dot: Dot }) {
	if (dot === "ring") {
		return (
			<circle
				cx={-368}
				cy={y + 20}
				r={16}
				fill="none"
				stroke={color("ink")}
				strokeWidth={4}
			/>
		);
	}

	return (
		<circle
			cx={-368}
			cy={y + 20}
			r={18}
			fill={color("ink")}
		/>
	);
}

function Github({ look, far, children }: { look: Look; children: ReactNode } & Far) {
	return (
		<>
			<Sheet
				x={-420}
				y={-240}
				width={440}
				height={220}
			/>
			<Heading
				y={-210}
				label={`${look.name}/${look.repo}`}
				dot="filled"
				far={far}
			>
				<SimpleIconsGithub
					size={40}
					color={color("ink")}
				/>
			</Heading>
			{children}
		</>
	);
}

/**
 * The three project thumbnails of a portfolio, 116 by 92 px, 14 px apart, at y 120. `shown`
 * gives each one's entrance, 0 to 1: it fades in and rises the last 12 px into place.
 */
type PortfolioProps = { look: Look; shown: (index: number) => number } & Far;

function Portfolio({ look, shown, far }: PortfolioProps) {
	return (
		<>
			<Sheet
				x={-420}
				y={20}
				width={440}
				height={220}
			/>
			<Heading
				y={50}
				label={`${look.name}.dev`}
				dot="ring"
				far={far}
			>
				<LucideGlobe
					size={40}
					color={color("ink")}
				/>
			</Heading>
			{[-388, -258, -128].map((x, index) => (
				<rect
					key={x}
					x={x}
					y={120 + 12 * (1 - shown(index))}
					width={116}
					height={92}
					rx={radius("sm")}
					fill={color(index === 1 ? "hairline" : "hairline-soft")}
					opacity={shown(index)}
				/>
			))}
		</>
	);
}

function full(): number {
	return 1;
}

/**
 * Any applicant of the heap, complete and still, its parts arranged for the format (PARTS in
 * layout.ts). Memoised: its drawing changes only when it crosses from far to near, so a frame
 * only moves the group around it.
 */
export const Bundle = memo(function Bundle({ look, far }: { look: Look } & Far) {
	const parts = PARTS[useFormat()];

	return (
		<>
			<g transform={parts.cv}>
				<Pages
					count={look.pages}
					fan={1}
				/>
				<Resume
					look={look}
					far={far}
				/>
			</g>
			<g transform={parts.github}>
				<Github
					look={look}
					far={far}
				>
					<rect
						x={GRID.x}
						y={GRID.y}
						width={GRID.cols * GRID.pitch}
						height={GRID.rows * GRID.pitch}
						fill={`url(#${patternId(look.activity)})`}
					/>
				</Github>
			</g>
			<g transform={parts.portfolio}>
				<Portfolio
					look={look}
					shown={full}
					far={far}
				/>
			</g>
		</>
	);
});

export type Alive = {
	/** The CV's pages sliding out, 0 to 1. */
	fan: number;
	/** Each activity column's entrance, 0 to 1, by column (0 is the leftmost). */
	week: (col: number) => number;
	/** Each thumbnail's entrance, 0 to 1, by index (0 is the leftmost). */
	thumb: (index: number) => number;
};

/**
 * The applicant the camera dives into: the same drawing, but each part comes alive on its word.
 * Its activity squares are its own shapes, so each column can fill in on its own.
 */
export function Live({ look, alive }: { look: Look; alive: Alive }) {
	const parts = PARTS[useFormat()];

	return (
		<>
			<g transform={parts.cv}>
				<Pages
					count={look.pages}
					fan={alive.fan}
				/>
				<Resume
					look={look}
					far={false}
				/>
			</g>
			<g transform={parts.github}>
				<Github
					look={look}
					far={false}
				>
					{days(look.seed).map((day) => (
						<Square
							key={day.key}
							day={day}
							opacity={alive.week(day.col)}
						/>
					))}
				</Github>
			</g>
			<g transform={parts.portfolio}>
				<Portfolio
					look={look}
					shown={alive.thumb}
					far={false}
				/>
			</g>
		</>
	);
}
