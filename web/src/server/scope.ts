import "server-only";

import { auth } from "@clerk/nextjs/server";
import {
	type ApplicationId,
	ApplicationIdSchema,
	asOrgId,
	asUserId,
	JobIdSchema,
} from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { isDev } from "@/env";

/**
 * The id an action was sent, parsed as its kind; not found otherwise.
 *   parseId(JobIdSchema, "0b6f2c9e-…") → the JobId;  parseId(JobIdSchema, "nope") → 404
 */
export function parseId<Schema extends z.ZodType>(schema: Schema, value: string): z.output<Schema> {
	const id = schema.safeParse(value);
	if (!id.success) notFound();
	return id.data;
}

/** What a model answered; not found for null (one deleted in another tab, say). */
export function found<T>(value: T | null): T {
	if (value === null) notFound();
	return value;
}

/** The recruiter, and the job id they sent, parsed. */
export async function withJob(jobId: string) {
	const { orgId, userId } = await requireRecruiter();
	return { orgId, userId, jobId: parseId(JobIdSchema, jobId) };
}

/** An application as the recruiter's applicant page names it: the job it is to, and its id. */
const RecruiterTargetSchema = z.strictObject({
	side: z.literal("recruiter"),
	jobId: JobIdSchema,
	applicationId: ApplicationIdSchema,
});

/** An application as the candidate's application page names it: its id, theirs alone. */
const CandidateTargetSchema = z.strictObject({
	side: z.literal("candidate"),
	applicationId: ApplicationIdSchema,
});

/**
 * Which application a development tool acts on, and from whose page: the recruiter's (an
 * application to their organization's job) or the candidate's (their own application). Each side
 * is checked as its page is (devApplication).
 */
const DevTargetSchema = z.discriminatedUnion("side", [
	RecruiterTargetSchema,
	CandidateTargetSchema,
]);

/**
 * Which application a development tool acts on, and from whose page (DevTargetSchema), as a page sends
 * it: plain ids, which devApplication checks.
 */
export type DevTarget = z.input<typeof DevTargetSchema>;

/** What an action reads of a checked application: its id, and the applicant as its page reads them. */
type DevApplication = { applicationId: ApplicationId; applicant: unknown };

/**
 * The application a development tool acts on, once it is checked: development only, and from the
 * recruiter's side an application to a job of their organization, from the candidate's their own
 * application; with the applicant as that page reads them. The target is read alone (targetOf),
 * without what an action takes beside it.
 *
 * Who is signed in, and in which organization, is read from the session alone (auth.protect),
 * which takes no request: the pages' own checks (requireCandidate, requireRecruiter) also ask
 * Clerk's API for the user's role or early access, about 0.7 s a time, and the inspector calls
 * this for every file it shows. D1 then checks the application is theirs.
 */
export async function devApplication(target: DevTarget): Promise<DevApplication> {
	if (!isDev()) throw new Error("This is for development only");
	const parsed = DevTargetSchema.parse(targetOf(target));
	if (parsed.side === "candidate") return candidateApplication(parsed.applicationId);
	return recruiterApplication(parsed);
}

/**
 * The target's own fields, for the strict schema: inspectFile's key, beside them, is left out.
 *   { side: "candidate", applicationId, key } → { side: "candidate", applicationId }
 */
function targetOf(target: DevTarget): DevTarget {
	if (target.side === "candidate")
		return { side: target.side, applicationId: target.applicationId };
	return { side: target.side, jobId: target.jobId, applicationId: target.applicationId };
}

/**
 * An application to a job of the signed-in recruiter's active organization, as their applicant
 * page reads it.
 */
async function recruiterApplication({
	jobId,
	applicationId,
}: z.infer<typeof RecruiterTargetSchema>): Promise<DevApplication> {
	const { orgId } = await auth.protect();
	if (orgId === undefined) throw new Error("No organization is active in this session");
	const applicant = await models.applications.viewForOrg({
		orgId: asOrgId(orgId),
		jobId,
		id: applicationId,
	});
	if (applicant === null) throw new Error("No such application to the organization's job");
	return { applicationId, applicant };
}

/** The signed-in user's own application, as their application page reads it. */
async function candidateApplication(applicationId: ApplicationId): Promise<DevApplication> {
	const { userId } = await auth.protect();
	const applicant = await models.applications.view(asUserId(userId), applicationId);
	if (applicant === null) throw new Error("No such application of the candidate's");
	return { applicationId, applicant };
}
