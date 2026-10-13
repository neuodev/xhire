import "server-only";

import type { Cv } from "@xhire/db/schemas";

import { bucket } from "@/server/bucket";

// A CV's PDF from our bucket, shown inline (so a page can embed it) under its uploaded name.
// Not found when there is no CV, or its file is missing.
export async function cvResponse(cv: Cv | null): Promise<Response> {
	if (cv === null) return notFound();
	const file = await bucket().get(cv.key);
	if (file === null) return notFound();

	return new Response(file.body, {
		headers: {
			"Content-Type": "application/pdf",
			"Content-Length": String(file.size),
			"Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(cv.name)}`,
			"Cache-Control": "private, no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}

export function notFound(): Response {
	return new Response(null, { status: 404 });
}
