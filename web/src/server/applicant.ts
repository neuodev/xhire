import "server-only";

import type { ApplicationId, JobId, UserId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { cache } from "react";

import { requireRecruiter } from "@/auth/recruiter";
import type { Person } from "@/components/applicants/person";
import { readPeople } from "@/server/people";

/**
 * One applicant to one of the recruiter's jobs, as their application's page reads them. Its
 * layout (the crumbs and the tabs), its pager and its open tab each read them, so every read here
 * is made once per request (React's cache), however many of them ask: arriving on the page reads
 * the application once, and moving to another tab only from the tab's part.
 */

/** The signed-in recruiter, checked once per request (requireRecruiter). */
export const readRecruiter = cache(requireRecruiter);

/**
 * The job and the application to it, of the signed-in recruiter's organization, with that
 * organization; not found for another job or another organization's.
 */
export const readApplicant = cache(async (jobId: JobId, applicationId: ApplicationId) => {
	const { orgId } = await readRecruiter();
	const [job, applicant] = await Promise.all([
		models.jobs.readOrgJob(orgId, jobId),
		models.applications.viewForOrg({ orgId, jobId, id: applicationId }),
	]);
	if (job === null || applicant === null) notFound();
	return { orgId, job, applicant };
});

/** Who applied, from Clerk; null for a deleted account. */
export const readPerson = cache(async (userId: UserId): Promise<Person | null> => {
	const people = await readPeople([userId]);
	const person = people.get(userId);
	if (person === undefined) return null;
	return person;
});
