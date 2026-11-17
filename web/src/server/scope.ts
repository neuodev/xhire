/**
 * What the server's actions check before they act: the ids they were sent, the rows they read, and
 * that a development tool may touch the application it names.
 */
import "server-only";

import { auth } from "@clerk/nextjs/server";
import {
	type ApplicationId,
	ApplicationIdSchema,
	asOrgId,
	asUserId,
	type JobId,
	JobIdSchema,
} from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireDevTools } from "@/auth/preview";
import { requireRecruiter } from "@/auth/recruiter";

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
	/** Whose page sent it: the recruiter's. */
	side: z.literal("recruiter"),
	/** The job the application is to. */
	jobId: JobIdSchema,
	/** The application acted on. */
	applicationId: ApplicationIdSchema,
});

/** An application as the candidate's application page names it: its id, theirs alone. */
const CandidateTargetSchema = z.strictObject({
	/** Whose page sent it: the candidate's. */
	side: z.literal("candidate"),
	/** The application acted on. */
	applicationId: ApplicationIdSchema,
});

/**
 * Which application a development tool acts on, and from whose page: the recruiter's (an
 * application to their organization's job) or the candidate's (their own application). Each side
 * is checked as its page is (requireDevApplication).
 */
const DevTargetSchema = z.discriminatedUnion("side", [
	RecruiterTargetSchema,
	CandidateTargetSchema,
]);

/**
 * Which application a development tool acts on, and from whose page (DevTargetSchema), as a page sends
 * it: plain ids, which requireDevApplication checks.
 */
export type DevTarget = z.input<typeof DevTargetSchema>;

/**
 * What an action reads of a checked application: its id, the job it is to, and the applicant as its
 * page reads them.
 */
type DevApplication = {
	/** The application, now known to be this user's to act on. */
	applicationId: ApplicationId;
	/** The job it is to. */
	jobId: JobId;
	/** The applicant, as the page of the side that asked reads them. */
	applicant: unknown;
};

/**
 * The application a development tool acts on, once it is checked: the development tools' reach
 * only (`next dev`, or an allowlisted account on preview: auth/preview.ts), and from the
 * recruiter's side an application to a job of their organization, from the candidate's their own
 * application; with the applicant as that page reads them. The target is read alone (pickTargetFields),
 * without what an action takes beside it.
 *
 * Who is signed in, and in which organization, is read from the session alone (auth.protect),
 * which takes no request: the pages' own checks (requireCandidate, requireRecruiter) also ask
 * Clerk's API for the user's role or early access, about 0.7 s a time, and the inspector calls
 * this for every file it shows. D1 then checks the application is theirs.
 */
export async function requireDevApplication(target: DevTarget): Promise<DevApplication> {
	/** Thrown outside the development tools' reach before anything is read: a server action is a public endpoint. */
	await requireDevTools();
	/** The target's own fields parsed: an id of the wrong shape throws here. */
	const parsed = DevTargetSchema.parse(pickTargetFields(target));
	/** Checked as the page that sent it checks it: one's own application, or the organization's. */
	if (parsed.side === "candidate") return requireCandidateApplication(parsed.applicationId);
	return requireRecruiterApplication(parsed);
}

/**
 * The target's own fields, for the strict schema: inspectFile's key, beside them, is left out.
 *   { side: "candidate", applicationId, key } → { side: "candidate", applicationId }
 */
function pickTargetFields(target: DevTarget): DevTarget {
	if (target.side === "candidate")
		return { side: target.side, applicationId: target.applicationId };
	return { side: target.side, jobId: target.jobId, applicationId: target.applicationId };
}

/**
 * An application to a job of the signed-in recruiter's active organization, as their applicant
 * page reads it.
 */
async function requireRecruiterApplication({
	jobId,
	applicationId,
}: z.infer<typeof RecruiterTargetSchema>): Promise<DevApplication> {
	/** The active organization, from the session; a user with none active has no such job. */
	const { orgId } = await auth.protect();
	if (orgId === undefined) throw new Error("No organization is active in this session");
	/** D1 reads it only through that organization's job, so another organization's is refused. */
	const applicant = await models.applications.viewForOrg({
		orgId: asOrgId(orgId),
		jobId,
		id: applicationId,
	});
	if (applicant === null) throw new Error("No such application to the organization's job");
	return { applicationId, jobId, applicant };
}

/** The signed-in user's own application, as their application page reads it. */
async function requireCandidateApplication(applicationId: ApplicationId): Promise<DevApplication> {
	/** D1 reads it only as this user's, from the session, so another candidate's is refused. */
	const { userId } = await auth.protect();
	const applicant = await models.applications.view(asUserId(userId), applicationId);
	if (applicant === null) throw new Error("No such application of the candidate's");
	return { applicationId, jobId: applicant.jobId, applicant };
}
