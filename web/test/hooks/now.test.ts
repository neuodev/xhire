// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useNow } from "@/hooks/now";

/** The page's time read again each second (src/hooks/now.ts). */

afterEach(() => {
	vi.useRealTimers();
});

describe("useNow", () => {
	it("reads the page's time, then again each second while mounted", () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
		const { result, unmount } = renderHook(() => useNow());
		const start = result.current;

		act(() => vi.advanceTimersByTime(999));
		expect(result.current).toBe(start);
		act(() => vi.advanceTimersByTime(1));
		expect(result.current).toBe(start + 1000);

		unmount();
		expect(vi.getTimerCount()).toBe(0);
	});
});
