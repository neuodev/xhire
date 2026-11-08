import { ApplicationIdSchema, JobIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { notFound } from "@/server/cvs";
import { respondWithHead } from "@/server/technical/head";

/** The route's address: the job's id, then the application's. */
const ParamsSchema = z.strictObject({ id: JobIdSchema, applicationId: ApplicationIdSchema });

/**
 * The repository submitted with an application to one of the recruiter's organization's jobs. Any
 * other application's is not found.
 */
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ id: string; applicationId: string }> },
) {
	const { orgId } = await requireRecruiter();
	const ids = ParamsSchema.safeParse(await params);
	if (!ids.success) return notFound();
	const { id, applicationId } = ids.data;
	const application = await models.applications.viewForOrg({ orgId, jobId: id, id: applicationId });
	if (application === null) return notFound();
	return respondWithHead(applicationId);
}
