/**
 * The pictures the sample posts carry (components/dev/articles.ts), drawn as SVG in DESIGN.md's
 * colours, so filling a post exercises uploads, preview images and figures without any image
 * file in the repository, or anyone else's. Each is uploaded as the writer would upload a file.
 *
 *   cover({ eyebrow: "HIRING · DATA", lines: ["Every job now gets", "a flood of applications"] })
 *   bars({ title: "…", unit: "%", bars: [{ label: "2024", value: 26 }, …] })
 *   timeline({ title: "…", events: [{ date: "Jan 2023", label: "NYC Local Law 144" }, …] })
 */

/** A picture's size, in px. */
type Size = { width: number; height: number };

/**
 * A link preview's shape, which a post's preview image takes: 1200×630 px, as wide as a figure,
 * so both mirror alike right to left.
 */
const COVER: Size = { width: 1200, height: 630 };

/** A figure's shape in a post's text: 1200×675 px, 16:9. */
const FIGURE: Size = { width: 1200, height: 675 };

/** Space between a picture's edge and what it holds, in px. */
const MARGIN_PX = 80;

/** The grid drawn behind a cover, as the landing page's: a line every so many px. */
const GRID_PX = 60;

/**
 * DESIGN.md's colours, light: the page, its lines, the ink, the muted text, the link's blue, and
 * the warning's amber.
 */
const COLORS = {
	canvas: "#fafafa",
	hairline: "#ebebeb",
	ink: "#171717",
	mute: "#8f8f8f",
	link: "#0070f3",
	warning: "#f5a623",
};

/**
 * The sans type a picture sets, as the site does (globals.css --font-sans): Geist, and IBM Plex
 * Sans Arabic for the Arabic Geist has no letters for. Uploading a picture puts both inside it
 * (components/dev/fonts.ts), as an image cannot reach the page's fonts; the system's sans is only
 * a last resort.
 */
const SANS = "Geist, 'IBM Plex Sans Arabic', Helvetica, Arial, sans-serif";

/**
 * The mono type a picture sets, as the site does (globals.css --font-mono): Geist Mono, and IBM
 * Plex Sans Arabic for Arabic, which has no mono face.
 */
const MONO = "'Geist Mono', 'IBM Plex Sans Arabic', Menlo, monospace";

/** Text as SVG holds it: & < > and quotes escaped. "R&D <AI>" → "R&amp;D &lt;AI&gt;" */
function xmlText(text: string): string {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}

/** An element's attributes, as its tag writes them: { x: 80, rx: 16 } → 'x="80" rx="16"' */
function attributesOf(attributes: Record<string, string | number>): string {
	return Object.entries(attributes)
		.map(([attribute, value]) => `${attribute}="${value}"`)
		.join(" ");
}

/**
 * An SVG element, from its name and attributes, holding `text` (escaped) when given; closed on
 * itself otherwise.
 *   element("rect", { x: 80, width: 215 })   → '<rect x="80" width="215"/>'
 *   element("text", { x: 80 }, "R&D")         → '<text x="80">R&amp;D</text>'
 */
function element(name: string, attributes: Record<string, string | number>, text?: string): string {
	const written = attributesOf(attributes);
	if (text === undefined) return `<${name} ${written}/>`;
	return `<${name} ${written}>${xmlText(text)}</${name}>`;
}

/**
 * An SVG element holding other elements, already written, as they are (not escaped).
 *   parent("g", { fill: "red" }, '<rect x="80"/>') → '<g fill="red"><rect x="80"/></g>'
 */
function parent(
	name: string,
	attributes: Record<string, string | number>,
	children: string,
): string {
	return `<${name} ${attributesOf(attributes)}>${children}</${name}>`;
}

/**
 * Which way a picture reads: left to right (an English post's), or right to left (an Arabic
 * post's), where its layout is mirrored, from the cover's title to a flow's arrows.
 */
export type Dir = "ltr" | "rtl";

/**
 * Where a point measured from a picture's start edge sits: as it is left to right; as far from
 * the right edge right to left.
 *   ("ltr", 80) → 80;  ("rtl", 80) in 1200 px → 1120
 */
function xOf(dir: Dir, x: number): number {
	if (dir === "ltr") return x;
	return FIGURE.width - x;
}

/**
 * Where a span measured from a picture's start edge begins, as SVG places it from the left: as it
 * is left to right; right to left, its mirror's left edge.
 *   ("ltr", 80, 215) → 80;  ("rtl", 80, 215) in 1200 px → 1200 − 80 − 215 = 905
 */
function spanOf(dir: Dir, x: number, width: number): number {
	if (dir === "ltr") return x;
	return FIGURE.width - x - width;
}

/**
 * An SVG of the size given, on the page's colour, holding `body`, reading `dir`: its text,
 * which inherits the direction, sets Arabic in order and anchors "start" at the right edge.
 *   svg({ width: 1200, height: 630 }, "…", "rtl") → a 1200×630 px picture, direction="rtl"
 */
function svg({ width, height }: Size, body: string, dir: Dir): string {
	/** The page under everything: a rect as large as the picture, in the canvas colour. */
	const page = element("rect", { width, height, fill: COLORS.canvas });
	return parent(
		"svg",
		{
			xmlns: "http://www.w3.org/2000/svg",
			width,
			height,
			viewBox: `0 0 ${width} ${height}`,
			direction: dir,
		},
		`${page}${body}`,
	);
}

/**
 * Lines `step` px apart across the whole picture, both ways: a faint grid. The first line of each
 * way is a step in from the edge, and a size that is a whole number of steps ends on a line.
 *   1200×630 px, step 60 → 10 lines across (y 60 to 600) and 20 down (x 60 to 1200)
 */
function grid({ width, height }: Size, step: number): string {
	/**
	 * The lines across, one a step down from the last, as many as fit in the height.
	 *   630 px → ⌊630 / 60⌋ = 10 lines, at y 60, 120, …, 600
	 */
	const across = Array.from({ length: Math.floor(height / step) }, (_, index) => {
		const y = (index + 1) * step;
		return element("line", { x1: 0, y1: y, x2: width, y2: y, stroke: COLORS.hairline });
	});

	/**
	 * The lines down, one a step along from the last, as many as fit in the width.
	 *   1200 px → ⌊1200 / 60⌋ = 20 lines, at x 60, 120, …, 1200
	 */
	const down = Array.from({ length: Math.floor(width / step) }, (_, index) => {
		const x = (index + 1) * step;
		return element("line", { x1: x, y1: 0, x2: x, y2: height, stroke: COLORS.hairline });
	});

	return [...across, ...down].join("");
}

/**
 * A cover's title: its size, line height and letter spacing in px (tighter, so negative), and its
 * weight, 600, the boldest the site loads IBM Plex Sans Arabic in (app/layout.tsx), so an Arabic
 * title is drawn in the font, not a bold the browser fakes from it.
 */
const TITLE = { size: 76, leading: 88, tracking: -3, weight: 600 };

/**
 * A cover's two lines in mono, the eyebrow at its top and xhire.net at its foot, in px: their
 * size, the eyebrow's letter spacing, and how far each baseline drops below its margin line.
 *   eyebrow at 80 + 20 = 100 px; xhire.net at 630 − 80 + 20 = 570 px
 */
const COVER_MONO = { size: 22, tracking: 2, drop: 20 };

/**
 * A post's preview image: on the landing page's grid, its eyebrow in mono over its title, set on
 * as many lines as given, and xhire.net at the foot, all from the start margin of `dir`.
 *   { eyebrow: "LAW · AI", lines: ["The rules for AI", "in hiring"], dir: "ltr" }
 */
export function cover({
	eyebrow,
	lines,
	dir,
}: {
	eyebrow: string;
	lines: string[];
	dir: Dir;
}): string {
	/** Where every line starts: the start margin, 80 px in from the left, or from the right. */
	const x = xOf(dir, MARGIN_PX);

	/**
	 * How tightly the title and eyebrow are set: the type's own tracking in English, none in
	 * Arabic, whose letters join, and pull apart when spaced (as DESIGN.md's type scale keeps
	 * its tracking to English).
	 *   "ltr" → title −3 px, eyebrow 2 px;  "rtl" → 0 and 0
	 */
	const tracking =
		dir === "ltr" ? { title: TITLE.tracking, eyebrow: COVER_MONO.tracking } : NO_TRACKING;

	/**
	 * The title block's top: the cover's middle, less half the block's height, so the lines sit
	 * centred whatever their number.
	 *   2 lines → 630 / 2 − (2 × 88) / 2 = 227 px
	 */
	const top = COVER.height / 2 - (lines.length * TITLE.leading) / 2;

	/**
	 * Each line of the title, a line height below the one before, the first a line height below
	 * the block's top.
	 *   2 lines from 227 px → baselines at 315 and 403 px
	 */
	const title = lines.map((line, index) =>
		element(
			"text",
			{
				x,
				y: top + (index + 1) * TITLE.leading,
				"font-family": SANS,
				"font-size": TITLE.size,
				"font-weight": TITLE.weight,
				fill: COLORS.ink,
				"letter-spacing": tracking.title,
			},
			line,
		),
	);

	return svg(
		COVER,
		[
			grid(COVER, GRID_PX),
			coverEyebrow({ eyebrow, x, tracking: tracking.eyebrow }),
			...title,
			coverFoot(x),
		].join(""),
		dir,
	);
}

/** A cover set without tracking, as Arabic is: its title's and its eyebrow's both 0 px. */
const NO_TRACKING = { title: 0, eyebrow: 0 };

/**
 * A cover's eyebrow at `x`, in muted mono after a dot, `tracking` px apart, its baseline just
 * under the top margin.
 *   { eyebrow: "LAW · AI", x: 80, tracking: 2 } → "● LAW · AI" at x 80, y 100
 */
function coverEyebrow({
	eyebrow,
	x,
	tracking,
}: {
	eyebrow: string;
	x: number;
	tracking: number;
}): string {
	return element(
		"text",
		{
			x,
			y: MARGIN_PX + COVER_MONO.drop,
			"font-family": MONO,
			"font-size": COVER_MONO.size,
			"letter-spacing": tracking,
			fill: COLORS.mute,
		},
		`● ${eyebrow}`,
	);
}

/** A cover's foot at `x`: xhire.net in mono, its baseline just under the bottom margin, y 570. */
function coverFoot(x: number): string {
	return element(
		"text",
		{
			x,
			y: COVER.height - MARGIN_PX + COVER_MONO.drop,
			"font-family": MONO,
			"font-size": COVER_MONO.size,
			fill: COLORS.ink,
		},
		"xhire.net",
	);
}

/** A bar of a chart: what it is, and how much. */
export type Bar = { label: string; value: number };

/**
 * A chart's title, in px: its size, the room it takes above the plot, and how far its baseline
 * drops below the top margin (80 + 10 = 90 px).
 */
const CHART_TITLE = { size: 34, room: 90, drop: 10 };

/** Room under the bars for their labels, in px. */
const LABEL_ROOM_PX = 60;

/** The share of a bar's slot the bar fills; the rest is the gap beside it. */
const BAR_FILL = 0.6;

/** A bar's corners' radius, in px. */
const BAR_RADIUS_PX = 8;

/**
 * A bar's two lines of words, in px: its value's size and how far its baseline rises above the
 * bar's top, and its label's size and how far its baseline drops below the plot's bottom.
 *   a bar topped at 282.8 px → value at 266.8 px; plot bottom 535 px → label at 579 px
 */
const BAR_LINES = {
	value: { size: 28, rise: 16 },
	label: { size: 22, drop: 44 },
};

/** The width of the line under the bars, in px. */
const AXIS_PX = 2;

/** The top and bottom of the room a chart's bars stand in, in px from the figure's top. */
type Plot = { top: number; bottom: number };

/**
 * A bar chart: its title, then a bar per value, the tallest the chart's height, each with its
 * value above it (with `unit`) and its label under it, the first bar at the start edge of `dir`.
 * The bar `highlight` names is drawn in the link's blue, the others in ink.
 *   { title: "Applications a minute on LinkedIn", unit: "", bars: [{ label: "2024", value: 7600 }, …] }
 */
export function bars({
	title,
	unit,
	bars: values,
	highlight,
	dir,
}: {
	title: string;
	unit: string;
	bars: Bar[];
	highlight?: string;
	dir: Dir;
}): string {
	/**
	 * The room the bars stand in: from under the title's room to over the labels' room.
	 *   top 80 + 90 = 170 px; bottom 675 − 80 − 60 = 535 px; so 365 px for the tallest bar
	 */
	const plot: Plot = {
		top: MARGIN_PX + CHART_TITLE.room,
		bottom: FIGURE.height - MARGIN_PX - LABEL_ROOM_PX,
	};

	/**
	 * Each bar's slot: the figure's width between its margins, shared evenly.
	 *   2 bars → (1200 − 2 × 80) / 2 = 520 px;  4 bars → 1040 / 4 = 260 px
	 */
	const slot = (FIGURE.width - 2 * MARGIN_PX) / values.length;

	/** The largest value, which the tallest bar stands for: 7,600 and 11,000 → 11,000. */
	const most = Math.max(...values.map(({ value }) => value));

	/**
	 * Every bar in its slot, a slot apart from the start margin, blue when `highlight` names it.
	 *   2 bars of 520 px, left to right → slots from x 80 and 600; right to left → 600 and 80
	 */
	const drawn = values.map((bar, index) =>
		column({
			bar,
			unit,
			start: spanOf(dir, MARGIN_PX + index * slot, slot),
			slot,
			plot,
			most,
			highlighted: bar.label === highlight,
		}),
	);

	return svg(
		FIGURE,
		[chartTitle(title, dir), rule({ y: plot.bottom, width: AXIS_PX }), ...drawn].join(""),
		dir,
	);
}

/**
 * One bar in its slot from `start`: the bar, standing on the plot's bottom as tall as its share
 * of `most`, its value (with `unit`) above it, and its label under the plot.
 *   { bar: { label: "2025", value: 11000 }, start: 600, slot: 520, most: 11000, … }
 *   → a 312×365 px bar at x 704, "11,000" over it, "2025" under it
 */
function column({
	bar,
	unit,
	start,
	slot,
	plot,
	most,
	highlighted,
}: {
	bar: Bar;
	unit: string;
	start: number;
	slot: number;
	plot: Plot;
	most: number;
	highlighted: boolean;
}): string {
	/**
	 * The bar's height: the plot's, in the share its value is of the largest.
	 *   7,600 of 11,000 in 535 − 170 = 365 px → 365 × 7,600 / 11,000 ≈ 252.2 px
	 */
	const height = ((plot.bottom - plot.top) * bar.value) / most;

	/**
	 * The bar's width, its share of the slot, and its start, centred in the slot.
	 *   520 px slot → 520 × 0.6 = 312 px wide, from 80 + (520 − 312) / 2 = 184 px
	 */
	const width = slot * BAR_FILL;
	const x = start + (slot - width) / 2;

	/**
	 * The bar's top, as it stands on the plot's bottom, and its middle, where its words centre.
	 *   252.2 px tall → top 535 − 252.2 = 282.8 px; 312 px from 184 → middle 340 px
	 */
	const y = plot.bottom - height;
	const middle = x + width / 2;

	/** The bar's colour: the link's blue for the one `highlight` names, ink for the rest. */
	const fill = highlighted ? COLORS.link : COLORS.ink;

	return [
		element("rect", { x, y, width, height, rx: BAR_RADIUS_PX, fill }),
		barValue({ x: middle, y: y - BAR_LINES.value.rise, value: bar.value, unit }),
		barLabel({ x: middle, y: plot.bottom + BAR_LINES.label.drop, label: bar.label }),
	].join("");
}

/**
 * A bar's value over it, centred on `x`, in ink sans, its digits grouped in English and `unit`
 * after them, set left to right whatever the chart's direction, so "6.3%" never reads "%6.3".
 *   { x: 340, y: 266.8, value: 7600, unit: "" } → "7,600";  { value: 85, unit: "%" } → "85%"
 */
function barValue({
	x,
	y,
	value,
	unit,
}: {
	x: number;
	y: number;
	value: number;
	unit: string;
}): string {
	return element(
		"text",
		{
			x,
			y,
			direction: "ltr",
			"text-anchor": "middle",
			"font-family": SANS,
			"font-size": BAR_LINES.value.size,
			"font-weight": 600,
			fill: COLORS.ink,
		},
		`${value.toLocaleString("en")}${unit}`,
	);
}

/**
 * A bar's label under the plot, centred on `x`, in muted mono.
 *   { x: 340, y: 579, label: "2024 (est.)" } → "2024 (est.)" under the first bar
 */
function barLabel({ x, y, label }: { x: number; y: number; label: string }): string {
	return element(
		"text",
		{
			x,
			y,
			"text-anchor": "middle",
			"font-family": MONO,
			"font-size": BAR_LINES.label.size,
			fill: COLORS.mute,
		},
		label,
	);
}

/**
 * A hairline across the figure between its margins, at `y`, `width` px thick: a chart's axis or
 * a timeline's line.
 *   { y: 535, width: 2 } → from x 80 to x 1120 at y 535
 */
function rule({ y, width }: { y: number; width: number }): string {
	return element("line", {
		x1: MARGIN_PX,
		y1: y,
		x2: FIGURE.width - MARGIN_PX,
		y2: y,
		stroke: COLORS.hairline,
		"stroke-width": width,
	});
}

/** An event on a timeline: when, and what. */
export type Event = { date: string; label: string };

/**
 * A timeline's marks, in px: its line's width, its dots' radius, and the width of the ring a dot
 * still to come is drawn as.
 */
const TIMELINE = { line: 4, dot: 12, ring: 4 };

/**
 * An event's two lines of words, in px: its date's size and how far its baseline rises above the
 * line, and its label's size and how far its baseline drops below it.
 *   line at 377.5 px → date at 337.5 px, label at 437.5 px
 */
const EVENT_LINES = {
	date: { size: 24, rise: 40 },
	label: { size: 26, drop: 60 },
};

/**
 * A timeline: its title, then a line across with a dot per event, evenly apart, its date above
 * and what happened under it, the events after the first `past` hollow, still to come, the first
 * at the start edge of `dir`. It needs two events at least: a single one has no step to the
 * next, and draws nowhere.
 *   { title: "…", past: 2, events: [{ date: "Jan 2023", label: "NYC law" }, …], dir: "ltr" }
 */
export function timeline({
	title,
	events,
	past,
	dir,
}: {
	title: string;
	events: Event[];
	/** How many of the events have happened; those after are drawn hollow. */
	past: number;
	dir: Dir;
}): string {
	/**
	 * The line's height: the figure's middle, lowered by half a margin, so the title above keeps
	 * its room.
	 *   675 / 2 + 80 / 2 = 377.5 px
	 */
	const y = FIGURE.height / 2 + MARGIN_PX / 2;

	/**
	 * The step from one event to the next: the width between the margins, over the gaps between
	 * the events, so the first sits on one margin and the last on the other.
	 *   6 events → (1200 − 2 × 80) / 5 = 208 px
	 */
	const step = (FIGURE.width - 2 * MARGIN_PX) / (events.length - 1);

	/**
	 * Every event, a step apart from the start margin, filled for the first `past`. Its words hang
	 * by anchorOf, which the picture's direction reads from its own start edge.
	 *   6 events, past 5, left to right → dots at x 80, 288, 496, 704, 912 filled, 1120 hollow
	 *   the same, right to left       → x 1120, 912, 704, 496, 288 filled, 80 hollow
	 */
	const drawn = events.map((event, index) =>
		moment({
			event,
			x: xOf(dir, MARGIN_PX + index * step),
			y,
			anchor: anchorOf(index, events.length),
			done: index < past,
		}),
	);

	return svg(
		FIGURE,
		[chartTitle(title, dir), rule({ y, width: TIMELINE.line }), ...drawn].join(""),
		dir,
	);
}

/**
 * One event at `x` on the line at `y`: its dot, its date above in muted mono, and its label
 * under in ink, both hanging from the dot by `anchor`.
 *   { event: { date: "Jan 2023", label: "NYC law" }, x: 80, y: 377.5, anchor: "start", done: true }
 */
function moment({
	event,
	x,
	y,
	anchor,
	done,
}: {
	event: Event;
	x: number;
	y: number;
	anchor: Anchor;
	done: boolean;
}): string {
	return [
		dot({ x, y, done }),
		element(
			"text",
			{
				x,
				y: y - EVENT_LINES.date.rise,
				"text-anchor": anchor,
				"font-family": MONO,
				"font-size": EVENT_LINES.date.size,
				fill: COLORS.mute,
			},
			event.date,
		),
		element(
			"text",
			{
				x,
				y: y + EVENT_LINES.label.drop,
				"text-anchor": anchor,
				"font-family": SANS,
				"font-size": EVENT_LINES.label.size,
				"font-weight": 600,
				fill: COLORS.ink,
			},
			event.label,
		),
	].join("");
}

/**
 * An event's dot: filled in ink once it has happened (`done`), else a ring in the warning's amber
 * on the page's colour, still to come.
 *   { x: 80, y: 377.5, done: true } → a 12 px ink dot at (80, 377.5)
 */
function dot({ x, y, done }: { x: number; y: number; done: boolean }): string {
	if (done) return element("circle", { cx: x, cy: y, r: TIMELINE.dot, fill: COLORS.ink });
	return element("circle", {
		cx: x,
		cy: y,
		r: TIMELINE.dot,
		fill: COLORS.canvas,
		stroke: COLORS.warning,
		"stroke-width": TIMELINE.ring,
	});
}

/** Where words hang from the point they are set at, as SVG's text-anchor names it. */
type Anchor = "start" | "middle" | "end";

/**
 * Where an event's words hang from its dot: the first from its start, the last to its end, so
 * neither runs past a margin; the rest centred.
 *   6 events → 0 "start", 1 to 4 "middle", 5 "end"
 */
function anchorOf(index: number, count: number): Anchor {
	if (index === 0) return "start";
	if (index === count - 1) return "end";
	return "middle";
}

/** A box of a flow diagram: its heading, and the line under it. */
export type Step = { heading: string; detail: string };

/**
 * A flow's box, in px: its height, the gap between two boxes (where the arrow goes), its corners'
 * radius, its border's width, and the inset of its words from its start.
 */
const BOX = { height: 200, gap: 60, radius: 16, border: 3, inset: 24 };

/**
 * A box's two lines of words: each one's size, and its baseline down from the box's top, in px.
 * The heading sits a little above the middle of the 200 px box, the detail under it.
 */
const BOX_LINES = {
	heading: { size: 26, baseline: 80 },
	detail: { size: 22, baseline: 128 },
};

/**
 * The arrow between two boxes, in px: how far it keeps from each box, how far its head reaches
 * back and to each side, and its line's width.
 */
const ARROW = { clearance: 12, head: 10, line: 3 };

/**
 * A flow diagram: its title, then a box per step, from the start edge of `dir` (left to right,
 * or right to left), each joined to the next by an arrow, the last one's border in the link's
 * blue.
 *   { title: "…", steps: [{ heading: "Same résumé", detail: "550 real CVs" }, …], dir: "ltr" }
 */
export function flow({ title, steps, dir }: { title: string; steps: Step[]; dir: Dir }): string {
	/**
	 * Each box's width: the figure's width between its margins, less a gap between every two
	 * boxes, shared evenly.
	 *   4 steps → (1200 − 2 × 80 − 3 × 60) / 4 = 215 px
	 */
	const width = (FIGURE.width - 2 * MARGIN_PX - (steps.length - 1) * BOX.gap) / steps.length;

	/**
	 * The row of boxes' top: centred in the figure's height, then lowered by half a margin, so
	 * the title above keeps its room.
	 *   (675 − 200) / 2 + 80 / 2 = 277.5 px
	 */
	const top = (FIGURE.height - BOX.height) / 2 + MARGIN_PX / 2;

	/**
	 * Every step's box, a box and a gap apart from the start margin, and an arrow on to the next
	 * from every box but the last, which is outlined in blue as where the flow ends. `from` is
	 * how far the box's far end is from the start edge, where the arrow leaves it.
	 *   4 steps of 215 px, left to right → boxes at x 80, 355, 630, 905; arrows after the first 3
	 *   the same, right to left        → boxes at x 905, 630, 355, 80
	 */
	const drawn = steps.flatMap((step, index) => {
		const from = MARGIN_PX + index * (width + BOX.gap);
		const last = index === steps.length - 1;
		const drawnBox = box({ step, x: spanOf(dir, from, width), top, width, last, dir });
		if (last) return [drawnBox];
		return [drawnBox, arrow({ from: from + width, middle: top + BOX.height / 2, dir })];
	});

	return svg(FIGURE, [chartTitle(title, dir), ...drawn].join(""), dir);
}

/**
 * One step's box at `x` (its left edge), `top`: its white face and border (the link's blue for
 * the `last`, the hairline's grey before it), its heading, and its detail under it, both inset
 * from its start edge in `dir`.
 *   { step: { heading: "Swap the name", … }, x: 355, top: 277.5, width: 215, last: false, dir: "ltr" }
 */
function box({
	step,
	x,
	top,
	width,
	last,
	dir,
}: {
	step: Step;
	x: number;
	top: number;
	width: number;
	last: boolean;
	dir: Dir;
}): string {
	/** The border: the link's blue for the step the flow ends on, the hairline's grey before. */
	const border = last ? COLORS.link : COLORS.hairline;

	/**
	 * Where the words start: inset from the box's start edge, the left one left to right, the
	 * right one right to left, where the text's own start then is.
	 *   a box from x 355, 215 px wide → 355 + 24 = 379 px; right to left → 355 + 215 − 24 = 546 px
	 */
	const start = dir === "ltr" ? x + BOX.inset : x + width - BOX.inset;
	const words = { x: start, "font-family": SANS };

	return [
		element("rect", {
			x,
			y: top,
			width,
			height: BOX.height,
			rx: BOX.radius,
			fill: "#ffffff",
			stroke: border,
			"stroke-width": BOX.border,
		}),
		element(
			"text",
			{
				...words,
				y: top + BOX_LINES.heading.baseline,
				"font-size": BOX_LINES.heading.size,
				"font-weight": 600,
				fill: COLORS.ink,
			},
			step.heading,
		),
		element(
			"text",
			{
				...words,
				y: top + BOX_LINES.detail.baseline,
				"font-size": BOX_LINES.detail.size,
				fill: COLORS.mute,
			},
			step.detail,
		),
	].join("");
}

/**
 * An arrow across the gap after a box: from `from` (the box's far end, measured from the start
 * edge) on to the next box, at the boxes' `middle` height, clear of both, its head two strokes
 * folding back from its tip; pointing right left to right, and left right to left.
 *   { from: 295, middle: 377.5, dir: "ltr" } → a line from x 307 to x 343, its head at 343
 *   { from: 295, middle: 377.5, dir: "rtl" } → a line from x 893 to x 857, its head at 857
 */
function arrow({ from, middle, dir }: { from: number; middle: number; dir: Dir }): string {
	/** Which way it points along x: +1 to the right, −1 to the left. */
	const way = dir === "ltr" ? 1 : -1;

	/** Where it starts, clear of the box: 295 + 12 = 307 px, or its mirror, 1200 − 307 = 893 px. */
	const start = xOf(dir, from + ARROW.clearance);

	/** How far it runs, the gap less its clearance at both ends: 60 − 2 × 12 = 36 px. */
	const length = BOX.gap - 2 * ARROW.clearance;

	/** Its head: back and up from the tip, to the tip, and back and down, each 10 px. */
	const back = -way * ARROW.head;
	const head = `m${back} ${-ARROW.head} l${-back} ${ARROW.head} l${back} ${ARROW.head}`;

	return element("path", {
		d: `M${start} ${middle} h${way * length} ${head}`,
		fill: "none",
		stroke: COLORS.mute,
		"stroke-width": ARROW.line,
	});
}

/**
 * A chart's title, at its top margin from the start edge of `dir`: "How the study tested the
 * models", its baseline at y 90, from x 80 left to right or x 1120 right to left.
 */
function chartTitle(title: string, dir: Dir): string {
	return element(
		"text",
		{
			x: xOf(dir, MARGIN_PX),
			y: MARGIN_PX + CHART_TITLE.drop,
			"font-family": SANS,
			"font-size": CHART_TITLE.size,
			"font-weight": 600,
			fill: COLORS.ink,
		},
		title,
	);
}
