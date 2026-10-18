import { condition, log, makeContinueAsNewFunc, uuid4, workflowInfo } from "@temporalio/workflow";
import { safePromise } from "@xhire/common";
import type { AgentBlock, AgentEvent, JobSnapshot } from "@xhire/db/schemas";
import { AGENT_CONFIRM_TOOLS, type AgentArgs } from "@xhire/workflows";

import type { ToolOutcome } from "@/activities/agent";
import {
	askAgent,
	nameAgentSession,
	openAgentSession,
	recordUsage,
	runAgentTool,
	saveAgentEvents,
	snapshotJob,
} from "@/workflows/agent/activities";
import { type AgentRunState, AgentState, type Message } from "@/workflows/agent/state";
import { turnUsage } from "@/workflows/agent/usage";

/**
 * The agent workflow: one run per session at a time (@xhire/workflows, agent.ts). A finite state
 * machine:
 *
 * - The recruiter reaches it only through signalWithStart on AGENT_SIGNAL (signal.ts): their
 *   messages, and their decisions on calls that wait for one, which the state takes (state.ts).
 * - On start, it opens the session in D1 and finds where its events stand, so a new run of a
 *   session carries on after its last event.
 * - For the messages waiting, it keeps them as events, then asks the model for a turn, keeps
 *   the blocks it answers with (thinking, text, tool calls), runs its tool calls one by one, and
 *   asks again with their results, until the model answers without calling a tool. A call to
 *   publish, close or set a budget waits for the recruiter's decision first. A message sent
 *   meanwhile is read before the model's next turn.
 * - Every block is in D1 as soon as it happens (agent_events), which the page reads; the model
 *   is handed the session from there each turn.
 * - Quiet for QUIET_FOR, the run ends: the next message starts a new one. A long session
 *   continues as new when its history grows, or when a newer build of the engine is the target.
 */

/** What a run starts with: the session, and the state the previous run handed on. */
export type AgentRun = AgentArgs & { state?: AgentRunState };

/** Continues as new on the newest build, carrying the state. */
const continueOnNewestBuild = makeContinueAsNewFunc<typeof agent>({
	initialVersioningBehavior: "AUTO_UPGRADE",
});

/** How long a run waits for the recruiter's next message before it ends. */
const QUIET_FOR = "1 hour";

/** How long a call waits for the recruiter's decision before it counts as refused. */
const DECISION_WAIT = "1 day";

/** The most turns the model takes on its own for one message, so it can never loop forever. */
const MAX_TURNS = 25;

/** The longest title, in characters, before it is cut with an ellipsis. */
const TITLE_LENGTH = 60;

/** What the model reads of a call the recruiter refused, or let lapse. */
const REFUSED = "The recruiter declined this; nothing was done.";

export async function agent({ state: carried, ...args }: AgentRun): Promise<void> {
	const state = carried ? AgentState.from(carried) : AgentState.initial();
	state.setHandler();
	if (carried === undefined) state.opened(await openAgentSession({ args, now: Date.now() }));
	while (await nextMessages(args, state)) await respond(args, state);
}

/**
 * Waits for the recruiter's next messages, and says whether there are any: false once the
 * session has been quiet for QUIET_FOR, and the run ends. Before waiting, continues as new if
 * Temporal suggests it or a newer build is the target: only a waiting run can, with no turn half
 * done.
 */
async function nextMessages(args: AgentArgs, state: AgentState): Promise<boolean> {
	if (state.hasMessages) return true;
	const { continueAsNewSuggested, targetWorkerDeploymentVersionChanged } = workflowInfo();
	if (continueAsNewSuggested || targetWorkerDeploymentVersionChanged)
		await continueOnNewestBuild({ ...args, state: state.toObject() });
	return await condition(() => state.hasMessages, QUIET_FOR);
}

/**
 * Answers the messages waiting: names the session after its first, then gives the model turns
 * until it answers without calling a tool, reading any message sent meanwhile before each turn.
 */
async function respond(args: AgentArgs, state: AgentState): Promise<void> {
	await name(args, state);
	for (let turn = 0; turn < MAX_TURNS; turn += 1) {
		await keepMessages(args, state);
		const asked = await safePromise(askAgent(args));
		if (asked.errored()) {
			log.error("The model could not answer", { error: asked.error().message });
			return await keep(args, state, [{ kind: "error", reason: "failed" }]);
		}
		const answer = asked.unwrap();
		await recordUsage([turnUsage({ args, tokens: answer.tokens, now: Date.now() })]);
		await keep(args, state, answer.blocks);
		const calls = answer.blocks.flatMap((block) => (block.kind === "tool-call" ? [block] : []));
		if (calls.length === 0 && !state.hasMessages) return await answered(args, state, answer.blocks);
		for (const call of calls) await runCall(args, state, call);
	}
	await keep(args, state, [{ kind: "error", reason: "too-many-steps" }]);
}

/**
 * The model ended its turn: when it said nothing at all (a refusal, or running out of tokens
 * mid-thought), the turn ends in an error, so the page never waits on silence.
 */
async function answered(args: AgentArgs, state: AgentState, blocks: readonly AgentBlock[]) {
	if (blocks.some((block) => block.kind === "assistant-message")) return;
	await keep(args, state, [{ kind: "error", reason: "failed" }]);
}

/** Names the session after its first message, once. */
async function name(args: AgentArgs, state: AgentState): Promise<void> {
	const first = state.peek();
	if (state.named || first === undefined) return;
	await nameAgentSession({ sessionId: args.sessionId, title: titleOf(first) });
	state.markNamed();
}

/**
 * A session's title, from its first message: its first line, cut at TITLE_LENGTH.
 *   "Publish the Staff Engineer job\nThanks" → "Publish the Staff Engineer job"
 */
function titleOf({ text }: Message): string {
	const [line = ""] = text.trim().split("\n");
	if (line.length <= TITLE_LENGTH) return line.trim();
	return `${line.slice(0, TITLE_LENGTH).trimEnd()}…`;
}

/**
 * Keeps the messages waiting as the session's next events, each under its own id. A message
 * that came with a job brings it in first, as it is now, when it differs from the last job the
 * session kept: a new job, or the same one changed since.
 */
async function keepMessages(args: AgentArgs, state: AgentState): Promise<void> {
	for (const message of state.takeInbox()) {
		const job = await jobOf(args, message);
		const events: AgentEvent[] = [];
		if (job !== null && state.keepsJob(job))
			events.push(eventOf(args, state, { kind: "job", job }, uuid4()));
		events.push(eventOf(args, state, { kind: "user-message", text: message.text }, message.id));
		await saveAgentEvents(events);
	}
}

/** The job a message came with, as it is now; null for none, or one not the organisation's. */
async function jobOf(session: AgentArgs, { jobId }: Message): Promise<JobSnapshot | null> {
	if (jobId === null) return null;
	return await snapshotJob({ session, jobId });
}

/** Keeps the blocks as the session's next events, in order. */
async function keep(args: AgentArgs, state: AgentState, blocks: readonly AgentBlock[]) {
	if (blocks.length === 0) return;
	await saveAgentEvents(blocks.map((block) => eventOf(args, state, block, uuid4())));
}

/** The block as the session's next event, written now. */
function eventOf(args: AgentArgs, state: AgentState, block: AgentBlock, id: string): AgentEvent {
	return { id, sessionId: args.sessionId, seq: state.next(), block, createdAt: Date.now() };
}

/**
 * Runs one of the model's tool calls and keeps its result. A call that waits for the recruiter
 * runs only once they approve it: a refusal, a message sent instead, or no answer within
 * DECISION_WAIT refuses it, and the model reads that it was declined.
 */
async function runCall(
	args: AgentArgs,
	state: AgentState,
	call: Extract<AgentBlock, { kind: "tool-call" }>,
): Promise<void> {
	const { callId, tool } = call;
	if (AGENT_CONFIRM_TOOLS.includes(tool)) {
		state.awaitDecision(callId);
		await condition(() => state.decided || state.hasMessages, DECISION_WAIT);
		const approved = state.takeDecision();
		await keep(args, state, [{ kind: "decision", callId, approved }]);
		if (!approved)
			return await keep(args, state, [
				{ kind: "tool-result", callId, output: REFUSED, failed: true },
			]);
	}
	const outcome = await outcomeOf(args, call);
	await keep(args, state, [{ kind: "tool-result", callId, ...outcome }]);
}

/**
 * What the call gave back. One that still failed after its attempts (D1 unreachable) is the
 * model's to read too, so the turn goes on.
 */
async function outcomeOf(
	session: AgentArgs,
	{ tool, input }: Extract<AgentBlock, { kind: "tool-call" }>,
): Promise<ToolOutcome> {
	const ran = await safePromise(runAgentTool({ session, tool, input, id: uuid4() }));
	if (ran.errored()) {
		const { message } = ran.error();
		log.error("A tool failed", { tool, error: message });
		return { output: `The tool failed: ${message}`, failed: true };
	}
	return ran.unwrap();
}
