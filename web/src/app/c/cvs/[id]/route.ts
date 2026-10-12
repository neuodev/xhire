import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { bucket } from "@/server/bucket";

/**
 * One of the signed-in candidate's CVs, the PDF from our bucket, shown in the browser under the
 * name they uploaded it with. A CV they removed from their list still opens, since an
 * application they sent it with names it. Anyone else's CV is not found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
	const { userId } = await requireCandidate();
	const id = z.uuid().safeParse((await params).id);
	if (!id.success) return notFound();

	const cv = await models.cvs.stored(userId, id.data);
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

function notFound(): Response {
	return new Response(null, { status: 404 });
}
