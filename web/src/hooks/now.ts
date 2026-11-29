"use client";

import { useEffect, useState } from "react";

/** How often the time is read again, in ms: each second, for a countdown in seconds. */
const TICK_MS = 1000;

/**
 * This page's monotonic time (performance.now()), in ms, read again each second while the component
 * is on screen, for a countdown that redraws itself.
 */
export function useNow(): number {
	const [now, setNow] = useState(() => performance.now());
	/** Reads the time again every TICK_MS while mounted, and stops once unmounted. */
	useEffect(() => {
		const tick = setInterval(() => setNow(performance.now()), TICK_MS);
		return () => clearInterval(tick);
	}, []);
	return now;
}
