"use client";

import { type RefObject, useLayoutEffect } from "react";

/**
 * Sizes a text area to its text on every change, so it grows a line at a time as the user writes
 * and shrinks back once the text is sent; its CSS max-height caps it, and past that it scrolls.
 * The height is reset first, as scrollHeight never reports less than the current height:
 *
 *   two lines     → auto → 48px of content → height 48px
 *   twenty lines  → 480px of content → capped at 192px by max-h-48, scrolling
 */
export function useGrow(input: RefObject<HTMLTextAreaElement | null>, text: string): void {
	// biome-ignore lint/correctness/useExhaustiveDependencies: resizes whenever the text changes.
	useLayoutEffect(() => {
		const area = input.current;
		if (area === null) return;
		area.style.height = "auto";
		area.style.height = `${area.scrollHeight}px`;
	}, [input, text]);
}
