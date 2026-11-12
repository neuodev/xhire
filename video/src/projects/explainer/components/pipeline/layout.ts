import { type Format, FRAMES } from "@/projects/explainer/format";
import { across, currentLanguage, translated } from "@/projects/explainer/language";

/**
 * The river runs right to left along one centre line, from where the applicants pour in to
 * where the shortlist starts.
 */
export const RIVER = { right: 1780, left: 620, middle: 500 };

export type Gate = { id: string; count: number; x: number; half: number };

/**
 * The five stages, right to left: where each one sits and the river's half height there. The
 * counts are the film's job: 300 applied, 120 got the screening call, 80 took the task, 50 were
 * interviewed, and the best 5 (the landing's pricing keeps the same ratios on a smaller job).
 * The river is drawn this way in both languages; English mirrors it on screen (river.tsx).
 */
export const GATES: Gate[] = [
	{ id: "applied", count: 300, x: 1640, half: 220 },
	{ id: "call", count: 120, x: 1385, half: 160 },
	{ id: "task", count: 80, x: 1130, half: 118 },
	{ id: "interview", count: 50, x: 875, half: 80 },
	{ id: "best", count: 5, x: 680, half: 36 },
];

/** Each stage's name under it in landscape, short enough for its 190 px box. */
export const STAGES = translated<Record<string, string>>({
	ar: {
		applied: "متقدم",
		call: "مكالمة أولية",
		task: "الاختبار",
		interview: "المقابلة",
		best: "الأحسن",
	},
	en: {
		applied: "Applied",
		call: "Screening",
		task: "Task",
		interview: "Interview",
		best: "The best",
	},
});

/**
 * Where a point drawn in the river's coordinates lands on screen in `format`, in the language
 * being drawn: English mirrors the whole river across the frame, so it runs left to right.
 * Example: the applied gate (x 1640) is at x 280 in English landscape.
 */
export function onScreen({ x, format }: { x: number; format: Format }): number {
	return across({ language: currentLanguage(), x, width: FRAMES[format].width });
}

/**
 * One row of numbers above the river and one row of labels under it, the same for every gate.
 * The widest river (y 280 to 720) fits between them.
 */
export const NUMBERS = { top: 160, height: 80 };
/** The row of labels under the river, the same for every gate. */
export const LABELS = { top: 776, height: 40 };

/**
 * Each label is centred on its gate in a box this wide, narrower than the 195 px between the
 * last two gates so neighbouring labels never meet.
 */
export const GATE_WIDTH = 190;

function smooth(value: number): number {
	const t = Math.min(1, Math.max(0, value));
	return t * t * (3 - 2 * t);
}

/** The river's half height at `x`: flat at each gate, easing down between them. */
export function half(x: number): number {
	const first = GATES.at(0);
	const last = GATES.at(-1);
	if (!first || !last) throw new Error("The river needs its gates");
	if (x >= first.x) return first.half;
	for (const [order, gate] of GATES.entries()) {
		const next = GATES.at(order + 1);
		if (!next) break;
		if (x <= gate.x && x >= next.x) {
			const t = (gate.x - x) / (gate.x - next.x);
			return gate.half + (next.half - gate.half) * smooth((t - 0.2) / 0.6);
		}
	}
	return last.half;
}

const STEP = 10;

const xs = Array.from(
	{ length: Math.floor((RIVER.right - RIVER.left) / STEP) + 1 },
	(_, step) => RIVER.right - step * STEP,
);

function edge(sign: number): string[] {
	return xs.map((x) => `${x} ${(RIVER.middle + sign * half(x)).toFixed(1)}`);
}

const upper = edge(-1);
const lower = edge(1);

/** The river's two banks, each drawn right to left, and the water between them. */
export const TOP_BANK = `M${upper.join(" L")}`;
export const BOTTOM_BANK = `M${lower.join(" L")}`;
/** The water between the river's two banks. */
export const WATER = `M${upper.join(" L")} L${[...lower].reverse().join(" L")} Z`;

/**
 * Portrait: the same river, stood on end and made the scene's subject, falling from the top
 * of the safe zone to the best five's faces under it. Every point is worked out in the
 * landscape river's own coordinates (particles.ts and the banks above stay as they are) and
 * then placed on screen by project():
 *
 *   along the river  x 1780 (source) to 620 (end)  ->  y 300 to 1040, ALONG px per river px
 *   across the river y 280 to 720 (middle 500)     ->  x 302 to 698, ACROSS px per river px
 *
 * so the river is 740 px tall and at most 396 px wide, with its middle on x 500. Each gate's
 * count and name stand right of it, in one column flush with the safe zone's right edge
 * (x 940). The gates land on y 389, 552, 715, 877 and 1002. Example: the call's gate, x 1385,
 * lands on y = 300 + (1780 - 1385) x 740 / 1160 = 552.
 */
export const TALL = { top: 300, middle: 500, along: 740 / 1160, across: 0.9 };

/** Portrait draws the dots this much larger, so the stream reads on a phone. */
export const DOT = { landscape: 1, portrait: 1.3 };

export type Point = { x: number; y: number };

/** Where a point of the river sits on screen in `format`. Landscape draws the river as it is. */
export function project({ point, format }: { point: Point; format: Format }): Point {
	if (format === "landscape") return point;
	return {
		x: TALL.middle + (point.y - RIVER.middle) * TALL.across,
		y: TALL.top + (RIVER.right - point.x) * TALL.along,
	};
}

function tallEdge(sign: number): string[] {
	return xs.map((x) => {
		const spot = project({ point: { x, y: RIVER.middle + sign * half(x) }, format: "portrait" });
		return `${spot.x.toFixed(1)} ${spot.y.toFixed(1)}`;
	});
}

const left = tallEdge(-1);
const right = tallEdge(1);

/** The banks and the water of the standing river, as WATER and the banks above for landscape. */
export const BANKS: Record<Format, { first: string; second: string; water: string }> = {
	landscape: { first: TOP_BANK, second: BOTTOM_BANK, water: WATER },
	portrait: {
		first: `M${left.join(" L")}`,
		second: `M${right.join(" L")}`,
		water: `M${left.join(" L")} L${[...right].reverse().join(" L")} Z`,
	},
};

/**
 * Portrait's label for each gate: its count over its name, right-aligned to the safe zone's
 * right edge and centred on the gate. The names are the landing page's
 * (web/messages/ar.json, pricing.stages). The column is as wide as the room beside the
 * river at the widest gate: 940 - (500 + 198 + 32) = 210. A label is 104 tall (a 64 px count
 * over a 40 px name), so the closest gates, 125 px apart, keep 21 px between labels.
 */
export const COLUMN = { right: 940, width: 210, height: 104 };

/** English mirrors the column to the river's left, flush with the safe zone's left edge. */
export const NAMES = translated<Record<string, string>>({
	ar: {
		applied: "متقدم",
		call: "مكالمة أولية",
		task: "الاختبار العملي",
		interview: "مقابلة العمل",
		best: "القائمة النهائية",
	},
	en: {
		applied: "Applied",
		call: "Screening",
		task: "Task",
		interview: "Interview",
		best: "Shortlist",
	},
});

/** The shortlist where the river ends: five rows of the same size, centred on the river. */
export const STACK = { left: 140, width: 440, height: 100, gap: 16, top: 218 };

/**
 * Portrait's best five: faces in one row under the river's end, the first in the middle where
 * the river ends and the rest out to both sides, 104 px each, 32 apart: 5 x 104 + 4 x 32 = 648
 * wide, x 176 to 824 around the river's middle (500), from y 1084 to 1188. The first lifts and
 * grows by a tenth on "أحسن", reaching 114 px, still clear of its neighbours.
 */
export const PODIUM = { centre: 500, top: 1084, size: 104, gap: 32 };

export type Person = { id: string; name: string; rank: number; shade: 0 | 1 | 2 };

export const SHORTLIST = translated<Person[]>({
	ar: [
		{ id: "mazen", name: "مازن حسن", rank: 1, shade: 2 },
		{ id: "omar", name: "عمر خالد", rank: 2, shade: 1 },
		{ id: "galal", name: "جلال عادل", rank: 3, shade: 0 },
		{ id: "youssef", name: "يوسف طارق", rank: 4, shade: 2 },
		{ id: "nader", name: "نادر سامي", rank: 5, shade: 1 },
	],
	en: [
		{ id: "mazen", name: "Mazen Hassan", rank: 1, shade: 2 },
		{ id: "omar", name: "Omar Khaled", rank: 2, shade: 1 },
		{ id: "galal", name: "Galal Adel", rank: 3, shade: 0 },
		{ id: "youssef", name: "Youssef Tarek", rank: 4, shade: 2 },
		{ id: "nader", name: "Nader Samy", rank: 5, shade: 1 },
	],
});
