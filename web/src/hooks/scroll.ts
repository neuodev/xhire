"use client";

import { type RefObject, useEffect, useState } from "react";

/**
 * How far the visitor has scrolled through a tall element, from 0 as its top reaches the top of
 * the screen to 1 as its bottom reaches the bottom: what drives a pinned, scroll-told story.
 */
export function useScrollProgress(ref: RefObject<HTMLElement | null>): number {
	const [progress, setProgress] = useState(0);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const measure = () => {
			const travel = element.offsetHeight - innerHeight;
			const top = element.getBoundingClientRect().top;
			setProgress(Math.min(1, Math.max(0, -top / travel)));
		};
		measure();
		addEventListener("scroll", measure, { passive: true });
		addEventListener("resize", measure);
		return () => {
			removeEventListener("scroll", measure);
			removeEventListener("resize", measure);
		};
	}, [ref]);

	return progress;
}
