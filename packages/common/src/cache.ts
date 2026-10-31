import { type Duration, msOf } from "@/time";

/**
 * What a cached load holds: the value it is reading or has read, and until when it is kept, in ms
 * since the epoch.
 */
type Kept<T> = { value: Promise<T>; until: number };

/**
 * `load`, kept in this process's memory for `ttl` once it starts, as `once` keeps a value for
 * good: calls within it share the one value, even while it is still being read, so callers at
 * the same moment load it once; the first call after it loads again. A load that fails is not
 * kept, so the next call tries again. The value lives in the closure, out of reach of other
 * code.
 *
 * @example
 * const accounts = cached(readAccounts, "10m");
 * await accounts(); // reads
 * await accounts(); // the same accounts, for ten minutes from the first read
 */
export function cached<T>(load: () => Promise<T>, ttl: Duration): () => Promise<T> {
	let kept: Kept<T> | null = null;
	return () => {
		const now = Date.now();
		if (kept !== null && now < kept.until) return kept.value;
		const loading: Kept<T> = { value: load(), until: now + msOf(ttl) };
		kept = loading;
		/** A failed load is dropped, unless a newer one has taken its place since. */
		loading.value.catch(() => {
			if (kept === loading) kept = null;
		});
		return loading.value;
	};
}
