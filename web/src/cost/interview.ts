/**
 * Stage 4: the technical interview. A one-hour live video interview, technical and behavioural, run
 * by our LiveKit agent: speech-to-text → Claude → text-to-speech. It must be fluent in
 * Arabic, so we cost every interview as an Arabic one.
 *
 * The same agent holds the shorter screening call (call.ts), so the stage is built by
 * `voiceCall()` from what differs between the two: how long, how much the agent knows going
 * in, how deep the report goes, how many rubric questions. Both run on the voice models
 * given (`VoiceModels` from @xhire/common: the agent's own by default, or the simulator's
 * pick). Everything else (servers, recording, language) is shared and set once below.
 *
 * How a call runs, per candidate:
 *   1. Before the call, one Claude call writes the plan from what we know of the
 *      candidate. Nobody waits on it: Batch API.
 *   2. During the call, speech-to-text transcribes the candidate, Claude answers turn by
 *      turn, and text-to-speech speaks Claude's answers in an Egyptian Arabic voice. The
 *      agent and LiveKit run on our own servers; LiveKit records both voices to R2.
 *   3. After the call, one Claude call reads the transcript and writes the report: what
 *      the candidate showed, with evidence, per criterion. Batch API again.
 *   4. Clef reads the job and the report and answers the rubric's questions.
 *
 * Every number below is an assumption: edit it here, and the simulator at
 * /dev/pricing recomputes. Token counts are in tokens.
 */

import type { VoiceModels } from "@xhire/common";

import { container, conversation, decide, fee, llm, type Stage } from "@/cost/calc";
import {
	type ClaudeModel,
	type ClefModel,
	monthly,
	r2,
	speechToText,
	textToSpeech,
} from "@/cost/rates";

/**
 * What one kind of call is: everything that differs between the interview and the
 * screening call.
 */
export type VoiceCall = {
	/** The stage's name; its line items are named after it ("Interview plan"). */
	name: string;
	minutes: number;
	/** The speech-to-text, LLM and text-to-speech the agent runs on. */
	voice: VoiceModels;
	plan: {
		/** What the plan is written from: the job, CV, LinkedIn, scorecards, reviews. */
		candidateTokens: number;
		/** Topics, questions and follow-ups, in order. */
		planTokens: number;
		thinkingTokens: number;
	};
	/** The agent's prompt: who it is, how to hold the call, the job, a CV summary, the plan. */
	promptTokens: number;
	report: {
		model: ClaudeModel;
		reportTokens: number;
		thinkingTokens: number;
	};
	/** Clef's rubric: a score per criterion plus yes/no knockouts. At most 64. */
	rubricQuestions: number;
	pricing: Stage["pricing"];
};

/** Which model does what around the call; the call itself runs on `VoiceCall.voice`. */
const models: { plan: ClaudeModel; scoring: ClefModel } = {
	plan: "claude-sonnet-5-5",
	scoring: "clef",
};

/** How a call sounds, whatever its length. */
const talk = {
	/** Share of the call the agent speaks: short questions and follow-ups. */
	agentTalkShare: 0.3,
	/** Share of the call the candidate speaks. The rest is silence: thinking, pauses. */
	candidateTalkShare: 0.6,
	/** Speaking pace, in words per minute. */
	wordsPerMinute: 120,
	/** Exchanges per minute: the candidate speaks, the agent answers. ~1 every 70 seconds. */
	turnsPerMinute: 50 / 60,
};

/** Language. Arabic text takes ~1.5–2.5× the tokens of the same text in English. */
const language = {
	/** Share of calls held in Arabic. All of them, to be safe: Arabic costs most. */
	arabicShare: 1,
	/** Claude tokens per English word. */
	tokensPerEnglishWord: 1.3,
	arabicTokenMultiplier: 2,
	/** Characters per spoken word, its space included: what text-to-speech bills. */
	charactersPerWord: 5.5,
};

/** Instructions cached across candidates, for the plan and the report. */
const cache = {
	planInstructionsTokens: 2_000,
	reportInstructionsTokens: 3_000,
	/** Calls that share one cache write. The Batch API only caches on a best-effort basis. */
	callsPerCacheWrite: 10,
};

/** Kept short: the candidate is waiting, so the agent answers at low effort. */
const thinkingTokensPerTurn = 100;

/** The job, as Clef reads it next to the report. */
const jobTokens = 1_500;
const tokensPerRubricQuestion = 60;

/** The recording: each voice on its own audio track, no video. */
const recording = {
	tracks: 2,
	/** Opus audio, in kilobits per second. */
	kilobitsPerSecond: 32,
	/** How long we keep it. */
	retentionMonths: 12,
};

/**
 * Our call servers: VPSs like the one in the fixed bills, each running LiveKit and the
 * agent for several calls at once.
 */
const servers = {
	/** Calls one server holds at once (~4 vCPU and 8 GB per 25; unverified). */
	sessionsPerServer: 25,
	/** Hours a month a server is busy: calls happen in working hours, ~22 days × 10. */
	busyHoursPerMonth: 220,
};

/** Share of calls we send twice: malformed output, timeouts, provider errors. */
const retryOverhead = 0.1;

/** The engine's container time per candidate: plan, schedule, collect, report. */
const engine = {
	seconds: 60,
	busyShare: 0.3,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

const tokensPerWord =
	language.tokensPerEnglishWord * (1 + language.arabicShare * (language.arabicTokenMultiplier - 1));

/** One call hour's share of a server's month. */
const serverUsdPerHour = monthly.vpsUsd / (servers.sessionsPerServer * servers.busyHoursPerMonth);

/** A voice call's stage: its line items for one candidate. */
export function voiceCall(spec: VoiceCall): Stage {
	const turns = Math.max(1, Math.round(spec.minutes * talk.turnsPerMinute));
	const candidateWords = spec.minutes * talk.candidateTalkShare * talk.wordsPerMinute;
	const agentWords = spec.minutes * talk.agentTalkShare * talk.wordsPerMinute;
	const transcriptTokens = (candidateWords + agentWords) * tokensPerWord;
	const spokenCharacters = agentWords * language.charactersPerWord;
	// Recording size: bits per second × seconds, over 8 bits a byte, in GB.
	const recordingGb =
		(recording.tracks * recording.kilobitsPerSecond * 1_000 * spec.minutes * 60) / 8 / 1e9;

	return {
		name: spec.name,
		items: [
			llm({
				name: `${spec.name} plan`,
				why: "Plan topics and questions from everything we know about the candidate.",
				model: models.plan,
				cachedPrefixTokens: cache.planInstructionsTokens,
				candidatesPerCacheWrite: cache.callsPerCacheWrite,
				inputTokens: spec.plan.candidateTokens,
				outputTokens: spec.plan.planTokens,
				thinkingTokens: spec.plan.thinkingTokens,
				batch: true,
				retryOverhead,
				callsPerCandidate: 1,
			}),
			fee({
				name: "Speech-to-text",
				why: "Transcribe the candidate live, Arabic with English tech terms.",
				usdPerUse: speechToText[spec.voice.stt].usdPerMinute,
				unit: "minute",
				usesPerCandidate: spec.minutes,
			}),
			conversation({
				name: "Agent",
				why: "Hold the conversation: listen, follow up, move through the plan.",
				model: spec.voice.llm,
				promptTokens: spec.promptTokens,
				turns,
				candidateTokensPerTurn: (candidateWords * tokensPerWord) / turns,
				answerTokensPerTurn: (agentWords * tokensPerWord) / turns,
				thinkingTokensPerTurn,
				retryOverhead,
			}),
			fee({
				name: "Text-to-speech",
				why: "Speak the agent's answers in an Egyptian Arabic voice.",
				usdPerUse: textToSpeech[spec.voice.tts].usdPer1000Characters,
				unit: "1,000 characters",
				usesPerCandidate: spokenCharacters / 1_000,
			}),
			fee({
				name: "Call servers",
				why: "Run LiveKit and the agent on our VPSs.",
				usdPerUse: serverUsdPerHour,
				unit: "call hour",
				usesPerCandidate: spec.minutes / 60,
			}),
			fee({
				name: "Recording",
				why: "Keep both voices in R2 for the hiring team and audits.",
				usdPerUse: r2.usdPerGbMonth,
				unit: "GB-month",
				usesPerCandidate: recordingGb * recording.retentionMonths,
			}),
			llm({
				name: `${spec.name} report`,
				why: "Read the transcript and write the evidence per criterion.",
				model: spec.report.model,
				cachedPrefixTokens: cache.reportInstructionsTokens,
				candidatesPerCacheWrite: cache.callsPerCacheWrite,
				inputTokens: transcriptTokens + spec.plan.planTokens,
				outputTokens: spec.report.reportTokens,
				thinkingTokens: spec.report.thinkingTokens,
				batch: true,
				retryOverhead,
				callsPerCandidate: 1,
			}),
			decide({
				name: "Clef scoring",
				why: "Score the report against the call's rubric.",
				model: models.scoring,
				stateTokens: jobTokens + spec.report.reportTokens,
				questions: spec.rubricQuestions,
				tokensPerQuestion: tokensPerRubricQuestion,
				retryOverhead,
				requestsPerCandidate: 1,
			}),
			container({
				name: "Engine",
				why: "Run the call's workflow around it.",
				instance: "basic",
				seconds: engine.seconds,
				busyShare: engine.busyShare,
			}),
		],
		pricing: spec.pricing,
	};
}

/** The one-hour interview on the given voice models. */
export function interviewCall(voice: VoiceModels): Stage {
	return voiceCall({
		name: "Interview",
		minutes: 60,
		voice,
		plan: {
			// The job, the assessment's instructions and a 200,000-character repository: 200,000 / 2.3.
			candidateTokens: 87_000,
			planTokens: 6_000,
			thinkingTokens: 8_000,
		},
		// With the plan's questions, the lines each shows, and the repository's paths.
		promptTokens: 15_000,
		report: {
			// The hiring decision rests on it, so our strongest model.
			model: "claude-opus-5-5",
			reportTokens: 2_000,
			thinkingTokens: 4_000,
		},
		// Technical and behavioural criteria, plus knockouts.
		rubricQuestions: 20,
		pricing: { roundUpToEgp: 5 },
	});
}
