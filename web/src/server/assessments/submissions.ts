"use server";

import { ApplicationIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { checkRepository, type RepositoryProblem } from "@/server/repository";
import { workflows } from "@/server/workflows";

/**
 * The candidate's server actions for their assessment. Every export of a "use server" file is a
 * public endpoint the browser can call, so each re-checks the candidate, and nothing else is
 * exported from here.
 */

/**
 * Checked again here, since anyone can call this action without the form. The repository's
 * address loses the ending GitHub's pages and clone button add:
 *   "https://github.com/galal/rate-limiter.git/" → "https://github.com/galal/rate-limiter"
 */
const SubmitSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	repositoryUrl: z
		.string()
		.trim()
		.transform((url) => url.replace(/(\.git)?\/?$/, "")),
});

/**
 * Submits the candidate's repository for their application's assessment, once checked (see
 * checkRepository), and tells the engine's application workflow, which holds the stage's charge
 * and archives it. Otherwise, why it was refused.
 *
 * The submission is saved before the workflow hears of it. Should Temporal fail, the action
 * throws and the candidate submits again: the submission saved stays, as it is final, and the
 * workflow hears of it this time, or ignores an `assessment-submitted` it already had.
 *
 * It revalidates nothing: an action that does sends back the page it was called from rendered
 * anew, and the assessment's, once submitted, redirects to the application at once, before the
 * notice that it is in review shows over it (assessment/submission.tsx). Both pages read the
 * database on every request, so the next one opened shows the submission.
 */
export async function submitAssessment(input: {
	applicationId: string;
	repositoryUrl: string;
}): Promise<RepositoryProblem | null> {
	const { userId } = await requireCandidate();
	const { applicationId, repositoryUrl } = SubmitSchema.parse(input);
	const assigned = await models.assessments.submissions.readCandidateSubmission({
		userId,
		applicationId,
	});
	if (assigned === null) throw new Error(`${userId} has no assessment for ${applicationId}`);

	if (assigned.submission.submittedAt === null) {
		const problem = await checkRepository(repositoryUrl);
		if (problem !== null) return problem;
		const accepted = await models.assessments.submissions.submit({
			applicationId,
			repositoryUrl,
			submittedAt: Date.now(),
		});
		// The page opens it before showing the form, so only a call without the page is refused.
		if (!accepted) throw new Error(`The assessment for ${applicationId} is not open`);
	}
	await workflows().application.signal(applicationId, "assessment-submitted", {});
	return null;
}
