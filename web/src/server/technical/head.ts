import "server-only";

import { type ApplicationId, storage } from "@xhire/common";

import { bucket } from "@/server/bucket";
import { notFound } from "@/server/cvs";

/**
 * The repository's HEAD as the lobby downloads it: the .tar.gz as it is kept, never decompressed on
 * the way, so the browser unpacks it itself. Not found when the archive holds none.
 */
export async function respondWithHead(applicationId: ApplicationId): Promise<Response> {
	const file = await bucket().get(storage.applications.assessment.head(applicationId));
	if (file === null) return notFound();
	return new Response(file.body, {
		headers: {
			"Content-Type": "application/gzip",
			"Content-Length": String(file.size),
			"Cache-Control": "private, no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
