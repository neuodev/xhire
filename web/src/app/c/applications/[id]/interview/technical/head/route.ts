import { ApplicationIdSchema } from "@xhire/common";
import { interviewStanding, models } from "@xhire/db/worker";

import { requireApplication } from "@/auth/candidate";
import { notFound } from "@/server/cvs";
import { respondWithHead } from "@/server/technical/head";

/**
 * The candidate's own repository, for their technical interview's lobby to download once, only while
 * its invitation is open. Any other application's, or a closed interview's, is not found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
	const parsed = ApplicationIdSchema.safeParse((await params).id);
	if (!parsed.success) return notFound();
	const id = parsed.data;
	await requireApplication(id);
	const interview = await models.interviews.ofApplication({ applicationId: id, kind: "technical" });
	if (interview === null || interviewStanding(interview, Date.now()) !== "open") return notFound();
	return respondWithHead(id);
}
