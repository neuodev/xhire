import { describe, expect, it } from "vitest";

import { layDown, toPicture } from "@/components/common/isometric";

/** The two numbers a picture point is drawn at, to 2 places. */
function rounded({ x, y }: { x: number; y: number }) {
	return [Number(x.toFixed(2)), Number(y.toFixed(2))];
}

describe("toPicture", () => {
	it("runs the floor's x down to the right and its y down to the left, at a slope of 1/2", () => {
		expect(rounded(toPicture({ x: 10, y: 0, z: 0 }))).toEqual([8.94, 4.47]);
		expect(rounded(toPicture({ x: 0, y: 10, z: 0 }))).toEqual([-8.94, 4.47]);
	});

	it("raises a spot straight up by its height", () => {
		expect(rounded(toPicture({ x: 0, y: 0, z: 10 }))).toEqual([0, -10]);
		expect(rounded(toPicture({ x: 10, y: 10, z: 5 }))).toEqual([0, 3.94]);
	});
});

describe("layDown", () => {
	it("lays the origin at the point and the axes along the floor's", () => {
		expect(layDown({ x: 46, y: 32 })).toMatch(
			/^matrix\(0\.894\d* 0\.447\d* -0\.894\d* 0\.447\d* 46 32\)$/,
		);
	});
});
