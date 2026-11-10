/**
 * Stage 4: the technical interview. A one-hour live video interview, technical and behavioural, run
 * by our LiveKit agent: speech-to-text → Claude → text-to-speech. It must be fluent in
 * Arabic, so we cost every interview as an Arabic one.
 *
 * The same agent holds the shorter screening call (call.ts), so the stage is built by
 * `voiceCall()` from what differs between the two: how long, how much the agent knows going
 * in, how deep the report goes, how many rubric questions. Both run on the voice given
 * (`CallVoice`): the pipeline's models from @xhire/common (the agent's own by default, or the
 * simulator's pick), or one speech-to-speech model that hears and speaks itself, replacing step
 * 2's three. Everything else (talk, language) is shared and set once below. Our own
 * infrastructure (call servers, recordings, the engine) is left out: only the models are costed.
 *
 * How a call runs, per candidate:
 *   1. Before the call, one Claude call writes the plan from what we know of the
 *      candidate. Nobody waits on it: Batch API.
 *   2. During the call, speech-to-text transcribes the candidate, Claude answers turn by
 *      turn, and text-to-speech speaks Claude's answers in an Egyptian Arabic voice.
 *   3. After the call, one Claude call reads the transcript and writes the report: what
 *      the candidate showed, with evidence, per criterion. Batch API again.
 *   4. Clef reads the job and the report and answers the rubric's questions.
 *   5. Claude writes the call's summary for the recruiter (summary.ts) from what the plan was
 *      written from, the plan and the transcript, and what Clef found: an estimate until it runs
 *      on real calls.
 *
 * Every number below is an assumption: edit it here, and the simulator at
 * /dev/pricing recomputes. Token counts are in tokens.
 */

import { type LlmModel, MODELS, type VoiceModels } from "@xhire/common";

import {
	claudeItem,
	clefItem,
	conversationItem,
	feeItem,
	type LineItem,
	type Stage,
	speechConversationItem,
} from "@/cost/calc";
import {
	type ClaudeModel,
	type ClefModel,
	type SpeechModel,
	type SpeechRates,
	speechToSpeech,
	speechToText,
	textToSpeech,
} from "@/cost/rates";
import { costSummary } from "@/cost/summary";

/**
 * What one kind of call is: everything that differs between the interview and the
 * screening call.
 */
export type VoiceCall = {
	/** The stage's name; its line items are named after it ("Interview plan"). */
	name: string;
	minutes: number;
	/** What the agent runs on: the pipeline's three models, or one speech-to-speech model. */
	voice: CallVoice;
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
	/** The Claude that writes the call's summary for the recruiter (summary.ts). */
	summarizer: LlmModel;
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

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

const tokensPerWord =
	language.tokensPerEnglishWord * (1 + language.arabicShare * (language.arabicTokenMultiplier - 1));

/**
 * How a call of `minutes` minutes goes, from `talk` and `language`. A 15-minute call:
 *   turns            15 × 50 / 60 = 12.5 → 13
 *   candidate words  15 × 0.6 × 120 = 1,080; agent words 15 × 0.3 × 120 = 540
 */
type Talked = { minutes: number; turns: number; candidateWords: number; agentWords: number };

/** What is said in a call of `minutes` minutes (see Talked). */
function talkedIn(minutes: number): Talked {
	return {
		minutes,
		turns: Math.max(1, Math.round(minutes * talk.turnsPerMinute)),
		candidateWords: minutes * talk.candidateTalkShare * talk.wordsPerMinute,
		agentWords: minutes * talk.agentTalkShare * talk.wordsPerMinute,
	};
}

/** A voice call's stage: its line items for one candidate. */
export function voiceCall(spec: VoiceCall): Stage {
	const talked = talkedIn(spec.minutes);
	const transcriptTokens = (talked.candidateWords + talked.agentWords) * tokensPerWord;

	return {
		name: spec.name,
		items: [
			claudeItem({
				name: `${spec.name} plan`,
				why: "Plan topics and questions from everything we know about the candidate.",
				model: models.plan,
				cachedPrefixTokens: cache.planInstructionsTokens,
				candidatesPerCacheWrite: cache.callsPerCacheWrite,
				inputTokens: spec.plan.candidateTokens,
				outputTokens: spec.plan.planTokens,
				thinkingTokens: spec.plan.thinkingTokens,
				batch: true,
				callsPerCandidate: 1,
			}),
			...voiceItems({ voice: spec.voice, talked, promptTokens: spec.promptTokens }),
			claudeItem({
				name: `${spec.name} report`,
				why: "Read the transcript and write the evidence per criterion.",
				model: spec.report.model,
				cachedPrefixTokens: cache.reportInstructionsTokens,
				candidatesPerCacheWrite: cache.callsPerCacheWrite,
				inputTokens: transcriptTokens + spec.plan.planTokens,
				outputTokens: spec.report.reportTokens,
				thinkingTokens: spec.report.thinkingTokens,
				batch: true,
				callsPerCandidate: 1,
			}),
			clefItem({
				name: "Clef scoring",
				why: "Score the report against the call's rubric.",
				model: models.scoring,
				stateTokens: jobTokens + spec.report.reportTokens,
				questions: spec.rubricQuestions,
				tokensPerQuestion: tokensPerRubricQuestion,
				requestsPerCandidate: 1,
			}),
			costSummary({
				subject: "call",
				model: spec.summarizer,
				sources: spec.plan.candidateTokens + spec.plan.planTokens + transcriptTokens,
				findings: spec.rubricQuestions,
			}),
		],
		pricing: spec.pricing,
	};
}

/**
 * What the call itself runs on, whichever: the pipeline's three models (`pipeline`), or one
 * speech-to-speech model that hears, thinks and speaks (`speech`).
 */
export type CallVoice =
	| { kind: "pipeline"; models: VoiceModels }
	| { kind: "speech"; model: SpeechModel };

/** What the call's voice is given: who runs it, how the call went, and the agent's prompt. */
type VoiceInput = { voice: CallVoice; talked: Talked; promptTokens: number };

/**
 * The line items of the call itself, on its voice:
 *   pipeline                   speech-to-text, Claude, text-to-speech
 *   speech, billed by minutes  one item, the minutes at its rate
 *   speech, billed in tokens   one item, the conversation in audio tokens (speechConversationItem)
 */
function voiceItems({ voice, talked, promptTokens }: VoiceInput): LineItem[] {
	if (voice.kind === "pipeline")
		return pipelineItems({ voice: voice.models, talked, promptTokens });
	const rates = speechToSpeech[voice.model];
	if (rates.bills === "minutes")
		return [
			feeItem({
				name: "Voice model",
				why: "Hear the candidate, hold the conversation and speak, in one model.",
				vendor: rates.vendor,
				usdPerUse: rates.usdPerMinute,
				unit: "minute",
				usesPerCandidate: talked.minutes,
			}),
		];
	return [speechItem({ model: voice.model, rates, talked, promptTokens })];
}

/**
 * A speech-to-speech model billed in tokens, over the call. It hears the candidate's track for the
 * whole call, silences included, as speech-to-text does, and speaks for the agent's share of it.
 *
 *   gpt-realtime-2.1, 15 minutes, 13 turns:
 *     heard   15 × 600 / 13 = 692 tokens a turn
 *     spoken  15 × 0.3 × 1,200 / 13 = 415 tokens a turn
 */
function speechItem({
	model,
	rates,
	talked,
	promptTokens,
}: {
	model: SpeechModel;
	rates: Extract<SpeechRates, { bills: "tokens" }>;
	talked: Talked;
	promptTokens: number;
}): LineItem {
	const heardMinutes = talked.minutes;
	const spokenMinutes = talked.minutes * talk.agentTalkShare;
	return speechConversationItem({
		name: "Voice model",
		why: "Hear the candidate, hold the conversation and speak, in one model.",
		model,
		vendor: rates.vendor,
		text: rates.text,
		audio: rates.audio,
		promptTokens,
		turns: talked.turns,
		heardTokensPerTurn: (heardMinutes * rates.audioTokensPerMinute.heard) / talked.turns,
		spokenTokensPerTurn: (spokenMinutes * rates.audioTokensPerMinute.spoken) / talked.turns,
		thinkingTokensPerTurn: rates.thinkingTokensPerTurn,
	});
}

/**
 * The pipeline's three models over the call: speech-to-text listens to the whole call, Claude
 * answers each turn, text-to-speech speaks the agent's words.
 *
 *   15 minutes: 540 agent words × 5.5 = 2,970 characters spoken
 */
function pipelineItems({
	voice,
	talked,
	promptTokens,
}: {
	voice: VoiceModels;
	talked: Talked;
	promptTokens: number;
}): LineItem[] {
	const spokenCharacters = talked.agentWords * language.charactersPerWord;
	return [
		feeItem({
			name: "Speech-to-text",
			why: "Transcribe the candidate live, Arabic with English tech terms.",
			vendor: MODELS[voice.stt].provider,
			usdPerUse: speechToText[voice.stt].usdPerMinute,
			unit: "minute",
			usesPerCandidate: talked.minutes,
		}),
		conversationItem({
			name: "Agent",
			why: "Hold the conversation: listen, follow up, move through the plan.",
			model: voice.llm,
			promptTokens,
			turns: talked.turns,
			candidateTokensPerTurn: (talked.candidateWords * tokensPerWord) / talked.turns,
			answerTokensPerTurn: (talked.agentWords * tokensPerWord) / talked.turns,
			thinkingTokensPerTurn,
		}),
		feeItem({
			name: "Text-to-speech",
			why: "Speak the agent's answers in an Egyptian Arabic voice.",
			vendor: MODELS[voice.tts].provider,
			usdPerUse: textToSpeech[voice.tts].usdPer1000Characters,
			unit: "1,000 characters",
			usesPerCandidate: spokenCharacters / CHARACTERS_PER_PRICE,
		}),
	];
}

/** Text-to-speech is priced per 1,000 characters. */
const CHARACTERS_PER_PRICE = 1_000;

/** The one-hour interview on the given voice, its summary written by `summarizer`. */
export function interviewCall({
	voice,
	summarizer,
}: {
	voice: CallVoice;
	summarizer: LlmModel;
}): Stage {
	return voiceCall({
		name: "Interview",
		minutes: 60,
		voice,
		summarizer,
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
		pricing: { roundUpTo: 5 },
	});
}
