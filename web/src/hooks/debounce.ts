"use client";

import { useEffect, useState } from "react";

/**
 * A value that follows another once it has stopped changing for `delayMs`: what typed text
 * becomes before a search, an autosave or anything else too costly to run on every keystroke.
 */
export function useDebounced<T>(value: T, delayMs: number): T {
	const [debounced, setDebounced] = useState(value);

	useEffect(() => {
		const timer = setTimeout(() => setDebounced(value), delayMs);
		return () => clearTimeout(timer);
	}, [value, delayMs]);

	return debounced;
}
