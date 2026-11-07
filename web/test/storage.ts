import { vi } from "vitest";

/**
 * The browser's localStorage or sessionStorage, in memory, holding `items` to start with, and set as
 * that global, as the page has it: browserStorage reads and writes through it. Tests run in Node,
 * which has no browser storage of its own; vi.unstubAllGlobals takes it away again.
 *   memoryStorage("localStorage", { "starred-commands": '["theme-dark"]' })
 */
export function memoryStorage(
	area: "localStorage" | "sessionStorage",
	items: Record<string, string> = {},
) {
	const kept = new Map(Object.entries(items));
	const storage = {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
		removeItem: (key: string) => void kept.delete(key),
	};
	vi.stubGlobal(area, storage);
	return storage;
}
