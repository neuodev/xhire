/**
 * Where an application stands: a phase, the stage it is at, and a sub-phase within it, each one word,
 * worked out by `state.determinePhase()` (state.ts). Some sub-phases have work to run, and the rest
 * wait for an event or the clock:
 *
 *   analysis    reading     work  reading their CV, LinkedIn and GitHub
 *
 *   screening   inviting    work  holding the charge, as the budget allows, writing the plan, inviting
 *   technical   uninvited   idle  no plan could be written, so the candidate was not invited
 *               invited     idle  the candidate may join until the invitation runs out
 *               settling    work  the agent ended it; recording that, and settling the charge
 *               cancelling  work  the invitation ran out first; recording that, and cancelling the charge
 *               completed   idle  over, and paid for
 *               expired     idle  over, and not paid for
 *
 *   assessment  inviting    work  assigning it, and emailing the candidate
 *               invited     idle  the candidate may open and submit it
 *               reminding   work  a reminder is due; emailing it
 *               lapsing     work  the last reminder went unanswered; marking the submission dormant
 *               dormant     idle  no more reminders; the candidate may still submit
 *               holding     work  they submitted; emailing their receipt, and holding the charge
 *               archiving   work  archiving their repository in the bucket
 *               evaluating  work  asking Clef about it, saving its report, and settling the charge
 *               evaluated   idle  the report is saved
 */

/** What an interview's run has left to do. */
type InterviewWork = "inviting" | "settling" | "cancelling";

/** What an interview's run waits in. */
type InterviewIdle = "uninvited" | "invited" | "completed" | "expired";

/** What the assessment's run has left to do. */
export type AssessmentWork =
	| "inviting"
	| "reminding"
	| "lapsing"
	| "holding"
	| "archiving"
	| "evaluating";

/** What the assessment's run waits in. */
export type AssessmentIdle = "invited" | "dormant" | "evaluated";

/** The phases with work to run. */
export type WorkPhase =
	| { name: "analysis"; sub: "reading" }
	| { name: "screening"; sub: InterviewWork }
	| { name: "assessment"; sub: AssessmentWork }
	| { name: "technical"; sub: InterviewWork };

/**
 * The phases with nothing to do but wait for the next event: the run sleeps in them until a
 * signal arrives, or until the deadline the state sets (an invitation running out, a reminder).
 */
export type IdlePhase =
	| { name: "screening"; sub: InterviewIdle }
	| { name: "assessment"; sub: AssessmentIdle }
	| { name: "technical"; sub: InterviewIdle };

export type ApplicationPhase = WorkPhase | IdlePhase;

/** The sub-phases that wait: the same in every phase that has them. */
const IDLE: ReadonlySet<ApplicationPhase["sub"]> = new Set<IdlePhase["sub"]>([
	"uninvited",
	"invited",
	"completed",
	"expired",
	"dormant",
	"evaluated",
]);

/** Whether the phase waits for an event rather than does work. */
export function isIdle(phase: ApplicationPhase): phase is IdlePhase {
	return IDLE.has(phase.sub);
}

/** Whether two phases are the same, as each is worked out afresh and never the same object. */
export function isSamePhase(one: ApplicationPhase, other: ApplicationPhase): boolean {
	return one.name === other.name && one.sub === other.sub;
}
