import type { z } from "zod";

import type { AnyQuery, ResultOf } from "@/graphql/builder";

/**
 * Whether a zod schema reads exactly what a query answers: its input and the query's answer
 * (ResultOf) each assignable to the other. unknown when so; otherwise an object naming the
 * answer, which no schema is, so the call does not compile. A schema that drifts from its
 * query (a field selected but not read, or read but not selected, or null where the schema
 * says it never is) fails here, not on the server's answer.
 *
 *   function run<Q extends AnyQuery, S extends z.ZodType>(query: Q, schema: S & Reads<S, Q>)
 */
export type Reads<S extends z.ZodType, Q extends AnyQuery> = [ResultOf<Q>] extends [z.input<S>]
	? [z.input<S>] extends [ResultOf<Q>]
		? unknown
		: { "the schema does not read all the query answers": ResultOf<Q> }
	: { "the schema reads what the query does not answer, or not as it answers it": ResultOf<Q> };
