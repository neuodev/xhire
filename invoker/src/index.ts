import { getRandom } from "@cloudflare/containers";

import type { EngineContainer } from "@/container";
import { type Env, invokeRequestSchema } from "@/types";

export { EngineContainer, EngineV1 } from "@/container";

// Binding lookup is an explicit map rather than an index into env, so a build ID can
// never resolve to an unrelated env entry and no cast is needed. Adding a version
// means adding a row here alongside wrangler.jsonc and Env.
const containerBindings = new Map<string, (env: Env) => DurableObjectNamespace<EngineContainer>>([
	["ENGINE_V1", (env) => env.ENGINE_V1],
]);

// Status codes are a contract with the compute provider's classifyCloudflareFailure:
// 401/403 -> AccessDenied, 404 -> NotFound, 429 -> Throttled, 5xx -> Unavailable,
// other 4xx -> Rejected. Only Throttled and Unavailable are worth the WCI retrying.
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		if (request.method !== "POST") {
			return new Response("method not allowed", { status: 405 });
		}
		if (!authorized(request, env)) {
			return new Response("forbidden", { status: 403 });
		}

		// A malformed body becomes null and fails the schema, so both bad JSON and a
		// bad shape surface through one 400 path. The provider maps every 4xx other
		// than 401/403/404/429 to FailureRejected, so it never branches on which.
		const parsed = invokeRequestSchema.safeParse(await request.json().catch(() => null));
		if (!parsed.success) {
			const detail = parsed.error.issues
				.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
				.join("; ");
			return new Response(detail, { status: 400 });
		}

		const { namespace, deployment, buildId, poolSize, validate } = parsed.data;

		// A build ID with no container class is a configuration error, not a transient
		// one: 404 maps to FailureNotFound so the WCI stops retrying it.
		const binding = resolveBinding(env, deployment, buildId);
		if (!binding) {
			return new Response(`no container class for ${deployment}:${buildId}`, { status: 404 });
		}

		// Validation must not start anything; the provider calls this on every spec
		// check, including the periodic revalidation.
		if (validate) {
			return new Response(null, { status: 204 });
		}

		const stub = await getRandom(binding, poolSize);
		await stub.startEngine({ namespace, deployment, buildId });

		return new Response(null, { status: 202 });
	},
} satisfies ExportedHandler<Env>;

function authorized(request: Request, env: Env): boolean {
	const header = request.headers.get("Authorization");
	if (!header?.startsWith("Bearer ")) {
		return false;
	}
	return timingSafeEqual(header.slice("Bearer ".length), env.INVOKER_TOKEN);
}

// Compares in constant time so a wrong token cannot be recovered byte by byte.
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

// <deployment>-<build> uppercased, matching the binding names in wrangler.jsonc.
// Non-alphanumerics collapse to underscores because binding names are identifiers.
function resolveBinding(
	env: Env,
	deployment: string,
	buildId: string,
): DurableObjectNamespace<EngineContainer> | undefined {
	const name = `${deployment}-${buildId}`.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
	return containerBindings.get(name)?.(env);
}
