import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { CHEVRONS, MARK, polygons } from "@/components/join/mark";

/** The mark as the brand draws it, the file MARK copies. */
const SVG = readFileSync(
	path.join(import.meta.dirname, "../../../../brand/black/mark.svg"),
	"utf8",
);

describe("MARK", () => {
	it("is brand/black/mark.svg's viewBox and path, as they are", () => {
		expect(SVG).toContain(`viewBox="0 0 ${MARK.width} ${MARK.height}"`);
		expect(SVG).toContain(` d="${MARK.path}"`);
	});
});

describe("polygons", () => {
	it("keeps lines' points and flattens an arc into 8, ending where it ends", () => {
		const [square] = polygons("M0 0L10 0A5 5 0 0 1 10 10Z");
		expect(square?.slice(0, 2)).toEqual([
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
		]);
		expect(square).toHaveLength(10);
		expect(square?.at(-1)?.x).toBeCloseTo(10);
		expect(square?.at(-1)?.y).toBeCloseTo(10);
	});

	it("bends an arc round the side its sweep names: a half circle out to x 15, or in to x 5", () => {
		/** The arc's 4th of 8 points, halfway: the move is the polygon's first. */
		const middle = (path: string) => polygons(path).at(0)?.at(4);
		expect(middle("M10 0A5 5 0 0 1 10 10")?.x).toBeCloseTo(15);
		expect(middle("M10 0A5 5 0 0 0 10 10")?.x).toBeCloseTo(5);
	});

	it("refuses a command the mark does not use, and a path that draws before it moves", () => {
		expect(() => polygons("M0 0C1 1 2 2 3 3")).toThrow();
		expect(() => polygons("L1 1")).toThrow();
	});
});

describe("CHEVRONS", () => {
	it("are the mark's two chevrons, mirror images inside its viewBox", () => {
		const [left = [], right = []] = CHEVRONS;
		const xs = CHEVRONS.flat().map((point) => point.x);
		const mirrored = left.every((point) =>
			right.some(
				(other) =>
					Math.abs(other.x - (MARK.width - point.x)) < 1e-6 && Math.abs(other.y - point.y) < 1e-6,
			),
		);
		expect(CHEVRONS).toHaveLength(2);
		expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
		expect(Math.max(...xs)).toBeLessThanOrEqual(MARK.width);
		expect(mirrored).toBe(true);
	});
});
