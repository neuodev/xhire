"use client";

import { useEffect, useRef, useState } from "react";

import { useDebounced } from "@/hooks/debounce";

/** How long typing has to pause before a search goes out. */
export const SEARCH_DELAY_MS = 200;

/**
 * Searches as the user types, once typing pauses, keeping only the latest search's results:
 * an earlier search that answers late is dropped. It starts with an empty search, for what
 * the field suggests before anything is typed. Loading while the typing has not settled or
 * the search has not answered.
 */
export function useSearch<T>(find: (query: string) => Promise<T[]>) {
	const [query, setQuery] = useState("");
	const settled = useDebounced(query, SEARCH_DELAY_MS);
	const [results, setResults] = useState<T[]>([]);
	const [answered, setAnswered] = useState<string | null>(null);
	const latest = useRef(0);

	useEffect(() => {
		latest.current += 1;
		const request = latest.current;

		function settle(found: T[]) {
			if (request !== latest.current) return;
			setResults(found);
			setAnswered(settled);
		}

		find(settled).then(settle, (error: unknown) => {
			console.error("search failed", error);
			settle([]);
		});
	}, [find, settled]);

	return { results, loading: answered !== query, search: setQuery };
}
