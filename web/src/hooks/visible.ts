"use client";

import { type RefObject, useEffect, useState } from "react";

/**
 * Whether an element is on screen: what starts an animation once its section is reached and
 * pauses it after the visitor scrolls past.
 */
export function useVisible(ref: RefObject<Element | null>): boolean {
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new IntersectionObserver((entries) => {
			const entry = entries.at(-1);
			if (entry) setVisible(entry.isIntersecting);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [ref]);

	return visible;
}
