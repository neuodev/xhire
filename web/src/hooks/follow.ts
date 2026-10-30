"use client";

import { type RefObject, useEffect, useRef } from "react";

/** How close to the bottom the reader must be, in pixels, for the view to keep following. */
const FOLLOW_WITHIN_PX = 120;

/**
 * Keeps the end of a growing column in view, as a chat does. Each time `size` changes (a new
 * message, a reply growing as it is written, a tool's result coming in), the box the column
 * scrolls in (the agent's page, its panel) scrolls to its very bottom, unless the reader has
 * scrolled up to read: then nothing moves them, until they scroll back to the bottom, or send a
 * message (`sent` changes), when it follows again, as what they wrote and the answer on its way
 * are what they want to see.
 *
 * It scrolls the box to its bottom, not `end` into view: the box also holds what is pinned under
 * the column (the composer, sticky at its bottom), which would cover the last lines of a column
 * scrolled only as far as `end`.
 */
export function useFollow({
	end,
	size,
	sent,
}: {
	end: RefObject<HTMLElement | null>;
	size: number;
	sent: number;
}): void {
	const following = useRef(true);

	/**
	 * Whether the reader is at the bottom, measured as they scroll. Attached once the column is
	 * drawn (size above 0): an empty conversation draws none, so there is no box to listen to yet.
	 */
	const drawn = size > 0;
	useEffect(() => {
		if (!drawn) return;
		const container = scrollingBox(end.current);
		if (container === null) return;
		const measure = () => {
			const below = container.scrollHeight - container.scrollTop - container.clientHeight;
			following.current = below < FOLLOW_WITHIN_PX;
		};
		container.addEventListener("scroll", measure, { passive: true });
		return () => container.removeEventListener("scroll", measure);
	}, [end, drawn]);

	/** A message sent: follow again, before the next effect scrolls for it. */
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs each time a message is sent.
	useEffect(() => {
		following.current = true;
	}, [sent]);

	/** Something new: to the box's bottom, while following. */
	useEffect(() => {
		if (size === 0 || !following.current) return;
		const container = scrollingBox(end.current);
		if (container === null) return;
		container.scrollTo({ top: container.scrollHeight });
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
