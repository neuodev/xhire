"use client";

import { type RefObject, useLayoutEffect } from "react";

/**
 * Sizes a text area to its text, so it grows a line at a time as the user writes and shrinks back
 * once the text is sent; its CSS max-height caps it, and past that it scrolls. It refits when its
 * width or the page's fonts change, as both rewrap the text:
 *
 *   two lines     → 48px of content → height 48px
 *   twenty lines  → 480px of content → capped at 192px by max-h-48, scrolling
 */
export function useGrow(input: RefObject<HTMLTextAreaElement | null>, text: string): void {
	// biome-ignore lint/correctness/useExhaustiveDependencies: resizes whenever the text changes.
	useLayoutEffect(() => {
		if (input.current !== null) fit(input.current);
	}, [input, text]);

	useLayoutEffect(() => {
		const area = input.current;
		if (area === null) return;
		let width = area.clientWidth;
		// Only a new width rewraps the text; the heights fit sets are ignored.
		const observer = new ResizeObserver(() => {
			if (area.clientWidth === width) return;
			width = area.clientWidth;
			fit(area);
		});
		observer.observe(area);
		void document.fonts.ready.then(() => fit(area));
		return () => observer.disconnect();
	}, [input]);
}

/** Sets the area's height to its text's, reset first, as scrollHeight never reports less. */
function fit(area: HTMLTextAreaElement): void {
	area.style.height = "auto";
	area.style.height = `${area.scrollHeight}px`;
}
