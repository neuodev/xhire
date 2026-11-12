import { isDev, storage } from "@xhire/common";

import { notFound, serveFile } from "@/server/files";

/**
 * A call's files from our bucket under `next dev`, for the inspector to play: the audio and the
 * camera the agent recorded into each call's folder (agents/src/archive.ts). Only keys under
 * applications/ are served, and a 404 everywhere else, and for a key the bucket does not hold.
 * A Range header is answered with that span (206), as a player asks for one while it plays and
 * seeks; without one, the whole file (server/files.ts).
 *   GET /dev/files/applications/0b6f…/interviews/screening/audio-2026….ogg
 *   GET … with "Range: bytes=200-499" → 206, bytes 200-499 of the file
 */
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ key: string[] }> },
): Promise<Response> {
	if (!isDev()) return notFound();
	const { key: parts } = await params;
	const key = parts.join("/");
	if (!key.startsWith(storage.applications.root) || parts.includes("..")) return notFound();
	return serveFile(request, key);
}
