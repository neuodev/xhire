// Stage 3: the interview. A one-hour live voice interview, technical and behavioural, run
// by our LiveKit agent: speech-to-text → Claude → text-to-speech. It must be fluent in
// Arabic, so we cost every interview as an Arabic one.
//
// How it runs, per candidate:
//   1. Before the call, one Claude call writes the interview plan from the job, the CV
//      and the screening and assessment results. Nobody waits on it: Batch API.
//   2. During the call, Deepgram transcribes the candidate, Claude answers turn by turn,
//      and ElevenLabs speaks Claude's answers in an Egyptian Arabic voice. The agent and
//      LiveKit run on our own servers; LiveKit records both voices to R2.
//   3. After the call, one Claude call reads the transcript and writes the report: what
//      the candidate showed, with evidence, per criterion. Batch API again.
//   4. Clef reads the job and the report and answers the rubric's questions.
//
// Every number below is an assumption: edit it here, run `pnpm scripts cost`, and the
// report recomputes. Token counts are in tokens.

import { container, conversation, decide, fee, llm, type Stage } from "@/cost/calc";
import {
	type ClaudeModel,
	type ClefModel,
	deepgram,
	type ElevenlabsModel,
	elevenlabs,
	monthly,
	r2,
} from "@/cost/rates";

// Which model does what.
const models: {
	plan: ClaudeModel;
	interviewer: ClaudeModel;
	voice: ElevenlabsModel;
	report: ClaudeModel;
	scoring: ClefModel;
} = {
	plan: "claude-sonnet-5-5",
	// Live, so fast enough to answer within a second.
	interviewer: "claude-sonnet-5-5",
	// "multilingual-v2" sounds richer but is too slow for live turns.
	voice: "flash-v2-5",
	// The hiring decision rests on it, so our strongest model.
	report: "claude-opus-5-5",
	scoring: "clef",
};

// The hour.
const call = {
	minutes: 60,
	// Share of the hour the agent speaks: short questions and follow-ups.
	agentTalkShare: 0.3,
	// Share of the hour the candidate speaks. The rest is silence: thinking, pauses.
	candidateTalkShare: 0.6,
	// Speaking pace, in words per minute.
	wordsPerMinute: 120,
	// Exchanges: the candidate speaks, the agent answers. ~1 every 70 seconds.
	turns: 50,
};

// Language. Arabic text takes ~1.5–2.5× the tokens of the same text in English.
const language = {
	// Share of interviews held in Arabic. All of them, to be safe: Arabic costs most.
	arabicShare: 1,
	// Claude tokens per English word.
	tokensPerEnglishWord: 1.3,
	arabicTokenMultiplier: 2,
	// Characters per spoken word, its space included: what text-to-speech bills.
	charactersPerWord: 5.5,
};

// Step 1: the interview plan.
const plan = {
	// How to plan an interview, the plan's format. The same for every candidate: cached.
	instructionsTokens: 2_000,
	// Calls that share one cache write. The Batch API only caches on a best-effort basis.
	callsPerCacheWrite: 10,
	// The job, CV, LinkedIn, screening scorecard and digests, assessment review.
	candidateTokens: 8_500,
	// Topics, questions and follow-ups, in order.
	planTokens: 1_500,
	thinkingTokens: 2_000,
};

// Step 2: the interviewer.
const interviewer = {
	// Who it is, how to interview, the job, a CV summary, the plan.
	promptTokens: 7_000,
	// Kept short: the candidate is waiting, so the agent answers at low effort.
	thinkingTokensPerTurn: 100,
};

// Step 3: the report.
const report = {
	// How to write the report and its format, plus the job. Cached.
	instructionsTokens: 3_000,
	callsPerCacheWrite: 10,
	reportTokens: 2_000,
	thinkingTokens: 4_000,
};

// Step 4: Clef's rubric. A score per criterion, technical and behavioural, plus yes/no
// knockouts. At most 64.
const scoring = {
	jobTokens: 1_500,
	questions: 20,
	tokensPerQuestion: 60,
};

// The recording: each voice on its own audio track, no video.
const recording = {
	tracks: 2,
	// Opus audio, in kilobits per second.
	kilobitsPerSecond: 32,
	// How long we keep it.
	retentionMonths: 12,
};

// Our interview servers: VPSs like the one in the fixed bills, each running LiveKit and
// the agent for several interviews at once.
const servers = {
	// Interviews one server holds at once (~4 vCPU and 8 GB per 25; unverified).
	sessionsPerServer: 25,
	// Hours a month a server is busy: interviews happen in working hours, ~22 days × 10.
	busyHoursPerMonth: 220,
};

// Share of calls we send twice: malformed output, timeouts, provider errors.
const retryOverhead = 0.1;

// The engine's container time per candidate: plan, schedule, collect, report.
const engine = {
	seconds: 60,
	busyShare: 0.3,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

const tokensPerWord =
	language.tokensPerEnglishWord * (1 + language.arabicShare * (language.arabicTokenMultiplier - 1));
const candidateWords = call.minutes * call.candidateTalkShare * call.wordsPerMinute;
const agentWords = call.minutes * call.agentTalkShare * call.wordsPerMinute;
const transcriptTokens = (candidateWords + agentWords) * tokensPerWord;

// Deepgram listens to the candidate's track for the whole call, silences included.
const speechToTextUsdPerMinute = deepgram.usdPerMinute + deepgram.keytermUsdPerMinute;
const spokenCharacters = agentWords * language.charactersPerWord;

// Recording size: bits per second × seconds, over 8 bits a byte, in GB.
const recordingGb =
	(recording.tracks * recording.kilobitsPerSecond * 1_000 * call.minutes * 60) / 8 / 1e9;

// One interview hour's share of a server's month.
const serverUsdPerHour = monthly.vpsUsd / (servers.sessionsPerServer * servers.busyHoursPerMonth);

export const interview: Stage = {
	name: "Interview",
	items: [
		llm({
			name: "Interview plan",
			why: "Plan topics and questions from everything we know about the candidate.",
			model: models.plan,
			cachedPrefixTokens: plan.instructionsTokens,
			candidatesPerCacheWrite: plan.callsPerCacheWrite,
			inputTokens: plan.candidateTokens,
			outputTokens: plan.planTokens,
			thinkingTokens: plan.thinkingTokens,
			batch: true,
			retryOverhead,
			callsPerCandidate: 1,
		}),
		fee({
			name: "Speech-to-text",
			why: "Transcribe the candidate live, Arabic with English tech terms.",
			usdPerUse: speechToTextUsdPerMinute,
			unit: "minute",
			usesPerCandidate: call.minutes,
		}),
		conversation({
			name: "Interviewer",
			why: "Hold the conversation: listen, follow up, move through the plan.",
			model: models.interviewer,
			promptTokens: interviewer.promptTokens,
			turns: call.turns,
			candidateTokensPerTurn: (candidateWords * tokensPerWord) / call.turns,
			answerTokensPerTurn: (agentWords * tokensPerWord) / call.turns,
			thinkingTokensPerTurn: interviewer.thinkingTokensPerTurn,
			retryOverhead,
		}),
		fee({
			name: "Text-to-speech",
			why: "Speak the agent's answers in an Egyptian Arabic voice.",
			usdPerUse: elevenlabs[models.voice].usdPer1000Characters,
			unit: "1,000 characters",
			usesPerCandidate: spokenCharacters / 1_000,
		}),
		fee({
			name: "Interview servers",
			why: "Run LiveKit and the agent on our VPSs.",
			usdPerUse: serverUsdPerHour,
			unit: "interview hour",
			usesPerCandidate: call.minutes / 60,
		}),
		fee({
			name: "Recording",
			why: "Keep both voices in R2 for the hiring team and audits.",
			usdPerUse: r2.usdPerGbMonth,
			unit: "GB-month",
			usesPerCandidate: recordingGb * recording.retentionMonths,
		}),
		llm({
			name: "Interview report",
			why: "Read the transcript and write the evidence per criterion.",
			model: models.report,
			cachedPrefixTokens: report.instructionsTokens,
			candidatesPerCacheWrite: report.callsPerCacheWrite,
			inputTokens: transcriptTokens + plan.planTokens,
			outputTokens: report.reportTokens,
			thinkingTokens: report.thinkingTokens,
			batch: true,
			retryOverhead,
			callsPerCandidate: 1,
		}),
		decide({
			name: "Clef scoring",
			why: "Score the report against the job's interview rubric.",
			model: models.scoring,
			stateTokens: scoring.jobTokens + report.reportTokens,
			questions: scoring.questions,
			tokensPerQuestion: scoring.tokensPerQuestion,
			retryOverhead,
			requestsPerCandidate: 1,
		}),
		container({
			name: "Engine",
			why: "Run the interview workflow around the call.",
			instance: "basic",
			seconds: engine.seconds,
			busyShare: engine.busyShare,
		}),
	],
	pricing: {
		grossMargin: 0.7,
		roundUpToEgp: 5,
	},
};
