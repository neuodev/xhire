import { dedent } from "@/prompt/dedent";
import { type Renderer, render } from "@/prompt/render";

/**
 * Declarative, typed prompts. A `section` is a body of static text under a Markdown heading,
 * with a renderer for each placeholder; `prompt` composes sections, and its input type is the
 * intersection of theirs; `variant` picks one section by a discriminator; `section.when` renders
 * one only when its values call for it. A section's text refers to another section of its prompt
 * by that section's id, "as @coding says", which reads as its heading, "as # Coding says".
 * Declarations fail early: a placeholder without a renderer, a renderer without a placeholder, an
 * invalid title, two sections sharing a placeholder with different renderers, or a reference to
 * an id no section of the prompt has.
 *
 * Markdown headings follow LiveKit's prompting guide for voice agents: `# Output rules`,
 * `# Tools`, ..., opening with an untitled "You are..." identity (a section with no title).
 */

/** A renderer per placeholder; the input type they make (shared with clef/builder.ts). */
export type Variables = Record<string, Renderer<unknown, unknown>>;
export type Inputs<V extends Variables | undefined> = V extends Variables
	? { [K in keyof V]: V[K] extends Renderer<infer T, unknown> ? T : never }
	: Record<never, never>;
export type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (
	value: infer I,
) => void
	? I
	: never;
type ComposedInputs<S extends readonly PromptTemplate<object>[]> = UnionToIntersection<
	S[number] extends infer T ? (T extends PromptTemplate<infer I> ? I : never) : never
> &
	object;

/** One compiled section; its input type is inferred from its renderers. */
export type PromptTemplate<I extends object> = {
	/** The section's heading; null for untitled text, such as the opening identity. */
	readonly title: string | null;
	/** The id questions refer to it by, as @id; null for a section nothing refers to. */
	readonly id: string | null;
	/** Its heading as rendered, "# Their commits", for a section with an id; null otherwise. */
	readonly heading: string | null;
	readonly variables: ReadonlyMap<string, Renderer<unknown, unknown>>;
	render(values: I): string;
	/**
	 * The same section with each @id in its own text read as that section's heading, as `prompt`
	 * composes it: "as @coding says" → "as # Coding says". Values are never read for references.
	 */
	within(headings: Headings): PromptTemplate<I>;
};

/** A prompt's sections' headings, by their ids: commits → "# Their commits". */
export type Headings = ReadonlyMap<string, string>;

/**
 * A section is also a renderer of its values, so a list of them renders as sub-sections:
 * render.array(repository, "(none)", "\n\n") renders one `## Repository {n}` per item.
 */
export type Section<I extends object> = PromptTemplate<I> & Renderer<I>;

/** A composed prompt, requiring the inputs of every section. */
export type Prompt<I extends object> = {
	render(...args: keyof I extends never ? [] : [values: I]): string;
	/** Its sections' headings by id, which questions refer to (clef/builder.ts, `about`). */
	readonly headings: Headings;
};

type SectionDefinition<V extends Variables | undefined> = {
	/**
	 * The id questions refer to the section by, as @id, so a question names the section as its
	 * heading reads, and a title changed changes both: lower kebab-case, "their-commits". The
	 * title of a section with an id holds no placeholder, so its heading reads the same every
	 * time.
	 */
	id?: string;
	/** The heading, which may hold placeholders: "Repository {n}: {name}". */
	title?: string;
	/** The heading's level: 1 for `#`, the default; 2 for a sub-section's `##`; up to 6. */
	level?: number;
	body: string;
	variables?: V;
};

type TemplateInput<T> = T extends PromptTemplate<infer I> ? I : never;
type VariantValue<D extends string, C extends Record<string, PromptTemplate<object>>> = {
	[K in keyof C & string]: TemplateInput<C[K]> & Record<D, K>;
}[keyof C & string];
type VariantInput<
	N extends string,
	D extends string,
	C extends Record<string, PromptTemplate<object>>,
> = { [K in N]: VariantValue<D, C> };
type VariantDefinition<
	N extends string,
	D extends string,
	C extends Record<string, PromptTemplate<object>>,
> = {
	variable: N;
	discriminator: D;
	cases: C;
};

const PLACEHOLDER = /\{([A-Za-z_]\w*)\}/gu;
/** One line that neither starts a heading itself nor has outer whitespace. */
const TITLE = /^[^\s#](?:[^\n]*\S)?$/u;
/** A section's id, as questions refer to it: lower kebab-case. */
export const SECTION_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;

/**
 * A reference in a section's text to another section of its prompt, by its id: "as @coding says".
 * Never right after a letter, digit or dot, so an address's "@xhire" is no reference.
 */
const REFERENCE = new RegExp(`(?<![\\w.])@(${SECTION_ID.source.slice(1, -1)})`, "gu");

/**
 * The text with each @id read as its section's heading, as Clef's questions read them
 * (clef/builder.ts); an id no section of the prompt has throws, as the prompt is composed:
 *   "as @coding says", { coding: "# Coding" } → "as # Coding says"
 *   "write to team@xhire.com"                 → unchanged: no reference
 */
function resolveReferences(text: string, headings: Headings): string {
	return text.replace(REFERENCE, (_, id: string) => {
		const heading = headings.get(id);
		if (heading === undefined)
			throw new Error(`Prompt refers to @${id}, the id of none of its sections`);
		return heading;
	});
}

/** Every placeholder name, in source order, repetitions included. */
function placeholderNames(source: string): string[] {
	return Array.from(source.matchAll(PLACEHOLDER), ([, name]) => name);
}

/** Placeholders and declared renderers must match exactly. */
function validateDefinition(source: string, variables: ReadonlyMap<string, unknown>): void {
	const placeholders = new Set(placeholderNames(source));
	for (const name of placeholders)
		if (!variables.has(name)) throw new Error(`Prompt placeholder {${name}} has no renderer`);
	for (const name of variables.keys())
		if (!placeholders.has(name)) throw new Error(`Prompt renderer ${name} has no placeholder`);
}

/** Fills a validated source with explicitly rendered values. */
function renderSource(
	source: string,
	variables: ReadonlyMap<string, Renderer<unknown, unknown>>,
	values: object,
): string {
	return source.replace(PLACEHOLDER, (_, name: string) => {
		// Declaration already matched every placeholder to a renderer, so only the value can
		// be missing here.
		const renderer = variables.get(name);
		if (renderer === undefined || !Object.hasOwn(values, name))
			throw new Error(`Prompt value ${name} is missing`);
		return renderer.render(Reflect.get(values, name));
	});
}

/** A static section declares no variables; both shapes become one map. */
function normalizeVariables(variables?: Variables): Map<string, Renderer<unknown, unknown>> {
	if (variables === undefined) return new Map();
	return new Map(Object.entries(variables));
}

/** The deepest heading Markdown has: ######. */
const MAX_LEVEL = 6;

/** The section's text, under its heading of `level` when it has one. */
function renderTitled(title: string | null, level: number, body: string): string {
	if (title === null) return body;
	return `${"#".repeat(level)} ${title}\n\n${body}`;
}

/**
 * Declares one prompt section, titled or not, at a heading level. Its title fills its
 * placeholders from the same values as its body.
 *
 *   section({ level: 2, title: "Repository {n}", body: "Name: {name}", variables })
 *     .render({ n: 1, name: "ledger" })   →   ## Repository 1\n\nName: ledger
 */
export function section<const V extends Variables | undefined = undefined>(
	definition: SectionDefinition<V>,
): Section<Inputs<V>> {
	const title = definition.title ?? null;
	if (title !== null && !TITLE.test(title)) throw new Error(`Prompt title ${title} is invalid`);
	const level = definition.level ?? 1;
	if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL)
		throw new Error(`Prompt heading level ${level} is not 1 to ${MAX_LEVEL}`);
	const id = definition.id ?? null;
	const heading = referable(id, title, level);
	const source = dedent(definition.body);
	const variables = normalizeVariables(definition.variables);
	validateDefinition(title === null ? source : `${title}\n${source}`, variables);
	const fill = (values: Inputs<V>) => {
		const rendered = title === null ? null : renderSource(title, variables, values);
		return renderTitled(rendered, level, renderSource(source, variables, values));
	};
	const declared: Section<Inputs<V>> = {
		title,
		id,
		heading,
		variables,
		render: fill,
		value: fill,
		within: (headings) => {
			const resolved = resolveReferences(source, headings);
			if (resolved === source) return declared;
			return section({ ...definition, body: resolved });
		},
	};
	return declared;
}

/**
 * The heading of a section with an id, as questions refer to it: "# Their commits"; null for a
 * section with none. An id needs a title without placeholders, so the heading reads the same in
 * every rendering.
 */
function referable(id: string | null, title: string | null, level: number): string | null {
	if (id === null) return null;
	if (!SECTION_ID.test(id)) throw new Error(`Prompt section id ${id} is not kebab-case`);
	if (title === null) throw new Error(`Prompt section ${id} has an id but no title`);
	if (placeholderNames(title).length > 0)
		throw new Error(`Prompt section ${id} has an id, so its title takes no placeholder`);
	return `${"#".repeat(level)} ${title}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The title every case of a variant shares. */
function variantTitle(cases: Record<string, PromptTemplate<object>>): string | null {
	const templates = Object.values(cases);
	const first = templates.at(0);
	if (first === undefined) throw new Error("Prompt variant requires a case");
	if (templates.some((template) => template.title !== first.title))
		throw new Error("Prompt variant cases must use the same title");
	return first.title;
}

/**
 * Selects one section by a raw value's string discriminator; the selected case renders the
 * narrowed value directly.
 */
export function variant<
	const N extends string,
	const D extends string,
	const C extends Record<string, PromptTemplate<object>>,
>(definition: VariantDefinition<N, D, C>): PromptTemplate<VariantInput<N, D, C>> {
	// Registers the variable for composition checks only; the selected case renders the value.
	const selector: Renderer<unknown, unknown> = render.string();
	return selectCase(
		{ variable: definition.variable, discriminator: definition.discriminator, selector },
		definition.cases,
	);
}

/**
 * The variant over `cases`: their title, and each value rendered by the case its discriminator
 * names. Read within a prompt's headings, it is the same variant over each case read within them,
 * under the same selector, so composition checks still match it.
 */
function selectCase<I extends object>(
	select: { variable: string; discriminator: string; selector: Renderer<unknown, unknown> },
	cases: Record<string, PromptTemplate<object>>,
): PromptTemplate<I> {
	return {
		title: variantTitle(cases),
		id: null,
		heading: null,
		variables: new Map([[select.variable, select.selector]]),
		within: (headings) =>
			selectCase(
				select,
				Object.fromEntries(
					Object.entries(cases).map(([key, template]) => [key, template.within(headings)]),
				),
			),
		render(values) {
			const value = Reflect.get(values, select.variable);
			if (!isRecord(value)) throw new Error(`Prompt variant ${select.variable} requires an object`);
			const discriminator = value[select.discriminator];
			if (typeof discriminator !== "string")
				throw new Error(
					`Prompt variant ${select.variable} requires string discriminator ${select.discriminator}`,
				);
			const selected = cases[discriminator];
			if (selected === undefined)
				throw new Error(`Prompt variant ${select.variable} has no case ${discriminator}`);
			return selected.render(value);
		},
	};
}

/**
 * Renders the section only when `included` holds for the values, as `when` asks a question of
 * Clef's only when it is called for (clef/builder.ts); left out, `prompt` leaves no gap for it:
 *   prompt(identity, section.when(({ live }) => live, delegation)).render({ live: false })
 *     → identity's text alone
 */
function whenIncluded<P extends object, I extends object>(
	included: (values: P) => boolean,
	template: PromptTemplate<I>,
): PromptTemplate<P & I> {
	return {
		...template,
		within: (headings) => whenIncluded(included, template.within(headings)),
		render(values) {
			if (!included(values)) return LEFT_OUT;
			return template.render(values);
		},
	};
}

/** What a section left out renders as: nothing, which `prompt` drops. */
const LEFT_OUT = "";

section.when = whenIncluded;

/** A placeholder shared by several sections must use the same renderer instance in each. */
function validateComposition(sections: readonly PromptTemplate<object>[]): void {
	const declared = new Map<string, Renderer<unknown, unknown>>();
	for (const section of sections)
		for (const [name, renderer] of section.variables) {
			const existing = declared.get(name);
			if (existing !== undefined && existing !== renderer)
				throw new Error(`Prompt renderer ${name} conflicts across sections`);
			declared.set(name, renderer);
		}
}

/** Composes sections in order, separated by one blank line, leaving out what `section.when` left out. */
export function prompt<const S extends readonly PromptTemplate<object>[]>(
	...sections: S
): Prompt<ComposedInputs<S>> {
	validateComposition(sections);
	const ids = headings(sections);
	/** Each section with its @id references read as headings, once, so a wrong id throws here. */
	const resolved = sections.map((section) => section.within(ids));
	return {
		render: (...args) => {
			const values = args.at(0) ?? {};
			return resolved
				.map((section) => section.render(values))
				.filter((text) => text !== LEFT_OUT)
				.join("\n\n");
		},
		headings: ids,
	};
}

/** The headings of the sections with an id, by id; two sections of one id throw. */
function headings(sections: readonly PromptTemplate<object>[]): Headings {
	const all = new Map<string, string>();
	for (const { id, heading } of sections) {
		if (id === null || heading === null) continue;
		if (all.has(id)) throw new Error(`Two prompt sections have the id ${id}`);
		all.set(id, heading);
	}
	return all;
}
