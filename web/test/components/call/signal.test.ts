import { ConnectionQuality } from "livekit-client";
import { describe, expect, it } from "vitest";

import { drawBars, readSignal, readWeakQuality } from "@/components/call/signal";

describe("readSignal", () => {
	it.each([
		[ConnectionQuality.Excellent, { lit: 3, tone: "steady", level: "excellent" }],
		[ConnectionQuality.Good, { lit: 2, tone: "steady", level: "good" }],
		[ConnectionQuality.Poor, { lit: 1, tone: "at-risk", level: "poor" }],
		[ConnectionQuality.Lost, { lit: 0, tone: "off-track", level: "lost" }],
	])("shows %s as its bars", (quality, signal) => {
		expect(readSignal(quality)).toEqual(signal);
	});

	it("shows nothing until LiveKit has rated the connection", () => {
		expect(readSignal(ConnectionQuality.Unknown)).toBeNull();
	});
});

describe("drawBars", () => {
	it("stands Linear's three priority bars on one line, rising left to right", () => {
		expect(drawBars(3)).toEqual([
			{ x: 1.5, y: 8, height: 6, opacity: 1 },
			{ x: 6.5, y: 5, height: 9, opacity: 1 },
			{ x: 11.5, y: 2, height: 12, opacity: 1 },
		]);
	});

	it.each([
		[2, [1, 1, 0.4]],
		[1, [1, 0.4, 0.4]],
		[0, [0.4, 0.4, 0.4]],
	])("lights the first %i from the left and dims the rest", (lit, opacities) => {
		expect(drawBars(lit).map((bar) => bar.opacity)).toEqual(opacities);
	});
});

describe("readWeakQuality", () => {
	it.each([
		[ConnectionQuality.Poor, "poor"],
		[ConnectionQuality.Lost, "lost"],
	])("reports %s", (quality, weak) => {
		expect(readWeakQuality(quality)).toBe(weak);
	});

	it.each([ConnectionQuality.Excellent, ConnectionQuality.Good, ConnectionQuality.Unknown])(
		"leaves %s out",
		(quality) => {
			expect(readWeakQuality(quality)).toBeNull();
		},
	);
});
