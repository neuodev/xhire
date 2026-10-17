"use server";

import { route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { BudgetFormSchema, toCaps } from "@/components/budgets/schema";

/**
 * The job budget's server actions. Every export of a "use server" file is a public endpoint the
 * browser can call, so each re-checks the recruiter and finds the job within their organization,
 * and nothing else is exported from here.
 */

/**
 * Saves the job's budget, every stage's cap at once, an empty field lifting its stage's, and
 * shows it on the job's page at once. Another organization's job, or none, is a 404. The form
 * checks the values before sending them, so values that do not check out here came from
 * elsewhere, and are an error.
 *
 *   { "candidate-analysis": "100", assessment: "15", others "" } → two caps
 */
export async function saveBudget({ jobId, form }: { jobId: string; form: unknown }): Promise<null> {
	const { orgId } = await requireRecruiter();
	const id = z.uuid().parse(jobId);
	const caps = toCaps(BudgetFormSchema.parse(form));
	if ((await models.budgets.set({ orgId, jobId: id, caps })) === null) notFound();
	revalidatePath(route("rJob", { id }));
	return null;
}
