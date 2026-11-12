import { isDev } from "@xhire/common";
import { publicBucket } from "@/server/bucket";

/**
 * xhire-assets' local copy under `next dev`, where the blog's uploads go in development: what
 * https://assets.xhire.net serves in production (see blog/posts.ts, assetUrl). A 404 everywhere
 * else, and for a key it does not hold.
 *   GET /dev/assets/blog/3f9a…/8c2e….png → the PNG, as uploaded
 */
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ key: string[] }> },
): Promise<Response> {
	if (!isDev()) return new Response(null, { status: 404 });
	const { key } = await params;
	const file = await publicBucket().get(key.join("/"));
	if (file === null) return new Response(null, { status: 404 });

	const headers = new Headers();
	file.writeHttpMetadata(headers);
	headers.set("Content-Length", String(file.size));
	return new Response(file.body, { headers });
}
