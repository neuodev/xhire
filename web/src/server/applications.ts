"use server";

import { route } from "@xhire/common";
import { type Cv, JOB_CODE, models } from "@xhire/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import type { ProfileError } from "@/components/candidates/schema";
import { checkCv, type StoredCv, storeCv } from "@/server/uploads";

// The candidate's server actions for applying to a job. Every export of a "use server" file is a
// public endpoint the browser can call, so each re-checks the candidate, and nothing else is
// exported from here.

// Why an application did not go through: the job stopped taking applications ("closed"), or the
// CV picked is no longer on the candidate's list ("cvGone"; removed from another tab, say).
export type ApplyProblem = "closed" | "cvGone";

const ApplySchema = z.strictObject({ code: z.string().regex(JOB_CODE), cvId: z.uuid() });

// Applies the candidate to the job at `code` with one of their CVs, and takes them to their
// application's page. Having applied already takes them there too: the first application
// stays, with the CV it was sent with. Otherwise, why it did not go through.
export async function apply(input: { code: string; cvId: string }): Promise<ApplyProblem> {
	const { userId } = await requireCandidate();
	const { code, cvId } = ApplySchema.parse(input);
	const job = await models.jobs.getPublished(code);
	if (job === null || job.status !== "open") return "closed";

	const application = await models.applications.apply({ userId, jobId: job.id, cvId });
	if (application === null) return "cvGone";
	revalidatePath(route("posting", { code }));
	revalidatePath(route("cApplications"));
	redirect(route("cApplication", { id: application.id }));
}

// A CV uploaded from the apply form, to send with the application: added to the candidate's
// list, or, when they already have that file under that name, the one on their list. Either way
// it is the CV the form selects. Otherwise, what is wrong with the file.
export async function uploadCv(data: FormData): Promise<{ cv: Cv } | { problem: ProfileError }> {
	const { userId } = await requireCandidate();
	const file = z.instanceof(File).parse(data.get("cv"));
	const problem = await checkCv(file);
	if (problem !== null) return { problem };

	const cv = await storeCv(userId, file, (stored) => addOrFind(userId, stored));
	if (cv === null) throw new Error(`${userId} should have the CV they just uploaded`);
	revalidatePath(route("cProfile"));
	return { cv };
}

// The CV stored, added to the candidate's list; or, when they already have that file under that
// name, the one on their list.
async function addOrFind(userId: Cv["userId"], { key, ...file }: StoredCv): Promise<Cv | null> {
	const added = await models.cvs.add({ userId, key, file });
	if (added !== null) return added;
	const cvs = await models.cvs.list(userId);
	const same = cvs.find((cv) => cv.sha256 === file.sha256 && cv.name === file.name);
	if (same === undefined) return null;
	return same;
}
