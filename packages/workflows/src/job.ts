import { ApplicationIdSchema, type JobId, JobIdSchema } from "@xhire/common";
import { z } from "zod";

import { ApplicationIdlePhaseSchema } from "@/application";

/**
 * The workflow above a job's applications: one run per job. It decides, in rounds, who is read and
 * who goes through each gate, then starts those applications' workflows and advances those chosen
 * (docs/job/gates.md).
 *
 * Like every workflow here, it is reached from outside only with signalWithStart: the first signal
 * starts the run, later ones go to the run already open. A signal can arrive twice (a retried
 * request), which changes nothing.
 */
export const JOB_WORKFLOW = "job";

/** One run per job: job-7c9e6679-…. */
export function jobWorkflowId(jobId: JobId): string {
	return `${JOB_WORKFLOW}-${jobId}`;
}

/**
 * What a run starts with: the job. A fresh run reads its applications from D1, so any run can be
 * terminated, and the next signal picks it up.
 */
export const JobArgsSchema = z.strictObject({ jobId: JobIdSchema });

export type JobArgs = z.infer<typeof JobArgsSchema>;

/**
 * What can happen to the job, each on its own signal, by its name, and what its payload carries,
 * parsed by the workflow before it is applied:
 *
 * - applied: a candidate applied to it; their application waits to be released, in the order they applied.
 * - resume: nothing happened; it only starts a run when none is open, which then picks up from D1.
 * - phase-reached: an application's workflow came to rest in this phase, and D1 already says so. Its
 *   version counts the application's reports, so the job can ignore one older than what it knows.
 * - credit-added: the organisation has more credit, so the job may afford more seats.
 * - advance-requested: someone moved this application on by hand, past the gates. Only the job tells an
 *   application to advance, so that where it stands, in the job's run and in D1, can never fall behind.
 * - application-deleted: the application is gone from D1, as development's delete does, so the job
 *   forgets it, and may give its seat to someone else.
 *
 *   signal "applied", payload { applicationId: "0b6f2c9e-…" }
 *   signal "credit-added", payload {}
 *   signal "advance-requested", payload { applicationId: "0b6f2c9e-…" }
 *   signal "application-deleted", payload { applicationId: "0b6f2c9e-…" }
 *   signal "phase-reached", payload {
 *     applicationId: "0b6f2c9e-…",
 *     phase: { name: "screening", sub: "dormant" },
 *     version: 3,
 *   }
 */
const SCHEMAS = {
	applied: z.strictObject({ applicationId: ApplicationIdSchema }),
	resume: z.strictObject({}),
	"phase-reached": z.strictObject({
		applicationId: ApplicationIdSchema,
		phase: ApplicationIdlePhaseSchema,
		version: z.number().int().min(1),
	}),
	"credit-added": z.strictObject({}),
	"advance-requested": z.strictObject({ applicationId: ApplicationIdSchema }),
	"application-deleted": z.strictObject({ applicationId: ApplicationIdSchema }),
};

/** A job signal's name: "applied", "resume". */
export type JobSignal = keyof typeof SCHEMAS;

/** What a job signal carries: JobSignalPayload<"applied"> is { applicationId }. */
export type JobSignalPayload<S extends JobSignal> = z.infer<(typeof SCHEMAS)[S]>;

/**
 * Each job signal's payload schema, by its name. Typed by signal, so the schema looked up for any
 * one signal parses to that signal's payload, as the workflow's handler and the client need.
 */
export const JOB_SIGNALS: {
	readonly [S in JobSignal]: z.ZodType<JobSignalPayload<S>>;
} = SCHEMAS;

/** Every job signal, by name. */
export const JOB_SIGNAL_NAMES: readonly JobSignal[] = [
	"applied",
	"resume",
	"phase-reached",
	"credit-added",
	"advance-requested",
	"application-deleted",
];
