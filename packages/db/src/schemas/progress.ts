/**
 * How far an applicant got: their stage, where they stand in it, and since when, as their
 * application's workflow saves them (Applications.saveProgress).
 */

import { ApplicationIdSchema, STAGES } from "@xhire/common";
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
export const STATUS_BY_STATE: Record<ApplicantState, ApplicantStatus> = {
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

/** An applicant's stage, their state in it, and since when they are at that stage, in ms. */
export const ApplicantProgressSchema = z.strictObject({
	stage: z.enum(STAGES),
	state: z.enum(APPLICANT_STATES),
	since: z.int(),
});

/** See ApplicantProgressSchema. */
export type ApplicantProgress = z.infer<typeof ApplicantProgressSchema>;

/** What a workflow says of an applicant; `since` follows from whether the stage moved. */
export const ApplicantStandingSchema = ApplicantProgressSchema.pick({ stage: true, state: true });

/** See ApplicantStandingSchema. */
export type ApplicantStanding = z.infer<typeof ApplicantStandingSchema>;

/** A row of a job's applicants list. */
export type ListedApplicant = Applicant & { progress: ApplicantProgress };

/**
 * Where an applicant last stood in each stage they reached, as the applications' `states` column
 * keeps it; a stage passed over or not reached has no key:
 *   { analysis: "analyzed", assessment: "assigned" } → screening passed over, technical not reached
 */
export const SavedStatesSchema = z.partialRecord(z.enum(STAGES), z.enum(APPLICANT_STATES));

/** See SavedStatesSchema. */
export type SavedStates = z.infer<typeof SavedStatesSchema>;

/**
 * Where an application sits in its job's list (Applications.neighboursForJob): the applications on
 * either side of it, and its place among them all.
 *   [a, b, c], at b → { previous: a, next: c, place: 2, total: 3 }
 *   [a, b, c], at a → { previous: undefined, next: b, place: 1, total: 3 }
 */
export const ApplicantNeighboursSchema = z.strictObject({
	/** The application above it; undefined for the first. */
	previous: ApplicationIdSchema.optional(),
	/** The application below it; undefined for the last. */
	next: ApplicationIdSchema.optional(),
	/** Its place in the list, from 1. */
	place: z.int().positive(),
	/** How many the list holds. */
	total: z.int().positive(),
});

/** See ApplicantNeighboursSchema. */
export type ApplicantNeighbours = z.infer<typeof ApplicantNeighboursSchema>;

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
