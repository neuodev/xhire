import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { cvResponse, notFound } from "@/server/cvs";

const ParamsSchema = z.strictObject({ id: z.uuid(), applicationId: z.uuid() });

// The CV sent with an application to one of the recruiter's organization's jobs, even one the
// candidate later removed. Any other application's CV is not found.
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ id: string; applicationId: string }> },
) {
	const { orgId } = await requireRecruiter();
	const ids = ParamsSchema.safeParse(await params);
	if (!ids.success) return notFound();
	const { id, applicationId } = ids.data;
	return cvResponse(await models.applications.cvForOrg({ orgId, jobId: id, id: applicationId }));
}
