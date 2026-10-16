/**
 * Runs `make` on the first call and returns its result on every call after, even `undefined`.
 * The result lives in the closure, out of reach of other code.
 *
 * @example
 * const settings = once(parseSettings);
 * settings(); // parses
 * settings(); // the same result; parseSettings is not called again
 */
export function once<T>(make: () => T): () => T {
	let made: { value: T } | undefined;
	return () => {
		made ??= { value: make() };
		return made.value;
	};
}
