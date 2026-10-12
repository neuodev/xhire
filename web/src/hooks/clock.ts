"use client";

import { useEffect, useState } from "react";

/**
 * Animation time in seconds, advancing every frame while `running`. It pauses where it is, so
 * a section picks up where it left off. Visitors who ask for reduced motion get the `still`
 * moment instead.
 */
export function useClock({ running, still }: { running: boolean; still: number }): number {
	const [time, setTime] = useState(0);
	const [reduced, setReduced] = useState(false);

	useEffect(() => setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches), []);

	useEffect(() => {
		if (!running || reduced) return;
		let last = performance.now();
		let frame = requestAnimationFrame(function tick(now) {
			const step = Math.min(0.05, (now - last) / 1000);
			last = now;
			setTime((current) => current + step);
			frame = requestAnimationFrame(tick);
		});
		return () => cancelAnimationFrame(frame);
	}, [running, reduced]);

	return reduced ? still : time;
}
