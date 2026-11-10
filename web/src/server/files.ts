import "server-only";

import { bucket } from "@/server/bucket";
import { byteRange } from "@/server/range";

/**
 * A file from our bucket as a media player asks for it: a Range header is answered with that span
 * (206), as a player asks for one while it plays and seeks; without one, the whole file (200); a
 * key the bucket does not hold, 404. Never cached on the way: what it serves is a candidate's, for
 * the one who asked.
 *   GET …/final.mp4                              → 200, the whole video
 *   GET …/final.mp4 with "Range: bytes=200-499"  → 206, bytes 200-499 of it
 */
export async function serveFile(request: Request, key: string): Promise<Response> {
	const head = await bucket().head(key);
	if (head === null) return notFound();
	const range = byteRange(request.headers.get("range"), head.size);
	const file = await bucket().get(key, range === null ? {} : { range });
	if (file === null) return notFound();

	const headers = new Headers();
	file.writeHttpMetadata(headers);
	headers.set("Accept-Ranges", "bytes");
	headers.set("Cache-Control", "private, no-store");
	if (range === null) {
		headers.set("Content-Length", String(file.size));
		return new Response(file.body, { headers });
	}

	/** The span's last byte, as Content-Range names it: offset 200, length 300 → 499. */
	const last = range.offset + range.length - 1;
	headers.set("Content-Length", String(range.length));
	headers.set("Content-Range", `bytes ${range.offset}-${last}/${file.size}`);
	return new Response(file.body, { status: 206, headers });
}

/** No such file, or not one served here. */
export function notFound(): Response {
	return new Response(null, { status: 404 });
}
