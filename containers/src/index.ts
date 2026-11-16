import { getRandom } from "@cloudflare/containers";
import type { z } from "zod";

import type { EngineContainer } from "@/container";
import { type Env, invokeRequestSchema, wakeEgressSchema } from "@/types";

export {
	EngineContainer,
	EngineMainV1,
	EngineMainV2,
	EngineMainV3,
	EngineMediaV1,
	EngineMediaV2,
	EngineMediaV3,
} from "@/container";
export { EgressContainer } from "@/egress";
export { VoiceAgentContainer } from "@/voice/container";
export { VoiceAgentPool } from "@/voice/pool";
export { VoiceAgentSeats } from "@/voice/seats";

/** Our agent's route, to wake an interview's Egress; every other POST is the compute provider's. */
const EGRESS_PATH = "/egress";

/**
 * Binding lookup is an explicit map rather than an index into env, so a build ID can
 * never resolve to an unrelated env entry and no cast is needed. Adding a version
 * means adding a row here alongside wrangler.jsonc and Env.
 */
const containerBindings = new Map<string, (env: Env) => DurableObjectNamespace<EngineContainer>>([
	["ENGINE_MAIN_V1", (env) => env.ENGINE_MAIN_V1],
	["ENGINE_MEDIA_V1", (env) => env.ENGINE_MEDIA_V1],
	["ENGINE_MAIN_V2", (env) => env.ENGINE_MAIN_V2],
	["ENGINE_MEDIA_V2", (env) => env.ENGINE_MEDIA_V2],
	["ENGINE_MAIN_V3", (env) => env.ENGINE_MAIN_V3],
	["ENGINE_MEDIA_V3", (env) => env.ENGINE_MEDIA_V3],
]);

/**
 * Status codes are a contract with the compute provider's classifyCloudflareFailure:
 * 401/403 -> AccessDenied, 404 -> NotFound, 429 -> Throttled, 5xx -> Unavailable,
 * other 4xx -> Rejected. Only Throttled and Unavailable are worth the WCI retrying.
 */
export default {
	/** Answers the agent's POST /egress, and the compute provider's request for a worker. */
	async fetch(request: Request, env: Env): Promise<Response> {
		if (request.method !== "POST") {
			return new Response("method not allowed", { status: 405 });
		}
		if (new URL(request.url).pathname === EGRESS_PATH) return wakeEgress(request, env);
		if (!authorized(request, env.WORKER_CONTROLLER_TOKEN)) {
			return new Response("forbidden", { status: 403 });
		}

		/**
		 * A malformed body becomes null and fails the schema, so both bad JSON and a
		 * bad shape surface through one 400 path. The provider maps every 4xx other
		 * than 401/403/404/429 to FailureRejected, so it never branches on which.
		 */
		const parsed = invokeRequestSchema.safeParse(await request.json().catch(() => null));
		if (!parsed.success) {
			return new Response(describeIssues(parsed.error), { status: 400 });
		}

		const { deployment, buildId, poolSize, validate } = parsed.data;

		/**
		 * A build ID with no container class is a configuration error, not a transient
		 * one: 404 maps to FailureNotFound so the WCI stops retrying it.
		 */
		const binding = resolveBinding(env, deployment, buildId);
		if (!binding) {
			return new Response(`no container class for ${deployment}:${buildId}`, { status: 404 });
		}

		/**
		 * Validation must not start anything; the provider calls this on every spec
		 * check, including the periodic revalidation.
		 */
		if (validate) {
			return new Response(null, { status: 204 });
		}

		/** Starts a container from the pool, the only source of horizontal scale. */
		const stub = await getRandom(binding, poolSize);
		await stub.startEngine();

		return new Response(null, { status: 202 });
	},
} satisfies ExportedHandler<Env>;

/**
 * Wakes the Egress container of the room our agent is about to record (src/egress.ts), and
 * answers 204 once Egress's health port is up. The agent's own token, not the compute
 * provider's: a bad one is 403, a bad body 400, and a container that would not start 500.
 */
async function wakeEgress(request: Request, env: Env): Promise<Response> {
	if (!authorized(request, env.EGRESS_TOKEN)) return new Response("forbidden", { status: 403 });
	const parsed = wakeEgressSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return new Response(describeIssues(parsed.error), { status: 400 });
	await env.EGRESS.getByName(parsed.data.room).wake();
	return new Response(null, { status: 204 });
}

/** A body's problems, one per field: "room: Too small: expected string to have >=1 characters". */
function describeIssues(error: z.ZodError): string {
	return error.issues
		.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
		.join("; ");
}

/** Whether the request carries `Bearer <token>`. */
function authorized(request: Request, token: string): boolean {
	const header = request.headers.get("Authorization");
	if (!header?.startsWith("Bearer ")) {
		return false;
	}
	return timingSafeEqual(header.slice("Bearer ".length), token);
}

/** Compares in constant time so a wrong token cannot be recovered byte by byte. */
function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}
	return diff === 0;
}

/**
 * <deployment>-<build> uppercased, matching the binding names in wrangler.jsonc.
 * Non-alphanumerics collapse to underscores because binding names are identifiers.
 */
function resolveBinding(
	env: Env,
	deployment: string,
	buildId: string,
): DurableObjectNamespace<EngineContainer> | undefined {
	const name = `${deployment}-${buildId}`.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
	return containerBindings.get(name)?.(env);
}
