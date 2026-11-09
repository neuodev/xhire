// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { easeLoudness, orbMotion, readOrbState, useLoudness } from "@/components/call/orb";

/** The states `orbMotion` is asked about, each test changing only what it is about. */
const WAITING = { digesting: false, speaking: false, loudness: 0, reduced: false };

describe("readOrbState", () => {
	it("is talking while it speaks, even if it is still digesting", () => {
		expect(readOrbState({ digesting: true, speaking: true })).toBe("talking");
	});

	it("is thinking while it digests, and waiting otherwise", () => {
		expect(readOrbState({ digesting: true, speaking: false })).toBe("thinking");
		expect(readOrbState({ digesting: false, speaking: false })).toBe("waiting");
	});
});

describe("easeLoudness", () => {
	it("rises fast and falls slowly", () => {
		expect(easeLoudness(0, 1, 120)).toBeCloseTo(0.632, 3);
		expect(easeLoudness(1, 0, 450)).toBeCloseTo(0.368, 3);
	});

	it("arrives once it is close enough", () => {
		expect(easeLoudness(0.999, 1, 16)).toBe(1);
	});
});

describe("orbMotion", () => {
	it("drifts lightly while the agent waits", () => {
		expect(orbMotion(WAITING)).toEqual({ speed: 0.12, proportion: 0.42 });
	});

	it("drifts faster while it thinks, whatever the sound", () => {
		expect(orbMotion({ ...WAITING, digesting: true, loudness: 1 })).toEqual({
			speed: 0.45,
			proportion: 0.42,
		});
	});

	it("moves most, following the voice, while it speaks", () => {
		expect(orbMotion({ ...WAITING, speaking: true })).toEqual({ speed: 0.6, proportion: 0.42 });
		const loudest = orbMotion({ ...WAITING, speaking: true, loudness: 1 });
		expect(loudest.speed).toBeCloseTo(1, 5);
		expect(loudest.proportion).toBeCloseTo(0.54, 5);
	});

	it("holds still for anyone who asked for less motion", () => {
		expect(orbMotion({ ...WAITING, speaking: true, loudness: 1, reduced: true })).toEqual({
			speed: 0,
			proportion: 0.42,
		});
	});
});

describe("useLoudness", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	/** Runs this many animation frames. */
	function runFrames(count: number) {
		for (let frame = 0; frame < count; frame++) {
			act(() => {
				vi.advanceTimersToNextFrame();
			});
		}
	}

	it("starts silent and moves towards the level", () => {
		const { result, rerender } = renderHook(({ target }) => useLoudness(target), {
			initialProps: { target: 0 },
		});
		expect(result.current).toBe(0);

		rerender({ target: 1 });
		runFrames(1);

		expect(result.current).toBeGreaterThan(0);
		expect(result.current).toBeLessThan(1);
	});

	it("settles on the level, then asks for no more frames", () => {
		const { result } = renderHook(() => useLoudness(1));

		runFrames(60);

		expect(result.current).toBe(1);
		expect(vi.getTimerCount()).toBe(0);
	});

	it("stops asking for frames when it goes away", () => {
		const { unmount } = renderHook(() => useLoudness(1));

		unmount();

		expect(vi.getTimerCount()).toBe(0);
	});
});
