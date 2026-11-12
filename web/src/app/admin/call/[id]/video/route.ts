import { notFound, serveFile } from "@/server/files";
import { readPlaygroundCall } from "@/server/playground";

/**
 * A playground test call's final video, the MP4 itself, for the page's player: only to the member of
 * management who made the call, and only once it is built; a 404 otherwise. A Range header is
 * answered with that span, as the player seeks (server/files.ts).
 *   GET /admin/playground/call/5d1c…/video → 200, playground/calls/5d1c…/final.mp4
 */
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ id: string }> },
): Promise<Response> {
	const call = await readPlaygroundCall((await params).id);
	if (call === null || call.video === null) return notFound();
	return serveFile(request, call.video);
}
