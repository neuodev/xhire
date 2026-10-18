import { log, setHandler } from "@temporalio/workflow";
import type { JobSnapshot } from "@xhire/db/schemas";
import { type AgentInput, AgentInputSchema } from "@xhire/workflows";

import { agentSignal } from "@/workflows/agent/signal";

/**
 * A message the recruiter sent, waiting for the agent to read it, with the job they were
 * looking at as they wrote it (null for none).
 */
export type Message = { id: string; text: string; jobId: string | null };

/**
 * What a run hands the next at continue-as-new: plain data, no methods, rebuilt into an
 * AgentState with `AgentState.from`.
 */
export type AgentRunState = {
	/** The place of the session's last event; the next one goes after it. */
	seq: number;
	/** Whether the session has its title. */
	named: boolean;
	/** The last job the session kept, as it was then; null before the first. */
	job: JobSnapshot | null;
	/** The messages waiting to be read, oldest first. */
	inbox: Message[];
	/** The ids of the messages taken, so one sent twice is taken once. */
	taken: string[];
};

/**
 * What the agent workflow knows. Inputs from the signal are applied at once (`receive`); the
 * main loop reads the messages waiting, and a tool call waiting for the recruiter reads their
 * decision.
 *
 *   const state = AgentState.initial();
 *   state.opened({ seq: 4, named: true, job: null });
 *   state.receive({ kind: "message", id, text: "Publish it", jobId });  // true: waiting
 *   state.receive({ kind: "message", id, text: "Publish it", jobId });  // false: taken already
 *   state.takeInbox();                       // [{ id, text: "Publish it", jobId }]
 *   state.keepsJob(snapshot);                // true: the first job the session sees
 *   state.keepsJob(snapshot);                // false: the same job, unchanged
 *   state.awaitDecision("toolu_01");
 *   state.receive({ kind: "decision", callId: "toolu_01", approved: true });  // true
 *   state.takeDecision();                    // true: approved
 *   state.next();                            // 5
 */
export class AgentState {
	private seqNow: number;
	private isNamed: boolean;
	private job: JobSnapshot | null;
	private inbox: Message[];
	private readonly taken: Set<string>;
	/** The tool call waiting for the recruiter, and their decision once it comes; null for none. */
	private awaiting: { callId: string; approved: boolean | null } | null = null;

	private constructor(data: AgentRunState) {
		this.seqNow = data.seq;
		this.isNamed = data.named;
		this.job = data.job;
		this.inbox = [...data.inbox];
		this.taken = new Set(data.taken);
	}

	/** A new run's state, before it has read where the session stands (`opened`). */
	static initial(): AgentState {
		return new AgentState({ seq: 0, named: false, job: null, inbox: [], taken: [] });
	}

	/** The state a previous run handed on. */
	static from(data: AgentRunState): AgentState {
		return new AgentState(data);
	}

	/** The plain data to hand the next run. */
	toObject(): AgentRunState {
		return {
			seq: this.seqNow,
			named: this.isNamed,
			job: this.job,
			inbox: [...this.inbox],
			taken: [...this.taken],
		};
	}

	/** Where the session stands in D1, as the run found it on start. */
	opened({ seq, named, job }: { seq: number; named: boolean; job: JobSnapshot | null }): void {
		this.seqNow = seq;
		this.isNamed = named;
		this.job = job;
	}

	/**
	 * Takes the recruiter's inputs from the session's signal, from now on: each checked against
	 * AgentInputSchema and applied (`receive`); one this build does not know, or one that changes
	 * nothing, is logged and dropped.
	 */
	setHandler(): void {
		setHandler(agentSignal, (input) => {
			const parsed = AgentInputSchema.safeParse(input);
			if (!parsed.success) {
				log.warn("Rejected an input the workflow does not know", { input });
				return;
			}
			if (!this.receive(parsed.data))
				log.info("Rejected an input that changes nothing", { input: parsed.data });
		});
	}

	/**
	 * Applies the recruiter's input if it changes something, and says whether it did: a message
	 * not taken before waits to be read; a decision on the call waiting for one is kept. A
	 * message sent twice, or a decision on another call, changes nothing.
	 */
	receive(input: AgentInput): boolean {
		switch (input.kind) {
			case "message":
				if (this.taken.has(input.id)) return false;
				this.taken.add(input.id);
				this.inbox.push({ id: input.id, text: input.text, jobId: input.jobId });
				return true;
			case "decision":
				if (this.awaiting?.callId !== input.callId || this.awaiting.approved !== null) return false;
				this.awaiting.approved = input.approved;
				return true;
		}
	}

	/** Whether a message is waiting to be read. */
	get hasMessages(): boolean {
		return this.inbox.length > 0;
	}

	/** The oldest message waiting, still waiting after; undefined when none is. */
	peek(): Message | undefined {
		return this.inbox.at(0);
	}

	/** The messages waiting, oldest first; none wait after. */
	takeInbox(): Message[] {
		const messages = this.inbox;
		this.inbox = [];
		return messages;
	}

	/**
	 * Whether the session should keep this job, as it is now, and notes it as kept: only when it
	 * differs from the last one kept, so a recruiter writing on the same page, the job unchanged,
	 * does not repeat it; a change to it, or another job, is kept again.
	 */
	keepsJob(snapshot: JobSnapshot): boolean {
		if (JSON.stringify(snapshot) === JSON.stringify(this.job)) return false;
		this.job = snapshot;
		return true;
	}

	/** Whether the session has its title. */
	get named(): boolean {
		return this.isNamed;
	}

	/** The session has its title. */
	markNamed(): void {
		this.isNamed = true;
	}

	/** The place for the session's next event. */
	next(): number {
		this.seqNow += 1;
		return this.seqNow;
	}

	/** A tool call now waits for the recruiter's decision. */
	awaitDecision(callId: string): void {
		this.awaiting = { callId, approved: null };
	}

	/** Whether the recruiter has decided on the call waiting for them. */
	get decided(): boolean {
		return this.awaiting !== null && this.awaiting.approved !== null;
	}

	/**
	 * Whether the recruiter approved the call that waited, which then waits no more. Anything but
	 * an approval refuses it: a refusal, or no decision at all (they wrote something else, or let
	 * it lapse).
	 */
	takeDecision(): boolean {
		const approved = this.awaiting?.approved === true;
		this.awaiting = null;
		return approved;
	}
}
