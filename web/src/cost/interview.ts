/**
 * Stage 4: the technical interview. A one-hour live video interview, technical and behavioural, run
 * by our LiveKit agent: speech-to-text → Claude → text-to-speech. It must be fluent in
 * Arabic, so we cost every interview as an Arabic one.
 *
 * The same agent holds the shorter screening call (call.ts), so the stage is built by
 * `buildCallStage()` from what differs between the two: how long, how much the agent knows going
 * in, and what Clef reads to evaluate it. Both run on the voice given
 * (`CallVoice`): the pipeline's models from @xhire/common (the agent's own by default, or the
 * simulator's pick), or one speech-to-speech model that hears and speaks itself, replacing step
 * 2's three. Everything else (talk, language) is shared and set once below. Our own
 * infrastructure (call servers, recordings, the engine) is left out: only the models are costed.
 *
 * How a call runs, per candidate:
 *   1. Before the call, one Claude call writes the plan from what we know of the
 *      candidate. Nobody waits on it: Batch API.
 *   2. During the call, speech-to-text transcribes the candidate, Claude answers and calls its
 *      tools request by request, and text-to-speech speaks its answers in an Egyptian Arabic
 *      voice, each at the pace a real interview measured (agent, SPOKEN_CHARACTERS_PER_MINUTE).
 *   3. After the call, Clef evaluates it, with no model writing a report first: it reads what the
 *      call is about (the job, the CV or the assessment, the plan, the interviewer's notes) and the
 *      transcript, and answers the rubric's questions, as the engine does
 *      (engine/src/interview/screening/state.ts, technical/state.ts): one request for the screening
 *      call, one per half for the technical interview.
 *   4. Claude writes the call's summary for the recruiter (summary.ts) from what the plan was
 *      written from, the plan and the transcript, and what Clef found: an estimate until it runs
 *      on real calls.
 *
 * The call itself is measured from a real interview where it says so; every other number below is
 * an assumption. Edit them here, and the simulator at /dev/pricing recomputes. Token counts are in
 * tokens.
 */

import { MODELS, type VoiceModels } from "@xhire/common";

import {
	buildClaudeItem,
	buildClefItem,
	buildConversationItem,
	buildFeeItem,
	buildSpeechConversationItem,
	type ConversationRequest,
	type LineItem,
	type Stage,
} from "@/cost/calc";
import {
	type ClaudeModel,
	type ClefModel,
	type SpeechModel,
	type SpeechRates,
	type SummaryModel,
	speechRateByModel,
	sttPriceByModel,
	ttsPriceByModel,
} from "@/cost/rates";
import { costSummary } from "@/cost/summary";

/**
 * What one kind of call is: everything that differs between the interview and the
 * screening call.
 */
export type VoiceCall = {
	/** The stage's name; its line items are named after it ("Technical interview plan"). */
	name: string;
	minutes: number;
	/** What the agent runs on: the pipeline's three models, or one speech-to-speech model. */
	voice: CallVoice;
	/** The plan's Claude call, in tokens. */
	plan: {
		/** What the plan is written from: the job, CV, LinkedIn, scorecards, reviews. */
		input: number;
		/** The plan: topics, questions and follow-ups, in order. */
		output: number;
		thinking: number;
	};
	/** The agent's prompt, in tokens: who it is, how to hold the call, the job, a CV summary, the plan. */
	prompt: number;
	/** Clef's requests evaluating the call once it is over (Evaluation). */
	evaluations: readonly Evaluation[];
	/** The Claude that writes the call's summary for the recruiter (summary.ts). */
	summarizer: SummaryModel;
	pricing: Stage["pricing"];
};

/**
 * One Clef request evaluating a call: what it reads besides the transcript (`context`: the job,
 * the CV or the assessment, the plan, the interviewer's notes), the share of the call's transcript it
 * reads (a technical interview's halves each read their own), and the questions it answers.
 */
export type Evaluation = {
	/** As the costs table names it: "Clef evaluation", "Clef: coding question". */
	name: string;
	/** In tokens. */
	context: number;
	/** Of the call's transcript, 0 to 1: the whole call is 1, the coding half of an hour 0.33. */
	share: number;
	questions: number;
};

/** Which model does what around the call; the call itself runs on `VoiceCall.voice`. */
const models: { plan: ClaudeModel; evaluation: ClefModel } = {
	plan: "claude-sonnet-5-5",
	evaluation: "clef",
};

/**
 * How the agent's Claude runs a call, measured on a real technical interview (application
 * e05283d7, 2026-11-10: claude-sonnet-5-5, 121 requests over 31.5 minutes, its `model_usage`
 * rows). A request is an answer to the candidate or a tool call (a section moved to, a note, lines
 * highlighted), so a call makes far more requests than exchanges. The screening call is assumed to
 * run at the same pace: its samples are too short or broken to measure.
 *
 *   pace (requests a minute)  121 / 31.5 = 3.84
 *   input              15,444 / 121 = 128 tokens a request, sent fresh
 *   output             24,110 / 121 = 199 a request, its thinking and tool calls included
 *   written            (80,539 − 15,106) / 120 = 545 a request after the first
 *   growth             (29,603 − 15,772) / 119 = 116 a request: the 2nd read 15,772, the last 29,603
 *
 * Priced so, the measured call comes to $0.737, against the $0.731 it was billed.
 */
const agent: { pace: number; request: ConversationRequest } = {
	pace: 3.84,
	request: { input: 128, output: 199, written: 545, growth: 116 },
};

/**
 * What text-to-speech speaks a minute of call, measured on the same interview: 3,137 text tokens in
 * and 15,627 audio tokens out over 31.5 minutes on gemini-3.8-flash-lite-tts, as characters at
 * Gemini's measured ratio (rates.ts: 98 text and 461 audio tokens for 249 characters), the two
 * agreeing within 6%:
 *   text   3,137 / 31.5 × 249 / 98 = 253; audio 15,627 / 31.5 × 249 / 461 = 268 → ~260
 */
const SPOKEN_CHARACTERS_PER_MINUTE = 260;

/** How a call sounds, whatever its length. */
const talk = {
	/** Share of the call each side speaks. */
	share: {
		/**
		 * The agent's, measured on the same interview: 15,627 audio tokens at 25 a second is 625
		 * seconds of the call's 1,890 → 0.33.
		 */
		agent: 0.33,
		/** The candidate's, assumed. The rest is silence: thinking, pauses. */
		candidate: 0.6,
	},
	/** How much is said a minute. */
	pace: {
		/** Speaking pace, in words per minute, assumed. */
		words: 120,
		/**
		 * Exchanges per minute, for a speech-to-speech model, assumed: the candidate speaks, the agent
		 * answers, ~1 every 70 seconds. The pipeline's Claude makes its measured requests instead (agent).
		 */
		turns: 50 / 60,
	},
};

/** Language. Arabic text takes ~1.5–2.5× the tokens of the same text in English. */
const language = {
	english: {
		/** Claude tokens per English word. */
		tokens: 1.3,
	},
	arabic: {
		/** Share of calls held in Arabic. All of them, to be safe: Arabic costs most. */
		share: 1,
		/** Arabic's tokens for the same text, as a multiple of English's. */
		multiplier: 2,
	},
};

/** Instructions cached across candidates, for the plan. */
const cache = {
	/** The plan's instructions, in tokens. */
	tokens: 2_000,
	/** Calls that share one cache write. The Batch API only caches on a best-effort basis. */
	calls: 10,
};

/** What a question adds to a Clef request, with its options or scale. */
const TOKENS_PER_QUESTION = 60;

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

const tokensPerWord =
	language.english.tokens * (1 + language.arabic.share * (language.arabic.multiplier - 1));

/**
 * How a call of `minutes` minutes goes, from `talk` and `language`. A 15-minute call:
 *   turns            15 × 50 / 60 = 12.5 → 13
 *   candidate words  15 × 0.6 × 120 = 1,080; agent words 15 × 0.33 × 120 = 594
 */
type Talked = {
	minutes: number;
	turns: number;
	/** What each side says, in words. */
	words: { candidate: number; agent: number };
};

/** Estimates what is said in a call of `minutes` minutes (see Talked). */
function estimateTalk(minutes: number): Talked {
	return {
		minutes,
		turns: Math.max(1, Math.round(minutes * talk.pace.turns)),
		words: {
			candidate: minutes * talk.share.candidate * talk.pace.words,
			agent: minutes * talk.share.agent * talk.pace.words,
		},
	};
}

/** Builds a voice call's stage: its line items for one candidate. */
export function buildCallStage(spec: VoiceCall): Stage {
	const talked = estimateTalk(spec.minutes);
	const transcriptTokens = (talked.words.candidate + talked.words.agent) * tokensPerWord;

	return {
		name: spec.name,
		items: [
			buildClaudeItem({
				name: `${spec.name} plan`,
				why: "Plan topics and questions from everything we know about the candidate.",
				model: models.plan,
				cache: { tokens: cache.tokens, candidates: cache.calls },
				tokens: spec.plan,
				batch: true,
				calls: 1,
			}),
			...buildVoiceItems({ voice: spec.voice, talked, prompt: spec.prompt }),
			...spec.evaluations.map((evaluation) =>
				buildEvaluationItem({ evaluation, transcriptTokens }),
			),
			costSummary({
				subject: "call",
				model: spec.summarizer,
				sources: spec.plan.input + spec.plan.output + transcriptTokens,
				findings: spec.evaluations.reduce((sum, { questions }) => sum + questions, 0),
			}),
		],
		pricing: spec.pricing,
	};
}

/**
 * Builds one Clef request evaluating the call: its context and its share of the transcript, then
 * its questions. The technical interview's review, 40 minutes of an hour's 17,410-token transcript:
 *   state  20,000 + 17,410 × 0.67 = 31,665 tokens, + 23 questions × 60
 */
function buildEvaluationItem({
	evaluation,
	transcriptTokens,
}: {
	evaluation: Evaluation;
	transcriptTokens: number;
}): LineItem {
	return buildClefItem({
		name: evaluation.name,
		why: "Read the call's transcript and what it was about, and answer the rubric's questions.",
		model: models.evaluation,
		tokens: {
			state: Math.round(evaluation.context + transcriptTokens * evaluation.share),
			question: TOKENS_PER_QUESTION,
		},
		questions: evaluation.questions,
		requests: 1,
	});
}

/**
 * What the call itself runs on, whichever: the pipeline's three models (`pipeline`), or one
 * speech-to-speech model that hears, thinks and speaks (`speech`).
 */
export type CallVoice =
	| { kind: "pipeline"; models: VoiceModels }
	| { kind: "speech"; model: SpeechModel };

/**
 * What the call's voice is given: who runs it, how the call went, and the agent's prompt, in
 * tokens.
 */
type VoiceInput = { voice: CallVoice; talked: Talked; prompt: number };

/**
 * Builds the line items of the call itself, on its voice:
 *   pipeline                   speech-to-text, Claude, text-to-speech
 *   speech, billed by minutes  one item, the minutes at its rate
 *   speech, billed in tokens   one item, the conversation in audio tokens (buildSpeechConversationItem)
 */
function buildVoiceItems({ voice, talked, prompt }: VoiceInput): LineItem[] {
	if (voice.kind === "pipeline") return buildPipelineItems({ voice: voice.models, talked, prompt });
	const rates = speechRateByModel[voice.model];
	if (rates.bills === "minutes")
		return [
			buildFeeItem({
				name: "Voice model",
				why: "Hear the candidate, hold the conversation and speak, in one model.",
				vendor: rates.vendor,
				price: rates.price,
				unit: "minute",
				uses: talked.minutes,
			}),
		];
	return [buildSpeechItem({ model: voice.model, rates, talked, prompt })];
}

/**
 * Builds a speech-to-speech model billed in tokens, over the call. It hears the candidate's track
 * for the whole call, silences included, as speech-to-text does, and speaks for the agent's share
 * of it.
 *
 *   gpt-realtime-2.1, 15 minutes, 13 turns:
 *     heard   15 × 600 / 13 = 692 tokens a turn
 *     spoken  15 × 0.33 × 1,200 / 13 = 457 tokens a turn
 */
function buildSpeechItem({
	model,
	rates,
	talked,
	prompt,
}: {
	model: SpeechModel;
	rates: Extract<SpeechRates, { bills: "tokens" }>;
	talked: Talked;
	prompt: number;
}): LineItem {
	const heardMinutes = talked.minutes;
	const spokenMinutes = talked.minutes * talk.share.agent;
	return buildSpeechConversationItem({
		name: "Voice model",
		why: "Hear the candidate, hold the conversation and speak, in one model.",
		model,
		vendor: rates.vendor,
		text: rates.text,
		audio: rates.audio,
		prompt,
		turns: talked.turns,
		turn: {
			heard: (heardMinutes * rates.heard) / talked.turns,
			spoken: (spokenMinutes * rates.spoken) / talked.turns,
			thinking: rates.thinking,
		},
	});
}

/**
 * Builds the pipeline's three models over the call, at the pace measured (agent,
 * SPOKEN_CHARACTERS_PER_MINUTE): speech-to-text listens to the whole call, Claude makes its
 * requests, text-to-speech speaks the agent's answers.
 *
 *   60 minutes: 60 × 3.84 = 230 requests; 60 × 260 = 15,600 characters spoken
 */
function buildPipelineItems({
	voice,
	talked,
	prompt,
}: {
	voice: VoiceModels;
	talked: Talked;
	prompt: number;
}): LineItem[] {
	const requests = Math.max(1, Math.round(talked.minutes * agent.pace));
	const spokenCharacters = talked.minutes * SPOKEN_CHARACTERS_PER_MINUTE;
	return [
		buildFeeItem({
			name: "Speech-to-text",
			why: "Transcribe the candidate live, Arabic with English tech terms.",
			vendor: MODELS[voice.stt].provider,
			price: sttPriceByModel[voice.stt],
			unit: "minute",
			uses: talked.minutes,
		}),
		buildConversationItem({
			name: "Agent",
			why: "Hold the conversation: listen, follow up, move through the plan.",
			model: voice.llm,
			prompt,
			requests,
			request: agent.request,
		}),
		buildFeeItem({
			name: "Text-to-speech",
			why: "Speak the agent's answers in an Egyptian Arabic voice.",
			vendor: MODELS[voice.tts].provider,
			price: ttsPriceByModel[voice.tts],
			unit: "1,000 characters",
			uses: spokenCharacters / CHARACTERS_PER_PRICE,
		}),
	];
}

/** Text-to-speech is priced per 1,000 characters. */
const CHARACTERS_PER_PRICE = 1_000;

/** Builds the one-hour technical interview on the given voice, its summary written by `summarizer`. */
export function buildInterviewStage({
	voice,
	summarizer,
}: {
	voice: CallVoice;
	summarizer: SummaryModel;
}): Stage {
	return buildCallStage({
		name: "Technical interview",
		minutes: 60,
		voice,
		summarizer,
		plan: {
			// The job, the assessment's instructions and a 200,000-character repository: 200,000 / 2.3.
			input: 87_000,
			output: 6_000,
			thinking: 8_000,
		},
		// With the plan's questions, the lines each shows, and the repository's paths: the first
		// request of the measured interview wrote 15,106 tokens to the cache.
		prompt: 15_100,
		// Assumed, as no technical interview has been evaluated yet: the review reads the job (1,500),
		// the assessment's instructions (2,000), the plan (6,000), the files its questions' lines are
		// in (10,000) and the notes (500), with the first two thirds of the call; the coding question
		// reads the job, the question, its reference and the candidate's solutions (5,000 in all) with
		// the last third. Questions: the review's ~6 things it tests and one per question asked (~17);
		// the coding question's 6 (engine/src/interview/technical/questions.ts).
		evaluations: [
			{ name: "Clef: review", context: 20_000, share: 2 / 3, questions: 23 },
			{ name: "Clef: coding question", context: 5_000, share: 1 / 3, questions: 6 },
		],
		pricing: { step: 5 },
	});
}
