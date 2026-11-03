import { CvIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { requireCandidate } from "@/auth/candidate";
import { cvResponse, notFound } from "@/server/cvs";

/**
 * One of the signed-in candidate's CVs, the PDF itself. A CV they removed from their list still
 * opens, since an application they sent it with names it. Anyone else's CV is not found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
	const { userId } = await requireCandidate();
	const id = CvIdSchema.safeParse((await params).id);
	if (!id.success) return notFound();
	return cvResponse(await models.cvs.stored(userId, id.data));
}
