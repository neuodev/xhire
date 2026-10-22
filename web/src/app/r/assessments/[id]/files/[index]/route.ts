import type { OrgId } from "@xhire/common";
import { type Assessment, curatedFile, models } from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { library } from "@/server/bucket";
import { notFound } from "@/server/cvs";

const ParamsSchema = z.strictObject({ id: z.uuid(), index: z.coerce.number().int().nonnegative() });

/** The slug of the curated folder an assessment's files are in: its own, or its source's. */
async function slugOf(orgId: OrgId, assessment: Assessment): Promise<string | null> {
	if (assessment.slug !== null) return assessment.slug;
	if (assessment.basedOn === null) return null;
	const source = await models.assessments.get(orgId, assessment.basedOn);
	return source === null ? null : source.slug;
}

// One of the data files of an assessment the recruiter's organization can see, to download
// under its own name. A company's copy serves the files of the curated one it was made from.
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ id: string; index: string }> },
) {
	const { orgId } = await requireRecruiter();
	const parsed = ParamsSchema.safeParse(await params);
	if (!parsed.success) return notFound();
	const assessment = await models.assessments.get(orgId, parsed.data.id);
	if (assessment === null) return notFound();
	const path = assessment.dataFiles?.at(parsed.data.index);
	const slug = await slugOf(orgId, assessment);
	if (path === undefined || slug === null) return notFound();
	const file = await library().get(curatedFile(slug, path));
	if (file === null) return notFound();
	const name = path.slice(path.lastIndexOf("/") + 1);

	return new Response(file.body, {
		headers: {
			"Content-Type": "application/octet-stream",
			"Content-Length": String(file.size),
			"Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
			"Cache-Control": "private, no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
