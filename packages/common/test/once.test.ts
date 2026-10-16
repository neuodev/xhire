import { describe, expect, it, vi } from "vitest";

import { once } from "@/once";

describe("once", () => {
	it("waits for the first call", () => {
		const make = vi.fn(() => 1);
		once(make);
		expect(make).not.toHaveBeenCalled();
	});

	it("returns the first result on every call", () => {
		const make = vi.fn(() => ({}));
		const read = once(make);
		expect(read()).toBe(read());
		expect(make).toHaveBeenCalledOnce();
	});

	it("keeps an undefined result", () => {
		const make = vi.fn(() => undefined);
		const read = once(make);
		read();
		read();
		expect(make).toHaveBeenCalledOnce();
	});
});
