/**
 * How far an applicant got: their stage, where they stand in it, and since when, as D1 works
 * them out (models/progress.ts).
 */

import { STAGES } from "@xhire/common";
import { z } from "zod";

import type { Applicant, ApplicantDetails } from "@/schemas/applications";

/** Where an applicant stands within their stage, in the order the stages run. */
export const APPLICANT_STATES = [
	"reading",
	"analyzed",
	"flagged",
	"inviting",
	"uninvited",
	"invited",
	"started",
	"completed",
	"expired",
	"assigned",
	"opened",
	"submitted",
	"evaluated",
	"dormant",
] as const;

/** See APPLICANT_STATES. */
export type ApplicantState = (typeof APPLICANT_STATES)[number];

/** How a state stands: waiting on the candidate, under way, done, or stopped. */
export const APPLICANT_STATUSES = ["todo", "in-progress", "done", "stopped"] as const;

/** See APPLICANT_STATUSES. */
export type ApplicantStatus = (typeof APPLICANT_STATUSES)[number];

/** Each state's status. */
export const STATE_STATUSES: Record<ApplicantState, ApplicantStatus> = {
	reading: "in-progress",
	analyzed: "done",
	flagged: "stopped",
	inviting: "in-progress",
	uninvited: "stopped",
	invited: "todo",
	started: "in-progress",
	completed: "done",
	expired: "stopped",
	assigned: "todo",
	opened: "in-progress",
	submitted: "in-progress",
	evaluated: "done",
	dormant: "stopped",
};

/**
 * An applicant's stage, their state in it, and since when they are at it, in ms; null while
 * they wait for an interview's invitation, which has no time yet.
 */
export const ApplicantProgressSchema = z.strictObject({
	stage: z.enum(STAGES),
	state: z.enum(APPLICANT_STATES),
	since: z.int().nullable(),
});

/** See ApplicantProgressSchema. */
export type ApplicantProgress = z.infer<typeof ApplicantProgressSchema>;

/** A row of a job's applicants list. */
export type ListedApplicant = Applicant & { progress: ApplicantProgress };

/** Where an applicant stands in each stage; null for one with no sign of them. */
export const StageStatesSchema = z.record(z.enum(STAGES), z.enum(APPLICANT_STATES).nullable());

/** See StageStatesSchema. */
export type StageStates = z.infer<typeof StageStatesSchema>;

/**
 * An applicant's page: everything about them, how far they got, as their row says it, and where
 * they stand in each stage.
 */
export type ViewedApplicant = ApplicantDetails & {
	progress: ApplicantProgress;
	states: StageStates;
};
