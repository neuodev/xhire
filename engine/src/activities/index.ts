/**
 * Every Temporal activity the engine runs. Activities are ordinary code: they may do I/O
 * (HTTP calls, LLM requests, D1 queries), and Temporal retries them on failure. Anything
 * non-deterministic belongs here, never in a workflow.
 */
import { BUILD_ID } from "@/version";

export {
	askAgent,
	nameAgentSession,
	openAgentSession,
	runAgentTool,
	saveAgentEvents,
	viewPage,
} from "@/activities/agent";
export { saveAnalysis } from "@/activities/analysis";
export { loadApplication, readApplicationDbState, saveProgress } from "@/activities/application";
export {
	archiveHead,
	archiveIssuesAndPulls,
	archiveRepository,
	assignAssessment,
	judgeSubmission,
	markAssessmentDormant,
	readArchivedPlanFiles,
	readSubmission,
	saveEvaluation,
	sendAssessmentEmail,
} from "@/activities/assessment";
export { cancelCharge, holdCharge, readPendingCharge, settleCharge } from "@/activities/billing";
export { judgeCv, readCv } from "@/activities/cv";
export {
	judgeGithubPullRequests,
	judgeGithubRepository,
	pickGithubRepositories,
	readGithubProfile,
	readGithubRepository,
} from "@/activities/github";
export {
	askForPlan,
	awaitRecordings,
	collectPlan,
	endInterview,
	readPlanSources,
	saveInterview,
	saveVideo,
	sendInterviewInvitation,
	sendInterviewReminder,
	storePlan,
	storePlanPrompt,
} from "@/activities/interview";
export {
	endExpiredInterview,
	markInterviewDormant,
	markInterviewLeft,
	readInterview,
	readInterviewRoom,
} from "@/activities/interview/probe";
export {
	judgeScreening,
	readScreeningEvidence,
	saveInterviewEvaluation,
} from "@/activities/interview/screening";
export {
	askForTechnicalPlan,
	collectTechnicalPlan,
	judgeTechnical,
	readTechnicalEvidence,
	readTechnicalPlanSources,
} from "@/activities/interview/technical";
export {
	advanceApplications,
	decideNextRound,
	readJobDbState,
	signalApplications,
	signalPhaseReached,
} from "@/activities/job";
export {
	judgeLinkedin,
	parseAndSaveLinkedin,
	scrapeLinkedinComments,
	scrapeLinkedinPosts,
	scrapeLinkedinProfile,
} from "@/activities/linkedin";
export {
	failPlaygroundCall,
	markPlaygroundRecorded,
	readPlaygroundCall,
	savePlaygroundVideo,
} from "@/activities/playground";
export { saveScore } from "@/activities/scoring";
export { saveSummary } from "@/activities/summary";
export {
	askForAssessmentSummary,
	collectAssessmentSummary,
	readAssessmentSummarySources,
	storeAssessmentSummaryPrompt,
} from "@/activities/summary/assessment";
export {
	askForCvSummary,
	collectCvSummary,
	readCvSummarySources,
	storeCvSummaryPrompt,
} from "@/activities/summary/cv";
export {
	askForGithubSummary,
	collectGithubSummary,
	readGithubSummarySources,
	storeGithubSummaryPrompt,
} from "@/activities/summary/github";
export {
	askForLinkedinSummary,
	collectLinkedinSummary,
	readLinkedinSummarySources,
	storeLinkedinSummaryPrompt,
} from "@/activities/summary/linkedin";
export {
	askForScreeningSummary,
	collectScreeningSummary,
	readScreeningSummarySources,
	storeScreeningSummaryPrompt,
} from "@/activities/summary/screening";
export {
	askForTechnicalSummary,
	collectTechnicalSummary,
	readTechnicalSummarySources,
	storeTechnicalSummaryPrompt,
} from "@/activities/summary/technical";
export { recordUsage } from "@/activities/usage";

/**
 * Answers with the build that ran it: a smoke test of the whole path, Temporal → Worker
 * Controller → the containers Worker → container.
 */
export async function ping(name: string): Promise<string> {
	return `pong ${name} from build ${BUILD_ID}`;
}
