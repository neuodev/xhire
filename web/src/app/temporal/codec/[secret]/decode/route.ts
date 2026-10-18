import { safePromise } from "@xhire/common";

import { decodePayloads, isCodecSecret, PayloadsJsonSchema } from "@/server/codec";

/**
 * Our codec server, at /temporal/codec/<CODEC_SECRET>: the Temporal UI posts a run's payloads to
 * its /decode, and gets them back with every offloaded one read from the bucket (server/codec.ts).
 * The UI's TEMPORAL_CODEC_ENDPOINT names it, secret included.
 *
 * The UI calls it from the browser, on its own origin (localhost:8080 locally, a tunnel to the
 * VPS), with no cookie and no login: the secret in the path is the guard, so any origin may call.
 * A wrong secret is a 404, as if there were no such route.
 */

/** What the browser needs to make the UI's cross-origin call. */
const CORS = {
	"access-control-allow-origin": "*",
	"access-control-allow-methods": "POST, OPTIONS",
	"access-control-allow-headers": "content-type, authorization, x-namespace",
};

/** The browser's preflight before the UI's POST. */
export function OPTIONS() {
	return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request, { params }: { params: Promise<{ secret: string }> }) {
	const { secret } = await params;
	if (!(await isCodecSecret(secret))) return new Response(null, { status: 404, headers: CORS });
	const json = await safePromise(request.json());
	if (json.errored()) return badRequest();
	const body = PayloadsJsonSchema.safeParse(json.unwrap());
	if (!body.success) return badRequest();
	return Response.json(await decodePayloads(body.data), { headers: CORS });
}

/** A body that is no JSON, or not the codec protocol's `{ payloads: [...] }`. */
function badRequest(): Response {
	return Response.json({ error: "Expected { payloads: [...] }" }, { status: 400, headers: CORS });
}
