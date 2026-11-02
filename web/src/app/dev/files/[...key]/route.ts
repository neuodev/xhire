import { storage } from "@xhire/common";

import { isDev } from "@/env";
import { bucket } from "@/server/bucket";
import { byteRange } from "@/server/range";

/**
 * A call's files from our bucket under `next dev`, for the inspector to play: the audio and the
 * camera the agent recorded into each call's folder (agents/src/archive.ts). Only keys under
 * applications/ are served, and a 404 everywhere else, and for a key the bucket does not hold.
 * A Range header is answered with that span (206), as a player asks for one while it plays and
 * seeks; without one, the whole file.
 *   GET /dev/files/applications/0b6f…/interviews/screening/audio-2026….ogg
 *   GET … with "Range: bytes=200-499" → 206, bytes 200-499 of the file
 */
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ key: string[] }> },
): Promise<Response> {
	if (!isDev()) return new Response(null, { status: 404 });
	const { key: parts } = await params;
	const key = parts.join("/");
	if (!key.startsWith(storage.applications.root) || parts.includes("..")) return notFound();

	const head = await bucket().head(key);
	if (head === null) return notFound();
	const range = byteRange(request.headers.get("range"), head.size);
	const file = await bucket().get(key, range === null ? {} : { range });
	if (file === null) return notFound();

	const headers = new Headers();
	file.writeHttpMetadata(headers);
	headers.set("Accept-Ranges", "bytes");
	if (range === null) {
		headers.set("Content-Length", String(file.size));
		return new Response(file.body, { headers });
	}
	const last = range.offset + range.length - 1;
	headers.set("Content-Length", String(range.length));
	headers.set("Content-Range", `bytes ${range.offset}-${last}/${file.size}`);
	return new Response(file.body, { status: 206, headers });
}

/** No such file, or not one served here. */
function notFound(): Response {
	return new Response(null, { status: 404 });
}
