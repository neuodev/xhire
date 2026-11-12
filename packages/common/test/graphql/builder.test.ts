import { describe, expect, expectTypeOf, it } from "vitest";

import { type Arguments, type Enum, gql, type ResultOf, type VariablesOf } from "@/graphql/builder";

/**
 * A small schema in GitHub's image: a user, their repositories, a git object that is a Blob
 * or a Tree, and a search whose items are issues or users. The type assertions are checked by
 * `pnpm typecheck`; `@ts-expect-error` marks what must not compile.
 */
type Schema = {
	Query: Query;
	User: User;
	Repository: Repository;
	Scalars: { DateTime: string; Count: number };
};

type Query = {
	__typename: "Query";
	user: Arguments<{ login: string }, User | null>;
	search: Arguments<
		{ query: string; type: Enum<"ISSUE" | "USER">; first?: number; ids?: string[] },
		SearchConnection
	>;
	viewer: User;
};

type User = {
	__typename: "User";
	login: string;
	name: string | null;
	repositories: Arguments<
		{
			first?: number;
			isFork?: boolean | null;
			orderBy?: { field: Enum<"PUSHED_AT" | "NAME">; direction: Enum<"ASC" | "DESC"> };
		},
		RepositoryConnection
	>;
};

type RepositoryConnection = {
	__typename: "RepositoryConnection";
	nodes: (Repository | null)[] | null;
};

type Repository = {
	__typename: "Repository";
	name: string;
	url: string;
	visibility: Enum<"PUBLIC" | "PRIVATE">;
	object: Arguments<{ expression?: string }, Blob | Tree | null>;
};

type Blob = { __typename: "Blob"; oid: string; text: string | null };
type Tree = { __typename: "Tree"; oid: string };

type Issue = { __typename: "Issue"; title: string };
type SearchConnection = {
	__typename: "SearchConnection";
	issueCount: number;
	nodes: (Issue | User | null)[] | null;
};

const schema = gql.schema<Schema>();

/** The query's lines, with tabs shown as two spaces, so expectations read as they print. */
function lines(text: string): string[] {
	return text.split("\n").map((line) => line.replaceAll("\t", "  "));
}

describe("gql", () => {
	it("prints a query with its variables, arguments and nested selections, and types it", () => {
		const profile = schema
			.query("Profile")
			.variable("login", "String!")
			.field("user", (user) =>
				user
					.args({ login: gql.variable("login") })
					.select("login", "name")
					.field("repositories", (repositories) =>
						repositories
							.args({
								first: 10,
								orderBy: { field: gql.enum("PUSHED_AT"), direction: gql.enum("DESC") },
							})
							.field("nodes", (nodes) => nodes.select("name", "visibility")),
					),
			);

		expect(lines(profile.print())).toEqual([
			"query Profile($login: String!) {",
			"  user(login: $login) {",
			"    login",
			"    name",
			"    repositories(first: 10, orderBy: {field: PUSHED_AT, direction: DESC}) {",
			"      nodes {",
			"        name",
			"        visibility",
			"      }",
			"    }",
			"  }",
			"}",
		]);
		expectTypeOf<VariablesOf<typeof profile>>().toEqualTypeOf<{ login: string }>();
		expectTypeOf<ResultOf<typeof profile>>().toEqualTypeOf<{
			user: {
				login: string;
				name: string | null;
				repositories: {
					nodes: ({ name: string; visibility: "PUBLIC" | "PRIVATE" } | null)[] | null;
				};
			} | null;
		}>();
	});

	it("prints aliases, inline fragments and included fragments, and types them", () => {
		const blob = schema.fragment("Repository").select("name");
		const query = schema.query("Readme").field("viewer", (viewer) =>
			viewer.field("repositories", (repositories) =>
				repositories.field("nodes", (nodes) =>
					nodes.include(blob).field("object", (object) =>
						object
							.as("upper")
							.args({ expression: "HEAD:README.md" })
							.on("Blob", (file) => file.select("text")),
					),
				),
			),
		);

		expect(lines(query.print())).toEqual([
			"query Readme {",
			"  viewer {",
			"    repositories {",
			"      nodes {",
			"        name",
			'        upper: object(expression: "HEAD:README.md") {',
			"          ... on Blob {",
			"            text",
			"          }",
			"        }",
			"      }",
			"    }",
			"  }",
			"}",
		]);
		type Node = NonNullable<
			NonNullable<ResultOf<typeof query>["viewer"]["repositories"]["nodes"]>[number]
		>;
		expectTypeOf<Node["name"]>().toEqualTypeOf<string>();
		// A Blob answers its text; a Tree, the object's other type, answers nothing.
		expectTypeOf<Node["upper"]>().toEqualTypeOf<
			{ text: string | null } | Record<never, never> | null
		>();
	});

	it("keeps each shape of a union's answer through the selections after it", () => {
		const query = schema
			.query("Object")
			.field("viewer", (viewer) =>
				viewer.field("repositories", (repositories) =>
					repositories.field("nodes", (nodes) =>
						nodes.field("object", (object) =>
							object.on("Blob", (file) => file.select("text")).select("oid"),
						),
					),
				),
			);

		type Node = NonNullable<
			NonNullable<ResultOf<typeof query>["viewer"]["repositories"]["nodes"]>[number]
		>;
		expectTypeOf<Node["object"]>().toEqualTypeOf<
			{ text: string | null; oid: string } | { oid: string } | null
		>();
	});

	it("selects a field once under each alias, keyed by alias in the answer", () => {
		const paths = { f0: "README.md", f1: 'odd "name".md' };
		const query = schema
			.query("Files")
			.field("viewer", (viewer) =>
				viewer.field("repositories", (repositories) =>
					repositories.field("nodes", (nodes) =>
						nodes.fields("object", paths, (object, path) =>
							object.args({ expression: `HEAD:${path}` }).on("Blob", (file) => file.select("text")),
						),
					),
				),
			);

		expect(lines(query.print()).slice(3, 13)).toEqual([
			"      nodes {",
			'        f0: object(expression: "HEAD:README.md") {',
			"          ... on Blob {",
			"            text",
			"          }",
			"        }",
			'        f1: object(expression: "HEAD:odd \\"name\\".md") {',
			"          ... on Blob {",
			"            text",
			"          }",
		]);
		type Node = NonNullable<
			NonNullable<ResultOf<typeof query>["viewer"]["repositories"]["nodes"]>[number]
		>;
		expectTypeOf<Node>().toEqualTypeOf<
			Record<string, { text: string | null } | Record<never, never> | null>
		>();
		expect(() =>
			schema
				.query("Q")
				.field("viewer", (viewer) => viewer.fields("login", { "README.md": 1 }, (login) => login)),
		).toThrow(/no alias named "README.md"/);
	});

	it("types variables from their declared types", () => {
		const query = schema
			.query("Search")
			.variable("query", "String!")
			.variable("ids", "[ID!]")
			.variable("first", "Int")
			.field("search", (search) =>
				search
					.args({
						query: gql.variable("query"),
						type: gql.enum("ISSUE"),
						first: gql.variable("first"),
						ids: gql.variable("ids"),
					})
					.select("issueCount"),
			);

		expectTypeOf<VariablesOf<typeof query>>().toEqualTypeOf<{
			query: string;
			ids: string[] | null;
			first: number | null;
		}>();
		expectTypeOf<ResultOf<typeof query>>().toEqualTypeOf<{ search: { issueCount: number } }>();
	});

	it("refuses at compile time what the schema does not have", () => {
		const query = schema.query("Q");

		// @ts-expect-error: User has no field `email`.
		query.field("viewer", (viewer) => viewer.select("email"));
		// @ts-expect-error: `repositories` selects within, so it is selected with `field`.
		query.field("viewer", (viewer) => viewer.select("repositories"));
		// @ts-expect-error: `user` requires its `login`.
		query.field("user", (user) => user.select("login"));
		// @ts-expect-error: `login` takes a string.
		query.field("user", (user) => user.args({ login: 1 }).select("login"));
		query.field("viewer", (viewer) =>
			viewer
				// @ts-expect-error: an input object's field takes its type, or a variable.
				.field("repositories", (r) => r.args({ orderBy: { field: 1, direction: gql.enum("ASC") } }))
				.select("login"),
		);
		query.field("search", (search) =>
			// @ts-expect-error: SearchType has no PULL_REQUEST.
			search.args({ query: "x", type: gql.enum("PULL_REQUEST") }).select("issueCount"),
		);
		query.field("search", (search) =>
			search
				.args({ query: "x", type: gql.enum("ISSUE") })
				// @ts-expect-error: a search's items are issues or users, never repositories.
				.field("nodes", (nodes) => nodes.on("Repository", (repository) => repository)),
		);
		// @ts-expect-error: a field's arguments are given once.
		query.field("user", (user) => user.args({ login: "a" }).args({ login: "b" }));
		// @ts-expect-error: only a field has an alias.
		query.as("other");
		// @ts-expect-error: a variable is a built-in scalar, or a list of one.
		query.variable("login", "Login!");
		// The schema's custom scalars are types too, sent as it declares them.
		expectTypeOf<
			VariablesOf<ReturnType<typeof query.variable<"since", "DateTime!">>>
		>().toEqualTypeOf<{ since: string }>();
		expectTypeOf<
			VariablesOf<ReturnType<typeof query.variable<"counts", "[Count!]">>>
		>().toEqualTypeOf<{ counts: number[] | null }>();
		expect(query.name).toBe("Q");
	});

	it("prints every kind of value, escaping strings", () => {
		const query = schema.query("Values").field("search", (search) =>
			search
				.args({
					query: 'say "hi"\nthen go',
					type: gql.enum("ISSUE"),
					ids: ["a", "b"],
					first: undefined,
				})
				.select("issueCount"),
		);

		expect(query.print()).toContain(
			'search(query: "say \\"hi\\"\\nthen go", type: ISSUE, ids: ["a", "b"])',
		);
	});

	it("leaves the builder a step was called on as it was", () => {
		const base = schema.query("Viewer").field("viewer", (viewer) => viewer.select("login"));

		const more = base.field("user", (user) => user.args({ login: "galal" }).select("name"));

		expect(base.print()).not.toContain("user(");
		expect(more.print()).toContain('user(login: "galal")');
	});

	it("refuses at run time names GraphQL does not take", () => {
		expect(() => schema.query("my-query")).toThrow(/no operation named "my-query"/);
		expect(() =>
			schema.query("Q").field("viewer", (viewer) => viewer.as("1st").select("login")),
		).toThrow(/no alias named "1st"/);
		expect(() => gql.variable("$login")).toThrow(/no variable named/);
		expect(() => gql.enum("true")).toThrow(/no enum value named true/);
	});

	it("prints a boolean and null as GraphQL writes them", () => {
		/** The query, with `isFork` as this value. */
		const printed = (isFork: boolean | null) =>
			schema
				.query("Q")
				.field("viewer", (viewer) =>
					viewer.field("repositories", (repositories) =>
						repositories.args({ isFork }).field("nodes", (nodes) => nodes.select("name")),
					),
				)
				.print();

		expect(printed(true)).toContain("repositories(isFork: true)");
		expect(printed(false)).toContain("repositories(isFork: false)");
		expect(printed(null)).toContain("repositories(isFork: null)");
	});

	it("refuses a value GraphQL has no literal for", () => {
		expect(() =>
			schema
				.query("Q")
				.field("search", (search) =>
					search
						// @ts-expect-error: `first` takes a number, never a bigint.
						.args({ query: "x", type: gql.enum("ISSUE"), first: 1n })
						.select("issueCount"),
				)
				.print(),
		).toThrow(/no literal for 1/);
	});

	it("refuses a variable of a type GraphQL does not take", () => {
		// @ts-expect-error: a variable is a built-in scalar, or a list of one.
		expect(() => schema.query("Q").variable("a", "[Int")).toThrow(/no variable type \[Int/);
	});

	it("refuses two fields answering under one key, and a variable declared twice", () => {
		expect(() =>
			schema
				.query("Q")
				.field("viewer", (viewer) => viewer.select("login"))
				.field("viewer", (viewer) => viewer.select("name")),
		).toThrow(/Two fields answer under viewer; give one an alias/);
		expect(() => schema.query("Q").variable("a", "Int").variable("a", "Int")).toThrow(
			/declared twice/,
		);
	});

	it("refuses a variable used but not declared, or declared but not used", () => {
		const user = schema
			.query("Q")
			.field("user", (field) => field.args({ login: gql.variable("login") }).select("login"));

		expect(() => user.print()).toThrow(/The variable login is used but not declared/);
		expect(() => user.variable("login", "String!").variable("extra", "Int").print()).toThrow(
			/The variable extra is declared but not used/,
		);
	});

	it("refuses a query that selects nothing, and a number that is not finite", () => {
		expect(() => schema.query("Empty").print()).toThrow(/selects nothing/);
		expect(() =>
			schema
				.query("Q")
				.field("search", (search) =>
					search
						.args({ query: "x", type: gql.enum("ISSUE"), first: Number.NaN })
						.select("issueCount"),
				)
				.print(),
		).toThrow(/no number NaN/);
	});
});
