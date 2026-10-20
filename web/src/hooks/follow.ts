"use client";

import { type RefObject, useEffect, useRef } from "react";

/** How close to the bottom the reader must be, in pixels, for the view to keep following. */
const FOLLOW_WITHIN_PX = 120;

/**
 * Keeps the end of a growing column in view, as a chat does: each time `size` changes (a new
 * message, a reply growing as it is written), the box it scrolls in (a page's panel, the agent's
 * floating card) scrolls to `end`, unless the reader has scrolled up to read; back at the bottom,
 * it follows again.
 */
export function useFollow(end: RefObject<HTMLElement | null>, size: number): void {
	const following = useRef(true);

	useEffect(() => {
		const container = scrollingBox(end.current);
		if (container === null) return;
		const measure = () => {
			const below = container.scrollHeight - container.scrollTop - container.clientHeight;
			following.current = below < FOLLOW_WITHIN_PX;
		};
		container.addEventListener("scroll", measure, { passive: true });
		return () => container.removeEventListener("scroll", measure);
	}, [end]);

	useEffect(() => {
		if (size > 0 && following.current) end.current?.scrollIntoView({ block: "end" });
	}, [end, size]);
}

/** The nearest box around the element that scrolls its content; null when none does. */
function scrollingBox(element: HTMLElement | null): HTMLElement | null {
	const parent = element?.parentElement;
	if (parent === undefined || parent === null) return null;
	const { overflowY } = getComputedStyle(parent);
	if (overflowY === "auto" || overflowY === "scroll") return parent;
	return scrollingBox(parent);
}
