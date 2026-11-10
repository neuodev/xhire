import { ApplicationIdSchema, INTERVIEW_KINDS, JobIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { notFound, serveFile } from "@/server/files";

/** The route's address: the job's id, the application's, then which of its interviews. */
const ParamsSchema = z.strictObject({
	id: JobIdSchema,
	applicationId: ApplicationIdSchema,
	kind: z.enum(INTERVIEW_KINDS),
});

/**
 * An interview's final video, of an application to one of the recruiter's organization's jobs. Any
 * other application's, or one not built yet, is not found.
 */
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ id: string; applicationId: string; kind: string }> },
) {
	const { orgId } = await requireRecruiter();
	const ids = ParamsSchema.safeParse(await params);
	if (!ids.success) return notFound();
	const application = await models.applications.viewForOrg({
		orgId,
		jobId: ids.data.id,
		id: ids.data.applicationId,
	});
	if (application === null) return notFound();
	const interview = await models.interviews.readByKind({
		applicationId: ids.data.applicationId,
		kind: ids.data.kind,
	});
	if (interview === null || interview.video === null) return notFound();
	return serveFile(request, interview.video);
}
