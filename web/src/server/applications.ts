"use server";

import { CvIdSchema, type JobId, route } from "@xhire/common";
import { type Cv, JOB_CODE, models, type Salary, SalarySchema } from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import type { ProfileError } from "@/components/candidates/schema";
import { checkCv, type StoredCv, storeCv } from "@/server/uploads";
import { workflows } from "@/server/workflows";

/**
 * The candidate's server actions for applying to a job. Every export of a "use server" file is a
 * public endpoint the browser can call, so each re-checks the candidate, and nothing else is
 * exported from here.
 */

/**
 * Why an application did not go through: the job stopped taking applications ("closed": closed,
 * or it has all the applications its budget allows), or the CV picked is no longer on the
 * candidate's list ("cvGone"; removed from another tab, say).
 */
export type ApplyProblem = "closed" | "cvGone";

/** Checked again here, since anyone can call this action without the form. */
const ApplySchema = z.strictObject({
	code: z.string().regex(JOB_CODE),
	cvId: CvIdSchema,
	salary: SalarySchema,
});

/**
 * Applies the candidate to the job at `code` with one of their CVs and the salary they ask for,
 * tells the engine's job workflow (which starts the application's own, screening it), and takes them
 * to their application's page. Having applied already takes them there too, the first application
 * unchanged. Otherwise, why it did not go through.
 *
 * The application is saved before the workflow hears of it. Should Temporal fail, the action
 * throws and the candidate applies again: the application is the same one, and the workflow
 * hears of it this time, or changes nothing on an `applied` it already had.
 */
export async function apply(input: {
	code: string;
	cvId: string;
	salary: Salary;
}): Promise<ApplyProblem> {
	const { userId } = await requireCandidate();
	const { code, cvId, salary } = ApplySchema.parse(input);
	const job = await models.jobs.getPublished(code);
	if (job === null || job.status !== "open") return "closed";

	const application = await models.applications.apply({ userId, jobId: job.id, cvId, salary });
	if (application === null) return determineRefusal(job.id);
	await workflows().job.signal(job.id, "applied", { applicationId: application.id });
	revalidatePath(route("cJob", { code }));
	revalidatePath(route("cApplications"));
	redirect(route("cApplication", { id: application.id }));
}

/**
 * Why the application was refused: the job filled up its budget's applications, just now or
 * before ("closed"), or else the CV went ("cvGone").
 */
async function determineRefusal(jobId: JobId): Promise<ApplyProblem> {
	const full = await models.budgets.isFull(jobId);
	if (full) return "closed";
	return "cvGone";
}

/**
 * A CV uploaded from the apply form, to send with the application: added to the candidate's
 * list, or, when they already have that file under that name, the one on their list. Either way
 * it is the CV the form selects. Otherwise, what is wrong with the file.
 */
export async function uploadCv(data: FormData): Promise<{ cv: Cv } | { problem: ProfileError }> {
	const { userId } = await requireCandidate();
	const file = z.instanceof(File).parse(data.get("cv"));
	const problem = await checkCv(file);
	if (problem !== null) return { problem };

	const cv = await storeCv(userId, file, (stored) => addOrFindCv(userId, stored));
	if (cv === null) throw new Error(`${userId} should have the CV they just uploaded`);
	revalidatePath(route("cProfile"));
	return { cv };
}

/**
 * The CV stored, added to the candidate's list; or, when they already have that file under that
 * name, the one on their list.
 */
async function addOrFindCv(userId: Cv["userId"], { key, ...file }: StoredCv): Promise<Cv | null> {
	const added = await models.cvs.add({ userId, key, file });
	if (added !== null) return added;
	const cvs = await models.cvs.list(userId);
	const same = cvs.find((cv) => cv.sha256 === file.sha256 && cv.name === file.name);
	if (same === undefined) return null;
	return same;
}
