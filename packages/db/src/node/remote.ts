import { z } from "zod";

import type { Database, Rows, Statement } from "@/database";

/**
 * D1 over Cloudflare's REST API, for code that runs outside Workers (the engine in
 * production). One HTTPS request per statement, or one per batch, which D1 runs as a
 * transaction. The token needs the D1 Edit permission on the account.
 */

type Credentials = { accountId: string; databaseId: string; token: string };

/** The slice of the API's envelope we read. `result` is missing when the request failed. */
const ResponseSchema = z.object({
	success: z.boolean(),
	errors: z.array(z.object({ code: z.number(), message: z.string() })),
	result: z
		.array(
			z.object({
				results: z.array(z.unknown()),
				meta: z.object({ changes: z.number(), last_row_id: z.number() }),
			}),
		)
		.nullish(),
});

/**
 * The rows of a statement, typed as its caller asked: as with a Worker's binding, D1 does not
 * know the shape of a row, and the models parse every row with their own zod schemas.
 */
function rows<T>(results: readonly unknown[]): T[] {
	return z.array(z.custom<T>()).parse(results);
}

class RemoteStatement implements Statement {
	constructor(
		private readonly client: Remote,
		readonly sql: string,
		readonly params: readonly unknown[],
	) {}

	async all<T = unknown>(): Promise<Rows<T>> {
		const [first] = await this.client.send({ sql: this.sql, params: this.params });
		if (first === undefined) throw new Error("D1 returned no result for the statement");
		return { results: rows<T>(first.results), meta: first.meta };
	}
}

class Remote implements Database {
	constructor(private readonly credentials: Credentials) {}

	prepare(sql: string) {
		return { bind: (...params: unknown[]) => new RemoteStatement(this, sql, params) };
	}

	async batch<T = unknown>(statements: Statement[]): Promise<Rows<T>[]> {
		const batch = statements.map((statement) => {
			if (!(statement instanceof RemoteStatement))
				throw new Error("A remote batch takes only statements it prepared");
			return { sql: statement.sql, params: statement.params };
		});
		const results = await this.send({ batch });
		return results.map(({ results, meta }) => ({ results: rows<T>(results), meta }));
	}

	/** Posts one statement or a batch; throws with D1's own messages when it fails. */
	async send(body: object) {
		const { accountId, databaseId, token } = this.credentials;
		const response = await fetch(
			`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`,
			{
				method: "POST",
				headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
				body: JSON.stringify(body),
			},
		);
		const { success, errors, result } = ResponseSchema.parse(await response.json());
		if (!response.ok || !success || !result) {
			const messages = errors.map(({ code, message }) => `${code}: ${message}`).join("; ");
			throw new Error(`D1 query failed (HTTP ${response.status}): ${messages}`);
		}
		return result;
	}
}

/** D1 over its REST API: remote({ accountId, databaseId, token }). */
export function remote(credentials: Credentials): Database {
	return new Remote(credentials);
}
