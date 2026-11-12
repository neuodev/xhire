"use client";

import { type Duration, msOf } from "@xhire/common";
import { useEffect, useState } from "react";

/**
 * Whether `active` has held for `duration` in a row: false until then, and false again as soon as
 * it stops, so a step that takes long can say so (call.tsx, the assistant's "up to a minute"):
 *   active for 3 s, duration "10s"   → false
 *   active for 12 s, duration "10s"  → true, from the 10th second
 *   active again after it stopped    → false, counting from 0
 */
export function useLater(active: boolean, duration: Duration): boolean {
	const [late, setLate] = useState(false);
	useEffect(() => {
		if (!active) return;
		const timer = setTimeout(() => setLate(true), msOf(duration));
		return () => {
			clearTimeout(timer);
			setLate(false);
		};
	}, [active, duration]);
	return late;
}
