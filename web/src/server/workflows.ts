import "server-only";

import { hosts } from "@xhire/common";
import { Workflows } from "@xhire/workflows/client";
import { z } from "zod";

import { readCurrentDeployment } from "@/deployment/current";

/**
 * The JWT Temporal's server requires (scripts/src/temporal/token.ts), from TEMPORAL_API_KEY.
 * Where its HTTP API is comes with the environment (@xhire/common, hosts.ts):
 * https://temporal.xhire.net, or http://localhost:7243 locally.
 */
const CredentialsSchema = z.strictObject({ apiKey: z.string().min(1) });

/**
 * Web's client for the engine's workflows (see packages/workflows), for the request's deployment:
 * on p.xhire.net it reaches only preview's workflows. It holds no connection, so one is made per
 * call.
 */
export function workflows(): Workflows {
	const credentials = CredentialsSchema.parse({ apiKey: process.env.TEMPORAL_API_KEY });
	return new Workflows({
		url: hosts().temporal.http,
		apiKey: credentials.apiKey,
		deployment: readCurrentDeployment(),
	});
}
