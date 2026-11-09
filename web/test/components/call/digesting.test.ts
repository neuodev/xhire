// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDigesting } from "@/components/call/digesting";

/** The agent's state and whether the candidate is heard, as the hook is handed them. */
type Call = { state: "listening" | "thinking" | "speaking"; speaking: boolean };

/** The hook, rendered at this state; `rerender` moves it on. */
function renderDigesting(initialProps: Call) {
	return renderHook(({ state, speaking }: Call) => useDigesting(state, speaking), {
		initialProps,
	});
}

describe("useDigesting", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("is on while the agent thinks, and off while it speaks", () => {
		const { result, rerender } = renderDigesting({ state: "thinking", speaking: false });
		expect(result.current).toBe(true);

		rerender({ state: "speaking", speaking: false });
		expect(result.current).toBe(false);
	});

	it("stays off while the agent waits for an answer no one has begun", () => {
		const { result } = renderDigesting({ state: "listening", speaking: false });

		expect(result.current).toBe(false);
	});

	it("stays off while the candidate talks, and comes on once they go quiet", () => {
		const { result, rerender } = renderDigesting({ state: "listening", speaking: true });
		expect(result.current).toBe(false);

		rerender({ state: "listening", speaking: false });
		expect(result.current).toBe(true);
	});

	it("goes off 3 seconds after they go quiet if the agent never answers", () => {
		const { result, rerender } = renderDigesting({ state: "listening", speaking: true });
		rerender({ state: "listening", speaking: false });

		act(() => {
			vi.advanceTimersByTime(2_999);
		});
		expect(result.current).toBe(true);

		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(result.current).toBe(false);
	});

	it("waits the full 3 seconds again when they resume and pause", () => {
		const { result, rerender } = renderDigesting({ state: "listening", speaking: true });
		rerender({ state: "listening", speaking: false });
		act(() => {
			vi.advanceTimersByTime(2_000);
		});

		rerender({ state: "listening", speaking: true });
		rerender({ state: "listening", speaking: false });
		act(() => {
			vi.advanceTimersByTime(2_000);
		});

		expect(result.current).toBe(true);
	});

	it("forgets what it heard once the agent has answered", () => {
		const { result, rerender } = renderDigesting({ state: "listening", speaking: true });
		rerender({ state: "speaking", speaking: false });

		rerender({ state: "listening", speaking: false });

		expect(result.current).toBe(false);
	});
});
