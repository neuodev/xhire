/**
 * A declarative, typed builder for GraphQL queries, in the image of Kysely. As Kysely is typed
 * by a `Database` interface, the builder is typed by a schema the caller declares: its object
 * types by name, each with its fields, a field that takes arguments wrapped in `Arguments`.
 * TypeScript then checks every field name, argument and enum value, infers the query's
 * variables and the type of its answer, and a query is built one step at a time, each step
 * returning a new builder and leaving the one it was called on as it was.
 *
 *   type Schema = {
 *     Query: { __typename: "Query"; user: Arguments<{ login: string }, User | null> };
 *     User: User;
 *   };
 *   type User = { __typename: "User"; login: string; name: string | null };
 *
 *   const schema = gql.schema<Schema>();
 *   const profile = schema
 *     .query("Profile")
 *     .variable("login", "String!")
 *     .field("user", (user) => user.args({ login: gql.variable("login") }).select("login", "name"));
 *
 *   profile.print() →
 *     query Profile($login: String!) {
 *       user(login: $login) {
 *         login
 *         name
 *       }
 *     }
 *   VariablesOf<typeof profile> → { login: string }
 *   ResultOf<typeof profile>    → { user: { login: string; name: string | null } | null }
 *
 * `field` selects a field with what it selects in turn, `as` aliases it, `args` gives it its
 * arguments (all at once: a field missing a required one does not compile), `on` selects
 * only for one type of a union or interface (`... on Blob { text }`), and `include` adds a
 * fragment built once with `schema.fragment(type)`, for a part used in several places.
 *
 * What types cannot see is checked when building: a name GraphQL does not take, two fields
 * answering under one key, or a variable declared twice; and when printing, a variable used
 * but not declared or declared but not used, or a query selecting nothing. The schema is the
 * caller's declaration: a field declared wrongly compiles, and the server refuses the query.
 */

/** A GraphQL name: of an operation, a field, an alias, an argument, a variable, a type. */
const NAME = /^[_A-Za-z][_0-9A-Za-z]*$/u;

/** A variable's type: a named type or a list of one, either non-null: String!, [ID!]!. */
const TYPE = /^(?:[_A-Za-z][_0-9A-Za-z]*|\[[_A-Za-z][_0-9A-Za-z]*!?\])!?$/u;

/** Names GraphQL reads as literals, so no enum value takes them. */
const LITERALS = new Set(["true", "false", "null"]);

/** One level of the printed query. */
const INDENT = "\t";

/** The name, checked against GraphQL's rule; `what` names it in the error. */
function named(name: string, what: string): string {
	if (!NAME.test(name)) throw new Error(`GraphQL takes no ${what} named ${JSON.stringify(name)}`);
	return name;
}

/** One of the query's variables, as an argument's value: printed $login. */
class Variable {
	constructor(readonly name: string) {
		named(name, "variable");
	}
}

/** An enum value, as an argument's value: printed bare, OWNER, never "OWNER". */
class EnumValue<V extends string> {
	constructor(readonly value: V) {
		named(value, "enum value");
		if (LITERALS.has(value)) throw new Error(`GraphQL takes no enum value named ${value}`);
	}
}

declare const ARGUMENTS: unique symbol;
declare const RETURNS: unique symbol;

/**
 * A field that takes arguments, as a schema declares it: the arguments' types, then the
 * field's. repositories(first: Int, privacy: RepositoryPrivacy): RepositoryConnection! is
 *   repositories: Arguments<{ first?: number; privacy?: Enum<"PRIVATE" | "PUBLIC"> }, RepositoryConnection>
 */
export type Arguments<A extends object, T> = { readonly [ARGUMENTS]: A; readonly [RETURNS]: T };

/**
 * An enum's values, as a schema declares them: Enum<"OPEN" | "CLOSED">. An argument takes one
 * as gql.enum("OPEN"); an answer holds it as its name, "OPEN".
 */
export type Enum<V extends string> = EnumValue<V>;

/** An object type of a schema, named by its __typename. */
type Typed = { readonly __typename: string };

/**
 * A schema: its object types by name, Query among them, and, under Scalars, its custom
 * scalars with the type each is sent as, which a query's variables may be:
 *   Scalars: { DateTime: string; GitTimestamp: string }
 */
export type GraphqlSchema = {
	readonly Query: Typed;
	readonly Scalars?: Readonly<Record<string, unknown>>;
};

/** A schema's custom scalars; none when it declares none. */
type ScalarsOf<S> = S extends { readonly Scalars: infer C } ? C : Empty;

/** Nothing selected yet. */
type Empty = Record<never, never>;

/** A field's own type, without its arguments. */
type FieldType<X> = X extends Arguments<object, infer T> ? T : X;

/** The arguments a field takes; never for none. */
type FieldArgs<X> = X extends Arguments<infer A, unknown> ? A : never;

/** The type a field's value is made of, without null or lists: [Repository] is Repository. */
type Unwrap<X> = X extends readonly (infer E)[] ? Unwrap<E> : Exclude<X, null | undefined>;

/** A selection's result in the field's shape: (Repository | null)[] selects to (R | null)[]. */
type Wrap<X, R> = X extends null ? null : X extends readonly (infer E)[] ? Wrap<E, R>[] : R;

/** What a field without a selection answers: its scalar, or an enum value's name. */
type LeafResult<X> = X extends null
	? null
	: X extends readonly (infer E)[]
		? LeafResult<E>[]
		: X extends EnumValue<infer V>
			? V
			: X;

/** What a field answers: its selection in the field's shape, or its scalar. */
type FieldResult<X, R> = [Unwrap<X>] extends [Typed] ? Wrap<X, R> : LeafResult<X>;

/** The fields of T that `select` takes: no arguments, and nothing to select within. */
type LeafKeys<T> = {
	[P in keyof T & string]: T[P] extends Arguments<object, unknown>
		? never
		: [Unwrap<T[P]>] extends [Typed]
			? never
			: P;
}[keyof T & string];

/** The type names a union or interface can be: "Blob" | "Tree" for a GitObject. */
type Typename<T> = T extends Typed ? T["__typename"] : never;

/** The member of a union named N. */
type Narrowed<T, N> = Extract<T, { readonly __typename: N }>;

/**
 * What an inline fragment adds: its selection, when T can only be its type; otherwise its
 * selection or nothing, for a value of another type.
 */
type FragmentResult<T, N, R> = [T] extends [Narrowed<T, N>] ? R : R | Empty;

/**
 * A value an argument takes: of its type, or a variable, at any depth, so an input object's
 * field may be one too: author: { id: $author }.
 */
type Input<X> =
	| Variable
	| (X extends EnumValue<string>
			? X
			: X extends readonly (infer E)[]
				? Input<E>[]
				: X extends object
					? { [P in keyof X]: Input<X[P]> }
					: X);

/** A field's arguments, each of its type or a variable. */
type ArgsInput<G> = { [P in keyof G]: Input<G[P]> };

/** Whether a field's arguments include a required one. */
type RequiresArgs<G> = [G] extends [never] ? false : Empty extends G ? false : true;

/**
 * The types a query's variables may be: GraphQL's built-in scalars and the schema's custom
 * ones (C, its Scalars), and lists of them, each nullable or not.
 */
type Scalar<C> = "String" | "Int" | "Float" | "Boolean" | "ID" | (keyof C & string);
type NamedType<C> = Scalar<C> | `${Scalar<C>}!`;
export type VariableType<C = Empty> = NamedType<C> | `[${NamedType<C>}]` | `[${NamedType<C>}]!`;

/** A scalar's value: a custom one's as the schema declares it, a built-in one's as JSON has it. */
type ScalarValue<S, C> = S extends keyof C
	? C[S]
	: S extends "Int" | "Float"
		? number
		: S extends "Boolean"
			? boolean
			: string;

/** A variable's value, from its type: "String!" → string, "[ID!]" → string[] | null. */
type VariableValue<T, C> = T extends `[${infer Inner}]!`
	? VariableValue<Inner, C>[]
	: T extends `[${infer Inner}]`
		? VariableValue<Inner, C>[] | null
		: T extends `${infer S}!`
			? ScalarValue<S, C>
			: ScalarValue<T, C> | null;

/** Flattens an intersection into one object type, for readable errors and hovers. */
type Flat<T> = { [P in keyof T]: T[P] };

/**
 * Each of R's shapes with each of U's, flattened one by one: { a } with { b } | {} is
 * { a; b } | { a }, where Flat<R & U> would keep only the keys both shapes share. R is a union
 * once an inline fragment selected on a union.
 */
type Merge<R, U> = R extends unknown ? (U extends unknown ? Flat<R & U> : never) : never;

type Kind = "query" | "field" | "fragment";

/** A field as built: `alias: name(args) { selections }`. */
type FieldNode = {
	kind: "field";
	name: string;
	alias: string | null;
	args: Readonly<Record<string, unknown>>;
	selections: readonly SelectionNode[];
};

/** An inline fragment as built: `... on Type { selections }`. */
type FragmentNode = { kind: "fragment"; type: string; selections: readonly SelectionNode[] };

type SelectionNode = FieldNode | FragmentNode;

/** A builder's state: one shape for a query, a field and a fragment. */
type State = {
	kind: Kind;
	/** The operation's name, the field's, or the fragment's type. */
	name: string;
	alias: string | null;
	/** The field's arguments; null until given. */
	values: Readonly<Record<string, unknown>> | null;
	variables: Readonly<Record<string, string>>;
	selections: readonly SelectionNode[];
};

/** The key a field answers under: its alias, or its name. */
function key({ name, alias }: FieldNode): string {
	return alias ?? name;
}

/**
 * The selections with more; a field answering under a key another already answers under
 * throws: select("login") twice, or two `object` fields without aliases.
 */
function adding(selections: readonly SelectionNode[], nodes: readonly SelectionNode[]) {
	const all = [...selections, ...nodes];
	const keys = all.flatMap((node) => (node.kind === "field" ? [key(node)] : []));
	const repeated = keys.find((answered, index) => keys.indexOf(answered) !== index);
	if (repeated !== undefined)
		throw new Error(`Two fields answer under ${repeated}; give one an alias`);
	return all;
}

// biome-ignore lint/suspicious/noExplicitAny: matches a builder of any type, to read its parameters.
type AnyBuilder = Builder<Kind, any, any, any, any, any, any, any>;

/** The result a builder selects. */
type ResultOfBuilder<B> =
	B extends Builder<Kind, unknown, infer R, string, unknown, boolean, unknown, unknown> ? R : never;

/** The key a field builder answers under. */
type KeyOf<B> =
	B extends Builder<"field", unknown, unknown, infer A, unknown, boolean, unknown, unknown>
		? A
		: never;

/**
 * Whether a field builder was given the arguments it requires: unknown when so, which the
 * returned builder meets; an object naming them otherwise, which it does not, so it does not
 * compile.
 */
type ArgsGiven<B> =
	B extends Builder<"field", unknown, unknown, string, infer G, infer Given, unknown, unknown>
		? RequiresArgs<G> extends true
			? Given extends true
				? unknown
				: { "give the field its required arguments": G }
			: unknown
		: unknown;

/**
 * A query, a field, or a fragment, being built:
 *   K      which of the three
 *   T      the schema type it selects on
 *   R      what it selects so far, as the answer holds it
 *   A      the key a field answers under: its name, or its alias
 *   G      the arguments a field takes
 *   Given  whether a field was given them
 *   V      a query's variables
 *   C      a query's schema's custom scalars, which its variables may be
 */
export class Builder<K extends Kind, T, R, A extends string, G, Given extends boolean, V, C> {
	/** Types only: what the builder selects and takes, never read at run time. */
	declare readonly types: {
		kind: K;
		type: T;
		result: R;
		key: A;
		args: G;
		given: Given;
		variables: V;
		scalars: C;
	};

	private constructor(private readonly state: State) {}

	/** A query named `name`, selecting nothing yet, on the schema's Query type. */
	static query<T, C>(name: string): Builder<"query", T, Empty, never, never, true, Empty, C> {
		return new Builder({
			kind: "query",
			name: named(name, "operation"),
			alias: null,
			values: null,
			variables: {},
			selections: [],
		});
	}

	/** A fragment on `type`, selecting nothing yet. */
	static fragment<T>(
		type: string,
	): Builder<"fragment", T, Empty, never, never, true, Empty, Empty> {
		return new Builder({
			kind: "fragment",
			name: named(type, "type"),
			alias: null,
			values: null,
			variables: {},
			selections: [],
		});
	}

	private static field<T, A extends string, G>(
		name: A,
	): Builder<"field", T, Empty, A, G, false, Empty, Empty> {
		return new Builder({
			kind: "field",
			name: named(name, "field"),
			alias: null,
			values: null,
			variables: {},
			selections: [],
		});
	}

	/** This builder with more selections, typed by the caller. */
	private with<R2>(nodes: readonly SelectionNode[]): Builder<K, T, R2, A, G, Given, V, C> {
		return new Builder({ ...this.state, selections: adding(this.state.selections, nodes) });
	}

	/** The field as built, for its parent to hold. */
	private fieldNode(): FieldNode {
		const { name, alias, values, selections } = this.state;
		return { kind: "field", name, alias, args: values ?? {}, selections };
	}

	/**
	 * Selects fields that take no arguments and select nothing within: select("name", "url").
	 * A field that is an object, or takes arguments, is selected with `field`.
	 */
	select<const N extends LeafKeys<T>>(
		...names: N[]
	): Builder<K, T, Merge<R, { [P in N]: LeafResult<T[P & keyof T]> }>, A, G, Given, V, C> {
		return this.with(names.map((name) => Builder.field(name).fieldNode()));
	}

	/**
	 * Selects a field, built by `build`: its alias, its arguments, and what it selects within.
	 *   .field("user", (user) => user.args({ login: "galal" }).select("login"))
	 */
	field<const N extends keyof T & string, B extends AnyBuilder>(
		name: N,
		build: (
			field: Builder<
				"field",
				Unwrap<FieldType<T[N]>>,
				Empty,
				N,
				FieldArgs<T[N]>,
				false,
				Empty,
				Empty
			>,
		) => B & ArgsGiven<B>,
	): Builder<
		K,
		T,
		Merge<R, { [P in KeyOf<B>]: FieldResult<FieldType<T[N]>, ResultOfBuilder<B>> }>,
		A,
		G,
		Given,
		V,
		C
	> {
		const built: AnyBuilder = build(Builder.field(name));
		return this.with([built.fieldNode()]);
	}

	/**
	 * Selects a field several times, once per item, under the item's alias, each built by
	 * `build` from its item: for things only known when the query is built, such as files. The
	 * answer is keyed by alias, so nothing else is selected beside them: they start a selection
	 * of their own.
	 *   .fields("object", { f0: "README.md", f1: "package.json" }, (object, path) =>
	 *     object.args({ expression: `HEAD:${path}` }).on("Blob", (blob) => blob.select("text")))
	 *   → f0: object(expression: "HEAD:README.md") { … }  f1: object(…) { … }
	 */
	fields<const N extends keyof T & string, I, B extends AnyBuilder>(
		this: Builder<K, T, Empty, A, G, Given, V, C>,
		name: N,
		items: Readonly<Record<string, I>>,
		build: (
			field: Builder<
				"field",
				Unwrap<FieldType<T[N]>>,
				Empty,
				string,
				FieldArgs<T[N]>,
				false,
				Empty,
				Empty
			>,
			item: I,
		) => B & ArgsGiven<B>,
	): Builder<
		K,
		T,
		Record<string, FieldResult<FieldType<T[N]>, ResultOfBuilder<B>>>,
		A,
		G,
		Given,
		V,
		C
	> {
		const built = Object.entries(items).map(([alias, item]) => {
			const unnamed = Builder.field<Unwrap<FieldType<T[N]>>, N, FieldArgs<T[N]>>(name);
			const field: AnyBuilder = build(unnamed.as(alias), item);
			return field.fieldNode();
		});
		return this.with(built);
	}

	/**
	 * Selects fields only when the value is of `type`, one of a union's or an interface's:
	 *   .on("Blob", (blob) => blob.select("text"))   →   ... on Blob { text }
	 */
	on<const N extends Typename<T>, B extends AnyBuilder>(
		type: N,
		build: (
			fragment: Builder<"fragment", Narrowed<T, N>, Empty, never, never, true, Empty, Empty>,
		) => B,
	): Builder<K, T, Merge<R, FragmentResult<T, N, ResultOfBuilder<B>>>, A, G, Given, V, C> {
		const built: AnyBuilder = build(Builder.fragment(type));
		const node: FragmentNode = {
			kind: "fragment",
			type: built.state.name,
			selections: built.state.selections,
		};
		return this.with([node]);
	}

	/**
	 * Adds the fields of a fragment built once, on the same type, where a part is used in
	 * several places:
	 *   const readme = schema.fragment("Repository").select("name");
	 *   .field("repository", (repository) => repository.include(readme))
	 */
	include<R2>(
		fragment: Builder<"fragment", T, R2, never, never, true, Empty, Empty>,
	): Builder<K, T, Merge<R, R2>, A, G, Given, V, C> {
		return this.with(fragment.state.selections);
	}

	/** Answers under `alias`: as("upper") prints `upper: object(…)`. */
	as<const Alias extends string>(
		this: Builder<"field", T, R, A, G, Given, V, C>,
		alias: Alias,
	): Builder<"field", T, R, Alias, G, Given, V, C> {
		return new Builder({ ...this.state, alias: named(alias, "alias") });
	}

	/** Gives the field its arguments, all at once: a required one missing does not compile. */
	args(
		this: Builder<"field", T, R, A, G, false, V, C>,
		values: ArgsInput<G>,
	): Builder<"field", T, R, A, G, true, V, C> {
		for (const name of Object.keys(values)) named(name, "argument");
		return new Builder({ ...this.state, values });
	}

	/** Declares a variable of a type: variable("login", "String!"). One declared twice throws. */
	variable<const N extends string, const Type extends VariableType<C>>(
		this: Builder<"query", T, R, A, G, Given, V, C>,
		name: N,
		type: Type,
	): Builder<"query", T, R, A, G, Given, Flat<V & { [P in N]: VariableValue<Type, C> }>, C> {
		named(name, "variable");
		if (!TYPE.test(type)) throw new Error(`GraphQL takes no variable type ${type}`);
		if (Object.hasOwn(this.state.variables, name))
			throw new Error(`The variable ${name} is declared twice`);
		return new Builder({ ...this.state, variables: { ...this.state.variables, [name]: type } });
	}

	/** The query's name: "Profile". */
	get name(): string {
		return this.state.name;
	}

	/** The query as GraphQL text, checked first (see the file's overview). */
	print(this: Builder<"query", T, R, A, G, Given, V, C>): string {
		const { name, variables, selections } = this.state;
		if (selections.length === 0) throw new Error(`The query ${name} selects nothing`);
		const used = new Set(selections.flatMap(usedVariables));
		const declared = new Set(Object.keys(variables));
		for (const variable of used)
			if (!declared.has(variable))
				throw new Error(`The variable ${variable} is used but not declared`);
		for (const variable of declared)
			if (!used.has(variable)) throw new Error(`The variable ${variable} is declared but not used`);

		const list = Object.entries(variables)
			.map(([variable, type]) => `$${variable}: ${type}`)
			.join(", ");
		const head = list === "" ? name : `${name}(${list})`;
		return `query ${head} ${block(selections, 0)}`;
	}
}

/** A query of any schema. */
// biome-ignore lint/suspicious/noExplicitAny: matches a query of any type, to read its parameters.
export type AnyQuery = Builder<"query", any, any, any, any, any, any, any>;

/** The answer a query's data holds, as its selections type it. */
export type ResultOf<Q extends AnyQuery> = Q["types"]["result"];

/** The variables a query takes, as its declarations type them. */
export type VariablesOf<Q extends AnyQuery> = Q["types"]["variables"];

/** The variables a selection's arguments use, its own selections' included. */
function usedVariables(node: SelectionNode): string[] {
	const own = node.kind === "field" ? Object.values(node.args).flatMap(variablesIn) : [];
	return [...own, ...node.selections.flatMap(usedVariables)];
}

function variablesIn(value: unknown): string[] {
	if (value instanceof Variable) return [value.name];
	if (value === null || typeof value !== "object" || value instanceof EnumValue) return [];
	return Object.values(value).flatMap(variablesIn);
}

/** Selections in braces, one a line, indented one level deeper than `depth`. */
function block(selections: readonly SelectionNode[], depth: number): string {
	const lines = selections.map((node) => `${INDENT.repeat(depth + 1)}${line(node, depth + 1)}`);
	return `{\n${lines.join("\n")}\n${INDENT.repeat(depth)}}`;
}

/** One selection, from its key on: `upper: object(expression: "HEAD:README.md") { … }`. */
function line(node: SelectionNode, depth: number): string {
	if (node.kind === "fragment") return `... on ${node.type} ${block(node.selections, depth)}`;
	const alias = node.alias === null ? "" : `${node.alias}: `;
	const args = Object.entries(node.args)
		.filter(([, value]) => value !== undefined)
		.map(([name, value]) => `${name}: ${literal(value)}`);
	const call = args.length === 0 ? "" : `(${args.join(", ")})`;
	const body = node.selections.length === 0 ? "" : ` ${block(node.selections, depth)}`;
	return `${alias}${node.name}${call}${body}`;
}

/**
 * A value as GraphQL text: "HEAD:README.md", 64, true, null, $login, OWNER, [1, 2],
 * {field: PUSHED_AT, direction: DESC}. A string is escaped as JSON escapes it, which GraphQL
 * reads the same; a number that is not finite, or a value GraphQL has no literal for, throws.
 */
function literal(value: unknown): string {
	if (value instanceof Variable) return `$${value.name}`;
	if (value instanceof EnumValue) return value.value;
	if (value === null) return "null";
	if (typeof value === "string") return JSON.stringify(value);
	if (typeof value === "boolean") return String(value);
	if (typeof value === "number") {
		if (!Number.isFinite(value)) throw new Error(`GraphQL takes no number ${value}`);
		return String(value);
	}
	if (Array.isArray(value)) return `[${value.map(literal).join(", ")}]`;
	if (typeof value !== "object") throw new Error(`GraphQL has no literal for ${String(value)}`);
	const fields = Object.entries(value)
		.filter(([, item]) => item !== undefined)
		.map(([name, item]) => `${named(name, "input field")}: ${literal(item)}`);
	return `{${fields.join(", ")}}`;
}

/** Where a query starts, and the values only a builder makes. */
export const gql = {
	/**
	 * The builder for a schema, as Kysely is created for a database:
	 *   const github = gql.schema<GithubSchema>();
	 */
	schema: <S extends GraphqlSchema>() => ({
		/** A query named `name`, selecting nothing yet: github.query("Profile"). */
		query: (name: string) => Builder.query<S["Query"], ScalarsOf<S>>(name),
		/** A fragment on one of the schema's types, to include where it is used. */
		fragment: <N extends keyof S & string>(type: N) => Builder.fragment<S[N]>(type),
	}),
	/** One of the query's variables, as an argument's value: gql.variable("login") → $login. */
	variable: (name: string): Variable => new Variable(name),
	/** An enum value, as an argument's value: gql.enum("OWNER") → OWNER. */
	enum: <const V extends string>(value: V): Enum<V> => new EnumValue(value),
};
