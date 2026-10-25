"use client";

import { safeAsync } from "@xhire/common";
import { useEffect, useState } from "react";

import { useLatest } from "@/hooks/latest";

/** Something loaded from the server: on its way, failed, or here. */
export type Loading<T> =
	| { status: "loading" }
	| { status: "failed" }
	| { status: "ready"; value: T };

/**
 * What `load` answers for `key`, loaded the first time the key is shown and kept for when it is
 * again: a library's preview of the entry picked, a solution in the language picked. A null key
 * loads nothing yet, for what is loaded only once it is asked for. `seed` holds what the page
 * already has, by key.
 */
export function useLoaded<T>(
	key: string | null,
	load: () => Promise<T>,
	seed: Record<string, T> = {},
): Loading<T> {
	const [loaded, setLoaded] = useState(() =>
		Object.fromEntries(
			Object.entries(seed).map(([seeded, value]): [string, Loading<T>] => [
				seeded,
				{ status: "ready", value },
			]),
		),
	);
	const latest = useLatest(load);
	const state = key === null ? undefined : loaded[key];

	useEffect(() => {
		if (key === null || state !== undefined) return;
		setLoaded((current) => ({ ...current, [key]: { status: "loading" } }));
		safeAsync(() => latest.current()).then((result) => {
			const next: Loading<T> = result.errored()
				? { status: "failed" }
				: { status: "ready", value: result.unwrap() };
			setLoaded((current) => ({ ...current, [key]: next }));
		});
	}, [key, state]);

	return state ?? { status: "loading" };
}
