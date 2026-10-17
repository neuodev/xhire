import { type ActivityOptions, proxyActivities } from "@temporalio/workflow";

import type * as activities from "@/activities";

/**
 * The activities the application workflow calls, in groups by how long they take and how
 * often they may be tried again. A failure an activity marks non-retryable (a refused
 * request, a payload we do not read) ends the attempts at once, whatever the policy.
 */

/** Reading and writing D1: quick, and a failure is passing. */
const DATABASE: ActivityOptions = {
	startToCloseTimeout: "30 seconds",
	retry: {
		maximumAttempts: 5,
		initialInterval: "1 second",
		backoffCoefficient: 2,
		maximumInterval: "30 seconds",
	},
};

/**
 * Running a scraper on Apify, which holds the request open while the actor runs, up to 5
 * minutes; a blocked or overloaded scraper is worth a few more tries, well spaced.
 */
const SCRAPING: ActivityOptions = {
	startToCloseTimeout: "6 minutes",
	retry: {
		maximumAttempts: 4,
		initialInterval: "10 seconds",
		backoffCoefficient: 2,
		maximumInterval: "2 minutes",
	},
};

/** Fetching the photo and asking Clef: seconds, usually. */
const JUDGING: ActivityOptions = {
	startToCloseTimeout: "2 minutes",
	retry: {
		maximumAttempts: 5,
		initialInterval: "5 seconds",
		backoffCoefficient: 2,
		maximumInterval: "1 minute",
	},
};

/**
 * Fetching the CV from R2 and reading its PDF: seconds, for a file of at most 5 MB. A PDF that
 * cannot be read is an answer, not a failure, so only a passing one (R2 unreachable) is tried
 * again.
 */
const READING: ActivityOptions = {
	startToCloseTimeout: "2 minutes",
	retry: {
		maximumAttempts: 5,
		initialInterval: "5 seconds",
		backoffCoefficient: 2,
		maximumInterval: "1 minute",
	},
};

/**
 * Reading GitHub: a few requests of seconds each. A rate limit, or a query GitHub gave up on
 * after its 10 seconds, passes, so it is worth a few more tries, well spaced.
 */
const GITHUB: ActivityOptions = {
	startToCloseTimeout: "2 minutes",
	retry: {
		maximumAttempts: 5,
		initialInterval: "10 seconds",
		backoffCoefficient: 2,
		maximumInterval: "2 minutes",
	},
};

/**
 * Holding a stage's price from the organisation's credit. A failure is passing (D1), the credit
 * falling short (InsufficientCredit), which passes once the organisation tops up, or the job's
 * budget for the stage taken (BudgetReached), which passes once the recruiter raises it: tried
 * again without end, a minute apart at first, then at most an hour, so the application waits.
 * Retries add nothing to the run's history while it waits.
 */
const CREDIT: ActivityOptions = {
	startToCloseTimeout: "30 seconds",
	// No maximumAttempts: Temporal tries again without limit.
	retry: {
		initialInterval: "1 minute",
		backoffCoefficient: 2,
		maximumInterval: "1 hour",
	},
};

export const { loadApplication, saveScreening, recordUsage, settleCharge, cancelCharge } =
	proxyActivities<typeof activities>(DATABASE);

export const { holdCharge } = proxyActivities<typeof activities>(CREDIT);

export const { readGithubProfile, readGithubRepository } =
	proxyActivities<typeof activities>(GITHUB);

export const { readCv } = proxyActivities<typeof activities>(READING);

export const { scrapeLinkedinProfile, scrapeLinkedinPosts, scrapeLinkedinComments } =
	proxyActivities<typeof activities>(SCRAPING);

export const {
	judgeLinkedin,
	judgeCv,
	pickGithubRepositories,
	judgeGithubRepository,
	judgeGithubPullRequests,
} = proxyActivities<typeof activities>(JUDGING);
