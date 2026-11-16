/**
 * A test call from the admin's playground (/admin/playground/call): a short system check with a member
 * of our team, which runs the whole system as an interview does (the voice agent's container, the
 * agent, Egress's recording, then the engine's render) without an application or a charge. The agent
 * greets the tester, says what the call is, asks a few short questions so both voices are recorded,
 * says goodbye, and ends the call itself with end-call. The call is kept in D1 from its start to its
 * close, and handed to the engine to render once it closed (playground/session.ts).
 */
import { llm } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import {
	INTERVIEW_TOPIC,
	prompt,
	section,
	type TaskMetadata,
	type VoiceSetup,
} from "@xhire/common";

import { safeTell } from "@/interview/tools";
import { trackPlaygroundSession } from "@/playground/session";
import type { Task } from "@/tasks";
import { address, LANGUAGES, language, speech, usesAudioTags } from "@/tasks/call";

/** How many questions the agent asks the tester: enough for both voices to be recorded a while. */
const QUESTION_COUNT = 3;

/** About how long the call takes, in minutes, greeting to goodbye. */
const CALL_MINUTES = 2;

/**
 * Who the agent is on the call. The shared sections (tasks/call.ts) speak of "the candidate", as every
 * other call is with one; here they mean the tester.
 */
const identity = section({
	body: `
		You are Xhire's voice agent, with no name of your own, on a short test call with a member of
		the Xhire team. The call checks that the whole system works: your voice, the recording, and the
		video made from it. No one is interviewed and nothing is judged. Wherever these instructions
		say the candidate, they mean the tester on this call.
	`,
});

/** The call's steps, from the greeting to end-call. */
const flow = section({
	title: "How the call goes",
	body: `
		The whole call takes about ${CALL_MINUTES} minutes.
		1. Open: greet the tester by their first name when you have it, and say this is a quick test
		   call of Xhire's voice agent, recorded to check that everything works.
		2. Ask ${QUESTION_COUNT} short, easy questions, one at a time, each answered in a few sentences,
		   so both voices are recorded: such as what they worked on today, something they learned
		   recently, and what they would like the voice agent to do better. Acknowledge each answer in a
		   word and move on; never dig in.
		3. Close: thank the tester, say the test call is done, and say goodbye. Then call end-call, and
		   say nothing more.
		- When the tester asks to stop, accept it at once: say goodbye, then call end-call.
		- Call end-call silently: never say you are about to.
	`,
});

/**
 * What Live's voice model is told about end-call, which it cannot call itself (tasks/live.ts says
 * why): to delegate it, in a line naming it, once it said goodbye. Any other model sees the tool.
 */
const liveVoiceRules = section.when(
	({ live }: { live: boolean }) => live,
	section({
		title: "Ending the call",
		body: `
			You cannot call tools yourself. Wherever these instructions say to call end-call, delegate
			it instead, in one plain line, "end-call", and never mention this to the tester. It closes
			the call, so never leave it out once you have said goodbye.
		`,
	}),
);

/** What Live's backend model is told: it holds end-call, and never speaks. */
const liveBackendRules = section({
	title: "Your job",
	body: `
		You end a short test call that a voice agent is holding, with your tool, and never speak to the
		tester. When a request names end-call, call it. Write nothing else of your own but a short result.
	`,
});

/** The voice model's prompt. */
const instructions = prompt(identity, speech, language, address, flow, liveVoiceRules);

/** The prompt of OpenAI Live's backend model, which holds end-call. */
const backendInstructions = prompt(liveBackendRules);

/** The backend model's prompt, on Live alone: any other model has none. */
function renderBackendPrompt(voice: VoiceSetup): string | undefined {
	if (voice.kind !== "live") return undefined;
	return backendInstructions.render();
}

/**
 * The tool the agent ends the call in `room` with, once it said goodbye. It tells the tester's page
 * the call ended, all covered, as an interview's end does (interview/tools.ts), so the page shows
 * it finished, with the way to its steps, rather than a call that dropped. Closing the session ends
 * the job, so the agent leaves the room; its close is what marks the call ended and hands it to the
 * engine (playground/session.ts).
 */
function buildEndCallTool(room: Room) {
	return llm.tool({
		name: "end-call",
		description:
			"End the test call, once you have said goodbye to the tester. Call it once; the call closes after it.",
		execute: async (_, { ctx }) => {
			await safeTell(room, {
				topic: INTERVIEW_TOPIC,
				message: { kind: "ended", reason: "covered" },
			});
			/**
			 * Closes once this turn is over, its goodbye said. Not from here: the close waits for the turn
			 * to play out, and the turn waits for this tool, so LiveKit throws SpeechHandleCircularWaitError.
			 */
			ctx.speechHandle.addDoneCallback(() => ctx.session.shutdown({ drain: true }));
			return { ended: true };
		},
	});
}

/** The playground call's task: its prompts and end-call, and its record kept from its start. */
export const playground: Task<TaskMetadata<"playground-call">> = {
	async prepare(ctx, { callId, deployment, locale, voice, caller }) {
		return {
			instructions: instructions.render({
				tags: usesAudioTags(voice),
				live: voice.kind === "live",
				language: LANGUAGES[locale],
				candidate: caller.name,
			}),
			backend: renderBackendPrompt(voice),
			opening: `Say only your words to the tester, nothing about this instruction. In ${LANGUAGES[locale]}, open the call as step 1 of "How the call goes" says.`,
			tools: [buildEndCallTool(ctx.room)],
			/** The call is joined once its session started, and kept until it closes. */
			onStart(session) {
				trackPlaygroundSession({
					session,
					callId,
					deployment,
					onClose: (closing) => ctx.addShutdownCallback(() => closing),
				});
			},
		};
	},
};
