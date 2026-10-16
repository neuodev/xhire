/**
 * How a typed value becomes prompt text. Every placeholder declares one, so formatting lives
 * next to the placeholder, and nothing is escaped, serialized, trimmed or normalized
 * implicitly. `value` is the projection a following renderer in a `pipe` receives.
 */
export type Renderer<Input, Output = string> = {
	render(value: Input): string;
	value(value: Input): Output;
	readonly empty?: string;
};

/** Wraps an application-specific projection; it must end in a string to render. */
function custom<Input, Output>(renderer: (value: Input) => Output): Renderer<Input, Output> {
	return {
		render: (value) => {
			const rendered = renderer(value);
			if (typeof rendered !== "string")
				throw new Error("Prompt renderer requires a final string renderer");
			return rendered;
		},
		value: renderer,
	};
}

/** Preserves a string exactly as supplied. */
function string(): Renderer<string> {
	return custom((value: string) => {
		if (typeof value !== "string") throw new Error("Prompt string renderer requires a string");
		return value;
	});
}

type ArrayValueRenderer<T, Output> = Renderer<T, Output> | ((value: T, index: number) => Output);

function identityArray<T>(
	empty = "(none)",
	separator = "\n",
): Renderer<readonly T[], readonly T[]> {
	const project = (values: readonly T[]): readonly T[] => {
		if (!Array.isArray(values)) throw new Error("Prompt array renderer requires an array");
		return values;
	};
	return {
		empty,
		render: (values) => {
			const projected = project(values);
			if (projected.length === 0) return empty;
			return projected.join(separator);
		},
		value: project,
	};
}

function mappedArray<T, Output>(
	renderer: ArrayValueRenderer<T, Output>,
	empty: string,
	separator: string,
): Renderer<readonly T[], readonly Output[]> {
	const projectValue = (value: T, index: number): Output => {
		if (typeof renderer === "function") return renderer(value, index);
		return renderer.value(value);
	};
	const project = (values: readonly T[]): readonly Output[] => {
		if (!Array.isArray(values)) throw new Error("Prompt array renderer requires an array");
		return values.map((value, index) => projectValue(value, index));
	};
	return {
		empty,
		render: (values) => {
			const projected = project(values);
			if (projected.length === 0) return empty;
			if (typeof renderer === "function") return projected.join(separator);
			return values.map((value) => renderer.render(value)).join(separator);
		},
		value: project,
	};
}

function array<T>(
	renderer?: undefined,
	empty?: string,
	separator?: string,
): Renderer<readonly T[], readonly T[]>;
function array<T, Output>(
	renderer: ArrayValueRenderer<T, Output>,
	empty?: string,
	separator?: string,
): Renderer<readonly T[], readonly Output[]>;
/**
 * A sequence of typed values: each projected (or as is), joined, with an explicit text for
 * the empty list.
 */
function array<T, Output>(
	renderer?: ArrayValueRenderer<T, Output>,
	empty = "(none)",
	separator = "\n",
): Renderer<readonly T[], readonly T[]> | Renderer<readonly T[], readonly Output[]> {
	if (renderer === undefined) return identityArray<T>(empty, separator);
	return mappedArray(renderer, empty, separator);
}

/**
 * A present, non-empty string, or an explicit fallback: for a value that is missing (null, as
 * the database and parsed payloads give it, or undefined) or empty.
 */
function optionalString(fallback: string): Renderer<string | null | undefined> {
	return custom((value: string | null | undefined) => {
		if (value === null || value === undefined || value.length === 0) return fallback;
		return value;
	});
}

/** A finite number, without changing its representation. */
function number(): Renderer<number> {
	return custom((value: number) => {
		if (!Number.isFinite(value)) throw new Error("Prompt number renderer requires a finite number");
		return String(value);
	});
}

/** One of two explicit strings. */
function boolean(whenTrue: string, whenFalse: string): Renderer<boolean> {
	return custom((value: boolean) => {
		if (typeof value !== "boolean") throw new Error("Prompt boolean renderer requires a boolean");
		if (value) return whenTrue;
		return whenFalse;
	});
}

/** At most the final `limit` values of a list. */
function last<T>(limit: number): Renderer<readonly T[], readonly T[]> {
	return custom((values: readonly T[]) => {
		if (!Array.isArray(values)) throw new Error("Prompt last renderer requires an array");
		return values.slice(-limit);
	});
}

/** Indented JSON. */
function json<T>(): Renderer<T> {
	const serialize = (value: T): string => {
		const serialized = JSON.stringify(value, null, 2);
		if (serialized === undefined)
			throw new Error("Prompt JSON renderer cannot serialize this value");
		return serialized;
	};
	return { render: serialize, value: serialize };
}

/** Two renderers composed left to right; an empty list keeps the first one's fallback. */
function pipe<Input, Intermediate, Output>(
	first: Renderer<Input, Intermediate>,
	second: Renderer<Intermediate, Output>,
): Renderer<Input, Output> {
	return {
		empty: first.empty,
		render: (value) => {
			const intermediate = first.value(value);
			if (Array.isArray(intermediate) && intermediate.length === 0)
				return first.empty ?? second.render(intermediate);
			return second.render(intermediate);
		},
		value: (value) => second.value(first.value(value)),
	};
}

/** The built-in renderers; custom ones use the same shape. */
export const render = {
	array,
	boolean,
	custom,
	json,
	last,
	number,
	optionalString,
	pipe,
	string,
};
