import { describe, expect, it } from "vitest";

import { ariaShortcut, isShortcut } from "@/components/common/kbd";

/** A keydown's keys, as isShortcut reads them. */
function press(key: string, held: { meta?: boolean; ctrl?: boolean; shift?: boolean } = {}) {
	return {
		key,
		metaKey: held.meta === true,
		ctrlKey: held.ctrl === true,
		shiftKey: held.shift === true,
	};
}

describe("isShortcut", () => {
	it("takes ⌘ or Ctrl with the letter, and Shift only when the shortcut does", () => {
		const toggle = { letter: "j" };
		expect(isShortcut(press("j", { meta: true }), toggle)).toBe(true);
		expect(isShortcut(press("j", { ctrl: true }), toggle)).toBe(true);
		expect(isShortcut(press("J", { meta: true, shift: true }), toggle)).toBe(false);
		expect(isShortcut(press("j"), toggle)).toBe(false);
	});

	it("tells ⌘⇧O from ⌘O", () => {
		const newChat = { letter: "o", shift: true };
		expect(isShortcut(press("O", { meta: true, shift: true }), newChat)).toBe(true);
		expect(isShortcut(press("O", { ctrl: true, shift: true }), newChat)).toBe(true);
		expect(isShortcut(press("o", { meta: true }), newChat)).toBe(false);
	});
});

describe("ariaShortcut", () => {
	it("names the shortcut for screen readers, on a Mac and off one", () => {
		expect(ariaShortcut({ letter: "j" })).toBe("Meta+J Control+J");
		expect(ariaShortcut({ letter: "o", shift: true })).toBe("Meta+Shift+O Control+Shift+O");
	});
});
