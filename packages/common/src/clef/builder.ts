import { z } from "zod";

import type { Inputs, UnionToIntersection, Variables } from "@/prompt/builder";
import { type Headings, SECTION_ID } from "@/prompt/builder";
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
 * Instructions refer to a section of the text Clef reads as @id, its id in the prompt
 * (prompt/builder.ts, `section`), and `about(prompt)` ties the questions to that prompt: each
 * @id reads as the section's heading, so the two never drift apart.
 *
 *   section({ id: "job", title: "Job", … })
 *   choice({ instructions: "How close is it to the job (@job)?", … })
 *   questions(relevance).about(prompt(jobSection, …)).render(…)
 *     → "How close is it to the job (# Job)?"
 *
 * Declarations fail early: a placeholder without a renderer, a renderer without a placeholder,
 * fewer than 2 options, or a reference to an id no section of the prompt has. Rendering fails
 * on an id Clef refuses, two questions with one id, more than Clef's 64 a request, or a
 * reference in questions tied to no prompt.
 */

/**
 * A question as Clef takes it: pick one of the options, each described in words. The names
 * are ours; Clef answers with a probability for each.
 */
export const ClefQuestionSchema = z.strictObject({
	/** The only kind Clef takes. */
	type: z.literal("choice"),
	/** What it asks. */
	instructions: z.string(),
	/** What each option means, by its name. */
	criteria: z.record(z.string(), z.string()),
});

/** See ClefQuestionSchema. */
export type ClefQuestion = z.infer<typeof ClefQuestionSchema>;

/** Questions by id, one Clef request's worth, as kept beside the text Clef read (questions.json). */
export const ClefQuestionsSchema = z.record(z.string(), ClefQuestionSchema);

/** See ClefQuestionsSchema. */
export type ClefQuestions = z.infer<typeof ClefQuestionsSchema>;

/**
 * Zero or more questions, made from typed values: every block below is one. `headings` fill
 * the @id references; `references` lists them, for `about` to check.
 */
export type QuestionTemplate<I extends object> = {
	render(values: I, headings: Headings): [string, ClefQuestion][];
	readonly references: readonly string[];
};

/** The composed questions of one request. */
export type Questionnaire<I extends object> = {
	render(...args: keyof I extends never ? [] : [values: I]): ClefQuestions;
	/**
	 * These questions, about the text `prompt` renders: their @id references read as its
	 * sections' headings. A reference to an id none of its sections has throws, here.
	 */
	about(prompt: { readonly headings: Headings }): Questionnaire<I>;
};

type ComposedInputs<S extends readonly QuestionTemplate<object>[]> = UnionToIntersection<
	S[number] extends infer T ? (T extends QuestionTemplate<infer I> ? I : never) : never
> &
	object;

/** A {placeholder} in a question's id or instructions. */
const PLACEHOLDER = /\{([A-Za-z_]\w*)\}/gu;

/** An id Clef takes: letters, digits, "_", "." and "-", up to 100 characters. */
const ID = /^[A-Za-z0-9_.-]{1,100}$/u;

/** A reference in instructions to a section of the prompt: @their-commits. */
const REFERENCE = new RegExp(`@(${SECTION_ID.source.slice(1, -1)})`, "gu");

/** The ids of the sections the instructions refer to, once each. */
function referencesIn(instructions: string): string[] {
	return [...new Set(Array.from(instructions.matchAll(REFERENCE), ([, section]) => section))];
}

/** The instructions with each @id read as its section's heading: "(@job)" → "(# Job)". */
function resolve(id: string, instructions: string, headings: Headings): string {
	return instructions.replace(REFERENCE, (_, section: string) => {
		const heading = headings.get(section);
		if (heading === undefined)
			throw new Error(
				`Question ${id} refers to @${section}, the id of no section of its prompt: tie the questions to their prompt with about(prompt)`,
			);
		return heading;
	});
}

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
		// References are read before the placeholders are filled, so a value never reads as one.
		render: (values, headings) => {
			const rendered = fill(id, variables, values);
			if (!ID.test(rendered)) throw new Error(`Question id ${rendered} is not one Clef takes`);
			const question: ClefQuestion = {
				type: "choice",
				instructions: fill(resolve(id, instructions, headings), variables, values),
				criteria: { ...options },
			};
			return [[rendered, question]];
		},
		references: referencesIn(instructions),
	};
}

/** Asks the question only when `asked` holds for the values: none otherwise. */
export function when<P extends object, I extends object>(
	asked: (values: P) => boolean,
	template: QuestionTemplate<I>,
): QuestionTemplate<P & I> {
	return {
		render: (values, headings) => (asked(values) ? template.render(values, headings) : []),
		references: template.references,
	};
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
		render: (values, headings) =>
			values[key].flatMap((item, i) => template.render({ n: i + 1, item }, headings)),
		references: template.references,
	};
}

/** Composes questions into one request's worth, about no prompt until `about` ties them. */
export function questions<const S extends readonly QuestionTemplate<object>[]>(
	...templates: S
): Questionnaire<ComposedInputs<S>> {
	return questionnaire(templates, new Map());
}

/** The questions, their references read as `headings`. */
function questionnaire<I extends object>(
	templates: readonly QuestionTemplate<object>[],
	headings: Headings,
): Questionnaire<I> {
	return {
		render: (...args) => {
			const values = args.at(0) ?? {};
			const entries = templates.flatMap((template) => template.render(values, headings));
			const ids = new Set<string>();
			for (const [id] of entries) {
				if (ids.has(id)) throw new Error(`Two questions share the id ${id}`);
				ids.add(id);
			}
			if (entries.length > MAX_QUESTIONS)
				throw new Error(`Clef takes ${MAX_QUESTIONS} questions a request, not ${entries.length}`);
			return Object.fromEntries(entries);
		},
		about: (prompt) => {
			const missing = templates
				.flatMap(({ references }) => references)
				.filter((section) => !prompt.headings.has(section));
			if (missing.length > 0)
				throw new Error(
					`Questions refer to ${missing.map((section) => `@${section}`).join(", ")}, the id of no section of the prompt`,
				);
			return questionnaire(templates, prompt.headings);
		},
	};
}
