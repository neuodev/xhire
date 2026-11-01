import { section } from "@xhire/common";

/**
 * A call on OpenAI's Live model, whose tools work differently from every other model's. Its voice
 * model sees no tools: it only decides when to delegate, and a backend model behind it holds the
 * tools and calls them. So a prompt saying "call start-question" does nothing there, and without
 * being told to delegate the voice model never does: no question is marked, and the interview
 * never ends. So each gets what it needs, in the shape OpenAI and LiveKit's guides ask for:
 *
 *   voice    the task's whole prompt, plus liveVoiceRules: which moments to delegate, in a line
 *            naming the tool and what it needs. Any other model sees the tools itself, and goes
 *            without them.
 *   backend  a prompt of its own: liveBackendRules, and what the task's tools need. It never
 *            speaks, so it needs none of what the prompt says about holding a call.
 */

/** What Live's voice model is told about the tools its prompt names. */
export const liveVoiceRules = section.when(
	({ live }: { live: boolean }) => live,
	section({
		title: "Keeping the record",
		body: `
			You cannot call tools yourself. Wherever these instructions say to call start-question,
			finish-question, note or end-interview, delegate it instead, in one plain line naming it
			and what it needs, and never mention this to the candidate. Always delegate at these
			moments:
			- Just before you ask a question: "start-question <its id>".
			- Once a question is answered or you move on without it: "finish-question <its id> done"
			  or "finish-question <its id> skipped", then what the candidate said, in a sentence of
			  English.
			- Once you have said goodbye, for whatever reason the interview ended: "end-interview
			  covered", "end-interview out-of-time" or "end-interview candidate-asked". This closes
			  the call, so never leave it out; when the candidate says they must leave, say goodbye
			  and delegate it at once.
			Go on with the conversation while the work is done.
		`,
	}),
);

/** What Live's backend model is told, before what its tools need. */
export const liveBackendRules = section({
	title: "Your job",
	body: `
		You keep the record of an interview that an interviewer is holding, with your tools, and never
		speak to the candidate. Each request names a tool: call it, taking the question's id from the
		plan below, and what the candidate said from the request. Write nothing else of your own but a
		short result.

		When a tool refuses, put it right yourself and call it again: finish an earlier question as
		skipped before starting the next. end-interview must go through, as it closes the call: when
		it refuses over questions not finished, finish each as skipped, then call it again with the
		same reason.
	`,
});
