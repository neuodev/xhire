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
	/** Refits whenever the text changes: a line typed, pasted or sent. */
	// biome-ignore lint/correctness/useExhaustiveDependencies: resizes whenever the text changes.
	useLayoutEffect(() => {
		if (input.current !== null) fitHeight(input.current);
	}, [input, text]);

	/**
	 * Refits when the area gets a new width, or once the page's fonts load, as either rewraps the
	 * text. Only the width is watched: the heights fitHeight sets would otherwise refit forever.
	 *   480px wide → 360px wide: a 60-character line wraps onto two → refit
	 */
	useLayoutEffect(() => {
		const area = input.current;
		if (area === null) return;
		let width = area.clientWidth;
		const observer = new ResizeObserver(() => {
			if (area.clientWidth === width) return;
			width = area.clientWidth;
			fitHeight(area);
		});
		observer.observe(area);
		void document.fonts.ready.then(() => fitHeight(area));
		return () => observer.disconnect();
	}, [input]);
}

/**
 * Sets the area's height to its text's, reset to auto first, as scrollHeight never reports less
 * than the height the area has: a text shortened from five lines to two would stay five tall.
 *   two lines of 20px, 4px of padding → scrollHeight 44 → height 44px
 */
function fitHeight(area: HTMLTextAreaElement): void {
	area.style.height = "auto";
	area.style.height = `${area.scrollHeight}px`;
}
