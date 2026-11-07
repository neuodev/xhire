import { type ActivityOptions, proxyActivities } from "@temporalio/workflow";
import { MEDIA_TASK_QUEUE } from "@xhire/workflows";

import type * as activities from "@/activities";
import type * as video from "@/activities/video";

/**
 * The activities the application workflow calls, in groups by how long they take and how
 * often they may be tried again. A failure an activity marks non-retryable (a refused
 * request, a payload we do not read) ends the attempts at once, whatever the policy.
 */

/**
 * Reading and writing D1, or writing one object to the bucket: minutes at most on a busy production
 * worker, and a failure is passing.
 */
const DATABASE: ActivityOptions = {
	startToCloseTimeout: "2 minutes",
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
 * Fetching the CV from R2 and reading its PDF, or that and the screenings and texts a plan is
 * written from: seconds, for a file of at most 5 MB. A PDF that cannot be read is an answer, not
 * a failure, so only a passing one (R2 unreachable) is tried again.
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
 * Holding a stage's price from the organisation's credit. A failure is passing (D1), or the credit
 * falling short (InsufficientCredit), which passes once the organisation tops up: tried again without
 * end, a minute apart at first, then at most an hour, so the application waits. Retries add nothing to
 * the run's history while it waits.
 */
const CREDIT: ActivityOptions = {
	startToCloseTimeout: "2 minutes",
	// No maximumAttempts: Temporal tries again without limit.
	retry: {
		initialInterval: "1 minute",
		backoffCoefficient: 2,
		maximumInterval: "1 hour",
	},
};

/**
 * Cloning a submitted repository and bundling it into the bucket, or reading the bundle back:
 * seconds for most, minutes for one near the 200 MB a submission may be. A failure (the network,
 * GitHub, R2) is worth a few more tries, well spaced.
 */
const ARCHIVING: ActivityOptions = {
	startToCloseTimeout: "15 minutes",
	retry: {
		maximumAttempts: 3,
		initialInterval: "30 seconds",
		backoffCoefficient: 2,
		maximumInterval: "5 minutes",
	},
};

/** Sending an email through Cloudflare: seconds; a rate limit or an outage passes. */
const EMAIL: ActivityOptions = {
	startToCloseTimeout: "1 minute",
	retry: {
		maximumAttempts: 5,
		initialInterval: "10 seconds",
		backoffCoefficient: 2,
		maximumInterval: "2 minutes",
	},
};

/**
 * Asking Sonnet for the interview's plan: in development it answers in the same call, streamed, in
 * two to six minutes; in production the request only goes into a batch, in seconds. Each event
 * streamed is a heartbeat, so an answer as slow as 15 minutes finishes, and one that stalls stops
 * within the minute instead of holding the attempt. A rate limit or an overloaded API passes, so a
 * few more tries, well spaced.
 */
const PLANNING: ActivityOptions = {
	startToCloseTimeout: "15 minutes",
	heartbeatTimeout: "1 minute",
	retry: {
		maximumAttempts: 3,
		initialInterval: "30 seconds",
		backoffCoefficient: 2,
		maximumInterval: "5 minutes",
	},
};

/**
 * Collecting a batch's answer: each attempt asks whether the batch has ended, in seconds, and
 * throws the retryable BatchPending until it has. The retries are the poll, adding nothing to
 * the run's history: a minute after the request at first, then twice as long each time, at
 * most ten minutes apart, so a batch ending after 40 minutes is found at the 45th. Anthropic
 * answers a batch within 24 hours or expires it, so the attempts stop after 25.
 */
const BATCH: ActivityOptions = {
	startToCloseTimeout: "1 minute",
	scheduleToCloseTimeout: "25 hours",
	// No maximumAttempts: the schedule-to-close timeout ends them.
	retry: {
		initialInterval: "1 minute",
		backoffCoefficient: 2,
		maximumInterval: "10 minutes",
	},
};

/**
 * Telling the job where the application came to rest. Tried again without end while the server is
 * away: a signal the server accepted is safe, so sending until it is accepted is all the reliability
 * this needs.
 */
const SIGNALLING: ActivityOptions = {
	startToCloseTimeout: "1 minute",
	// No maximumAttempts: Temporal tries again without limit.
	retry: {
		initialInterval: "1 second",
		backoffCoefficient: 2,
		maximumInterval: "1 minute",
	},
};

/**
 * Reading an interview's room from LiveKit: seconds, and a failure is retried like any other. Once 5
 * attempts have waited 1 + 2 + 4 + 8 = 15 s, the room is unknown, and the next look tries again.
 */
const LIVEKIT: ActivityOptions = {
	startToCloseTimeout: "30 seconds",
	retry: {
		maximumAttempts: 5,
		initialInterval: "1 second",
		backoffCoefficient: 2,
		maximumInterval: "8 seconds",
	},
};

/**
 * Waiting for a call's recordings to finish: each attempt asks LiveKit, in seconds, and throws the
 * retryable RecordingsPending until none is running. The retries are the poll, adding nothing to the
 * run's history. Egress ends with the room and uploads in minutes, so a recording still running after
 * an hour is left out of the video.
 */
const RECORDINGS: ActivityOptions = {
	startToCloseTimeout: "1 minute",
	scheduleToCloseTimeout: "1 hour",
	// No maximumAttempts: the schedule-to-close timeout ends them.
	retry: {
		initialInterval: "10 seconds",
		backoffCoefficient: 2,
		maximumInterval: "5 minutes",
	},
};

/**
 * Rendering a final video, on the engine-media queue. Each step's time limit is the 15 minutes a
 * container lives, which a heartbeat cannot stand in for: it shows the process is alive, not that
 * ffmpeg moves. A container that stops mid-step misses its heartbeats, so the step soon runs on
 * another. Each step gives up after 3 hours, even with no engine-media worker to take it, so the
 * candidate is held at most:
 *   1 hour for the recordings + 3 hours × 5 steps (plan, slate, segments, audio, compose) = 16 hours
 */
const RENDERING: ActivityOptions = {
	taskQueue: MEDIA_TASK_QUEUE,
	startToCloseTimeout: "15 minutes",
	heartbeatTimeout: "1 minute",
	scheduleToCloseTimeout: "3 hours",
	retry: {
		maximumAttempts: 5,
		initialInterval: "30 seconds",
		backoffCoefficient: 2,
		maximumInterval: "5 minutes",
	},
};

/** Telling the job where the application came to rest. */
export const { signalPhaseReached } = proxyActivities<typeof activities>(SIGNALLING);

/** Reading an interview's room. */
export const { readInterviewRoom } = proxyActivities<typeof activities>(LIVEKIT);

/** Waiting for an interview's recordings to end. */
export const { awaitRecordings } = proxyActivities<typeof activities>(RECORDINGS);

/** Building an interview's final video, on the engine-media queue. */
export const { storeSlate, planVideo, renderSegment, renderAudio, composeVideo } =
	proxyActivities<typeof video>(RENDERING);

/** Reads and writes of D1 or the bucket, each a passing failure at worst. */
export const {
	loadApplication,
	readApplicationDbState,
	saveAnalysis,
	saveScore,
	recordUsage,
	readPendingCharge,
	settleCharge,
	cancelCharge,
	saveInterview,
	endInterview,
	readInterview,
	endExpiredInterview,
	markInterviewDormant,
	markInterviewLeft,
	saveInterviewEvaluation,
	saveVideo,
	storePlanPrompt,
	storePlan,
	storeTechnicalPlanPrompt,
	storeTechnicalPlan,
	parseAndSaveLinkedin,
	assignAssessment,
	markAssessmentDormant,
	saveEvaluation,
} = proxyActivities<typeof activities>(DATABASE);

/** Emailing the candidate about a stage. */
export const { sendAssessmentEmail, sendInterviewInvitation, sendInterviewReminder } =
	proxyActivities<typeof activities>(EMAIL);

/**
 * Moving a repository in and out of the bucket, or reading it back with what else the technical
 * interview's plan is written from, or what its evaluation reads.
 */
export const {
	archiveRepository,
	readSubmission,
	archiveHead,
	readTechnicalPlanSources,
	readTechnicalEvidence,
} = proxyActivities<typeof activities>(ARCHIVING);

/** Asking Sonnet for an interview's plan. */
export const { askForPlan, askForTechnicalPlan } = proxyActivities<typeof activities>(PLANNING);

/** Collecting a batched plan: the retries are the poll. */
export const { collectPlan, collectTechnicalPlan } = proxyActivities<typeof activities>(BATCH);

/** Holding a stage's price, waiting for as long as the credit falls short. */
export const { holdCharge } = proxyActivities<typeof activities>(CREDIT);

/** Reading GitHub. */
export const { readGithubProfile, readGithubRepository, archiveIssuesAndPulls } =
	proxyActivities<typeof activities>(GITHUB);

/** Reading the CV, what a plan is written from, and what an interview left to evaluate. */
export const { readCv, readPlanSources, readScreeningEvidence } =
	proxyActivities<typeof activities>(READING);

/** Running a scraper on Apify. */
export const { scrapeLinkedinProfile, scrapeLinkedinPosts, scrapeLinkedinComments } =
	proxyActivities<typeof activities>(SCRAPING);

/** Asking Clef about a candidate or their work. */
export const {
	judgeLinkedin,
	judgeCv,
	pickGithubRepositories,
	judgeGithubRepository,
	judgeGithubPullRequests,
	judgeScreening,
	judgeTechnical,
	judgeSubmission,
} = proxyActivities<typeof activities>(JUDGING);
