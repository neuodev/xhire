import "server-only";

import { Workflows } from "@xhire/workflows/client";
import { z } from "zod";

/**
 * Where web reaches Temporal's HTTP API, from the environment:
 *
 *   TEMPORAL_HTTP_URL  the frontend's HTTP API: http://localhost:7243 locally
 *   TEMPORAL_API_KEY   the JWT the server requires (scripts/src/temporal-token.ts)
 */
const ConnectionSchema = z.strictObject({
	url: z.url({ protocol: /^https?$/ }),
	apiKey: z.string().min(1),
});

/**
 * Web's client for the engine's workflows (see packages/workflows). It holds no connection, so
 * one is made per call.
 */
export function workflows(): Workflows {
	const connection = ConnectionSchema.parse({
		url: process.env.TEMPORAL_HTTP_URL,
		apiKey: process.env.TEMPORAL_API_KEY,
	});
	return new Workflows(connection);
}
