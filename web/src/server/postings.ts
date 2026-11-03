import "server-only";

import { type ApplicationId, type JobId, route, type UserId } from "@xhire/common";
import { JOB_CODE } from "@xhire/db/schemas";
import { type Cv, type JobDetails, models } from "@xhire/db/worker";
import { notFound } from "next/navigation";

/**
 * A published job as its pages show it: the public one at its short link (/<code>), and the
 * candidate's own (/c/jobs/<code>), where they apply.
 */

/** A published job: what it is, and whether it still takes applications. */
export type Posting = { code: string; id: JobId; details: JobDetails; open: boolean };

/**
 * The published job with this code. A draft is not public yet, so its code finds nothing; a
 * closed job still shows, and so does an open one with all the applications its budget allows,
 * which takes no more, as if closed (see Budgets).
 */
export async function findPosting(code: string): Promise<Posting> {
	if (!JOB_CODE.test(code)) notFound();
	const job = await models.jobs.getPublished(code);
	if (job === null) notFound();
	const [details, full] = await Promise.all([
		models.jobs.details(job.orgId, job.id),
		models.budgets.isFull(job.id),
	]);
	if (details === null) notFound();
	return { code, id: job.id, details, open: job.status === "open" && !full };
}

/**
 * Where a visitor is on the way to an application:
 *   - "signUp": signed out; they create a candidate account, and come back to the job after;
 *   - "onboard": a candidate without a profile yet; they make it, and come back after;
 *   - "apply": a candidate with a profile; they pick the CV to send, from their list;
 *   - "applied": they applied; when, and the link to where their application stands.
 */
export type Step =
	| { name: "signUp" | "onboard"; href: string }
	| { name: "apply"; cvs: Cv[] }
	| { name: "applied"; id: ApplicationId; appliedAt: number };

/**
 * The candidate's step for the job. A closed job takes no new applications, so only "applied"
 * shows on it: a candidate who applied still follows their application there. Null for a closed
 * job they did not apply to.
 */
export async function candidateStep(userId: UserId, posting: Posting): Promise<Step | null> {
	if ((await models.candidates.get(userId)) === null) {
		const href = route("cOnboarding", {}, { query: { job: posting.code } });
		return whileOpen(posting, { name: "onboard", href });
	}
	const application = await models.applications.get(userId, posting.id);
	if (application !== null) {
		return { name: "applied", id: application.id, appliedAt: application.createdAt };
	}
	return whileOpen(posting, { name: "apply", cvs: await models.cvs.list(userId) });
}

/** A signed-out visitor's step: their account to create, while the job takes applications. */
export function signUpStep(posting: Posting): Step | null {
	return whileOpen(posting, { name: "signUp", href: route("join", { code: posting.code }) });
}

/** The step, while the job takes applications; none once it is closed. */
function whileOpen(posting: Posting, step: Step): Step | null {
	if (!posting.open) return null;
	return step;
}
