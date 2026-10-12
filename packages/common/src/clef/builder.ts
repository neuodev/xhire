import type { Inputs, UnionToIntersection, Variables } from "@/prompt/builder";
import type { Renderer } from "@/prompt/render";

/**
 * Declarative, typed questions for Clef, Cloudflare's decision model, in the image of our
 * prompts (prompt/builder.ts). `choice` declares one question, whose id and instructions may
 * hold {placeholders}, each with a renderer; `when` asks a question only when its values call
 * for it; `each` asks one once per item of a list the values hold; `questions` composes them,
 * and its input type is the intersection of theirs.
 *
 *   const relevance = choice({
 *     id: "relevance",
 *     instructions: "How close is the experience to {role}?",
 *     variables: { role: render.string() },
 *     options: { unrelated: "Nothing close.", "same-role": "This role." },
 *   });
 *   questions(when(hasExperience, relevance)).render({ role: "Backend Engineer", profile })
 *     → { relevance: { type: "choice", instructions: "How close is the experience to Backend
 *         Engineer?", criteria: { unrelated: "Nothing close.", "same-role": "This role." } } }
 *
 * Declarations fail early: a placeholder without a renderer, a renderer without a placeholder,
 * or fewer than 2 options. Rendering fails on an id Clef refuses, two questions with one id,
 * or more than Clef's 64 a request.
 */

/**
 * A question as Clef takes it: pick one of the options, each described in words. The names
 * are ours; Clef answers with a probability for each.
 */
export type ClefQuestion = {
	type: "choice";
	instructions: string;
	criteria: Record<string, string>;
};

/** Questions by id, one Clef request's worth. */
export type ClefQuestions = Record<string, ClefQuestion>;

/** Zero or more questions, made from typed values: every block below is one. */
export type QuestionTemplate<I extends object> = {
	render(values: I): [string, ClefQuestion][];
};

/** The composed questions of one request. */
export type Questionnaire<I extends object> = {
	render(...args: keyof I extends never ? [] : [values: I]): ClefQuestions;
};

type ComposedInputs<S extends readonly QuestionTemplate<object>[]> = UnionToIntersection<
	S[number] extends infer T ? (T extends QuestionTemplate<infer I> ? I : never) : never
> &
	object;

/** A {placeholder} in a question's id or instructions. */
const PLACEHOLDER = /\{([A-Za-z_]\w*)\}/gu;

/** An id Clef takes: letters, digits, "_", "." and "-", up to 100 characters. */
const ID = /^[A-Za-z0-9_.-]{1,100}$/u;

/** The fewest options Clef takes in a choice question. */
const MIN_OPTIONS = 2;

/** The most options Clef takes in a choice question. */
const MAX_OPTIONS = 255;

/** The most questions Clef takes in one request. */
const MAX_QUESTIONS = 64;

/** Every placeholder in the texts, once each. */
function placeholders(...sources: string[]): Set<string> {
	return new Set(
		sources.flatMap((source) => Array.from(source.matchAll(PLACEHOLDER), ([, name]) => name)),
	);
}

/** Fills a text's placeholders with their rendered values. */
function fill(
	source: string,
	variables: ReadonlyMap<string, Renderer<unknown, unknown>>,
	values: object,
): string {
	return source.replace(PLACEHOLDER, (_, name: string) => {
		// Declaration matched every placeholder to a renderer, so only the value can be missing.
		const renderer = variables.get(name);
		if (renderer === undefined || !Object.hasOwn(values, name))
			throw new Error(`Question value ${name} is missing`);
		return renderer.render(Reflect.get(values, name));
	});
}

/** A question with no placeholders declares no variables; both shapes become one map. */
function rendererMap(variables?: Variables): Map<string, Renderer<unknown, unknown>> {
	if (variables === undefined) return new Map();
	return new Map(Object.entries(variables));
}

/** Declares one choice question. */
export function choice<const V extends Variables | undefined = undefined>(definition: {
	id: string;
	instructions: string;
	variables?: V;
	options: Record<string, string>;
}): QuestionTemplate<Inputs<V>> {
	const { id, instructions, options } = definition;
	const variables = rendererMap(definition.variables);
	const used = placeholders(id, instructions);
	for (const name of used)
		if (!variables.has(name)) throw new Error(`Question placeholder {${name}} has no renderer`);
	for (const name of variables.keys())
		if (!used.has(name)) throw new Error(`Question renderer ${name} has no placeholder`);
	const count = Object.keys(options).length;
	if (count < MIN_OPTIONS || count > MAX_OPTIONS)
		throw new Error(`Question ${id} needs ${MIN_OPTIONS} to ${MAX_OPTIONS} options, not ${count}`);

	return {
		render: (values) => {
			const rendered = fill(id, variables, values);
			if (!ID.test(rendered)) throw new Error(`Question id ${rendered} is not one Clef takes`);
			const question: ClefQuestion = {
				type: "choice",
				instructions: fill(instructions, variables, values),
				criteria: { ...options },
			};
			return [[rendered, question]];
		},
	};
}

/** Asks the question only when `asked` holds for the values: none otherwise. */
export function when<P extends object, I extends object>(
	asked: (values: P) => boolean,
	template: QuestionTemplate<I>,
): QuestionTemplate<P & I> {
	return { render: (values) => (asked(values) ? template.render(values) : []) };
}

/**
 * Asks the question once per item of the list the values hold under `key`, with the item and
 * its number, counted from 1: each("recommendations", relationship) asks relationship with
 * { n: 1, item: … }, { n: 2, item: … }, ….
 */
export function each<const K extends string, T>(
	key: K,
	template: QuestionTemplate<{ n: number; item: T }>,
): QuestionTemplate<Record<K, readonly T[]>> {
	return {
		render: (values) => values[key].flatMap((item, i) => template.render({ n: i + 1, item })),
	};
}

/** Composes questions into one request's worth. */
export function questions<const S extends readonly QuestionTemplate<object>[]>(
	...templates: S
): Questionnaire<ComposedInputs<S>> {
	return {
		render: (...args) => {
			const values = args.at(0) ?? {};
			const entries = templates.flatMap((template) => template.render(values));
			const ids = new Set<string>();
			for (const [id] of entries) {
				if (ids.has(id)) throw new Error(`Two questions share the id ${id}`);
				ids.add(id);
			}
			if (entries.length > MAX_QUESTIONS)
				throw new Error(`Clef takes ${MAX_QUESTIONS} questions a request, not ${entries.length}`);
			return Object.fromEntries(entries);
		},
	};
}
