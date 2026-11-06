import {
	ApplicationIdSchema,
	CvIdSchema,
	INTERVIEW_END_REASONS,
	InterviewIdSchema,
	JobIdSchema,
	UserIdSchema,
} from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { AssessmentSubmissionSchema } from "@/schemas/assessments";
import { CandidateProfileSchema } from "@/schemas/candidates";
import { InterviewSchema } from "@/schemas/interviews";
import { JobSchema } from "@/schemas/jobs";
import { ChosenLocationSchema } from "@/schemas/locations";
import { ChosenSkillSchema } from "@/schemas/skills";
import { TransactionFieldsSchema } from "@/schemas/transactions";

/**
 * An interview, as the application workflow rebuilds its Temporal state from it, by its status, so a
 * completed one always has its reason. Non-strict: the rest of the row stays out of the run's history.
 */
const StoredInterviewSchema = z.discriminatedUnion("status", [
	z.object({
		status: z.literal("invited"),
		id: InterviewIdSchema,
		invitedAt: z.number().int(),
		startedAt: z.number().int().nullable(),
		leftAt: z.number().int().nullable(),
	}),
	z.object({
		status: z.literal("completed"),
		id: InterviewIdSchema,
		endReason: z.enum(INTERVIEW_END_REASONS),
		video: z.string().min(1).nullable(),
	}),
	z.object({ status: z.literal("dormant"), id: InterviewIdSchema }),
]);

export type StoredInterview = z.infer<typeof StoredInterviewSchema>;

/** A charge, as the application workflow rebuilds its Temporal state from it. */
const StoredChargeSchema = TransactionFieldsSchema.pick({ id: true, status: true, stage: true });

export type StoredCharge = z.infer<typeof StoredChargeSchema>;

/**
 * Everything in D1 the application workflow needs to rebuild its Temporal state after a restart, as
 * Applications.getFullState reads it in one query: the application and its job; the charges, oldest
 * first; both interviews, null until invited; the assessment's submission, null until assigned;
 * whether the assessment and each interview were evaluated, a skipped report not counting; and
 * whether candidate analysis's score raised a flag:
 *
 *   assessmentEvaluated column 1 → assessmentEvaluated: true
 *   charges column '[{"id":"…","status":"settled","stage":"assessment"}]' → charges: [{ id, … }]
 */
export const ApplicationFullStateSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	jobId: JobIdSchema,
	charges: jsonColumn(z.array(StoredChargeSchema)),
	screening: jsonColumn(StoredInterviewSchema).nullable(),
	technical: jsonColumn(StoredInterviewSchema).nullable(),
	submission: jsonColumn(AssessmentSubmissionSchema).nullable(),
	assessmentEvaluated: z.union([z.literal(0), z.literal(1)]).transform((exists) => exists === 1),
	screeningEvaluated: z.union([z.literal(0), z.literal(1)]).transform((exists) => exists === 1),
	technicalEvaluated: z.union([z.literal(0), z.literal(1)]).transform((exists) => exists === 1),
	flagged: z.union([z.literal(0), z.literal(1)]).transform((exists) => exists === 1),
});

export type ApplicationFullState = z.infer<typeof ApplicationFullStateSchema>;

/** A phase as D1 keeps it for a move: its names are the workflows' to check (@xhire/workflows). */
const StoredPhaseSchema = z.strictObject({ name: z.string().min(1), sub: z.string().min(1) });

/** A move the job has ordered: where the application was seen, and where that leaves it. */
const StoredAdvanceSchema = z.strictObject({ from: StoredPhaseSchema, to: StoredPhaseSchema });

/**
 * A move the job is about to order, written before it is sent:
 *   { applicationId, from: { name: "analysis", sub: "analyzed" }, to: { name: "screening", sub: "inviting" } }
 */
export const ReservedAdvanceSchema = StoredAdvanceSchema.extend({
	applicationId: ApplicationIdSchema,
});

export type ReservedAdvance = z.infer<typeof ReservedAdvanceSchema>;

/**
 * An application as a job's fresh run reads it: its full state, how many times it has told the job where
 * it stands, 0 before the first, and the move ordered that it has not reported on since, null for none.
 */
export const JobApplicationStateSchema = ApplicationFullStateSchema.extend({
	version: z.number().int().min(0),
	advance: jsonColumn(StoredAdvanceSchema).nullable(),
});

export type JobApplicationState = z.infer<typeof JobApplicationStateSchema>;

/** The most a candidate can ask for, in EGP a month: refuses a typo such as an extra zero. */
export const MAX_MONTHLY_SALARY = 1_000_000;

/** Whole pounds a month, from 1 to MAX_MONTHLY_SALARY. */
const AmountSchema = z.number().int().positive().max(MAX_MONTHLY_SALARY);

const salaryShape = { salaryMin: AmountSchema, salaryMax: AmountSchema };

/**
 * The salary range a candidate asks for, in EGP a month. Equal ends are one figure; the maximum
 * is never below the minimum: 20000–30000 and 25000–25000 pass, 30000–20000 does not.
 */
export const SalarySchema = z
	.strictObject(salaryShape)
	.refine(({ salaryMin, salaryMax }) => salaryMax >= salaryMin, {
		path: ["salaryMax"],
		message: "salaryMax must be at least salaryMin",
	});

export type Salary = z.infer<typeof SalarySchema>;

/**
 * A candidate's application to a job, with the CV and the salary they sent. The database checks
 * the salary's order, so reading it back needs only its shape.
 */
export const ApplicationSchema = z.strictObject({
	id: ApplicationIdSchema,
	jobId: JobIdSchema,
	userId: UserIdSchema,
	cvId: CvIdSchema,
	...salaryShape,
	createdAt: z.number().int(),
});

export type Application = z.infer<typeof ApplicationSchema>;

/**
 * What an application's pages show of its job: enough to name it ("Senior Full Stack Engineer",
 * "Senior · Full-time · Hybrid"), link to it, and tell whether it still takes applications.
 */
export const AppliedJobSchema = JobSchema.pick({
	id: true,
	code: true,
	status: true,
	role: true,
	seniority: true,
	employmentType: true,
	workplace: true,
});

export type AppliedJob = z.infer<typeof AppliedJobSchema>;

/**
 * An application as the candidate's pages show it: with its job, and the name of the CV sent,
 * which stays even after the candidate removes that CV from their list.
 */
export const ApplicationViewSchema = z.strictObject({
	...ApplicationSchema.shape,
	job: AppliedJobSchema,
	cvName: z.string().min(1),
});

export type ApplicationView = z.infer<typeof ApplicationViewSchema>;

/**
 * An application as the candidate's list of them shows it: the view, and what says where it
 * stands, each null before its stage reaches it: the screening interview, the assessment's
 * submission, and the technical interview.
 */
export const ListedApplicationSchema = z.strictObject({
	...ApplicationViewSchema.shape,
	screening: jsonColumn(InterviewSchema).nullable(),
	submission: jsonColumn(AssessmentSubmissionSchema).nullable(),
	technical: jsonColumn(InterviewSchema).nullable(),
});

export type ListedApplication = z.infer<typeof ListedApplicationSchema>;

/** Orders for a job's applicants: latest, most experienced or lowest salary first. */
export const APPLICANT_SORTS = ["newest", "experience", "salary"] as const;

export type ApplicantSort = (typeof APPLICANT_SORTS)[number];

/** A row of a job's applicants list. Name, email and photo come from Clerk. */
export const ApplicantSchema = z.strictObject({
	...ApplicationSchema.omit({ cvId: true }).shape,
	location: ChosenLocationSchema,
	experienceYears: CandidateProfileSchema.shape.experienceYears,
	/** When the assessment's reminders gave up on them; null while they are not dormant. */
	dormantAt: AssessmentSubmissionSchema.shape.dormantAt,
});

export type Applicant = z.infer<typeof ApplicantSchema>;

/** An applicant's page: the row, contacts, links, skills (strongest first) and the CV sent. */
export const ApplicantDetailsSchema = z.strictObject({
	...ApplicantSchema.shape,
	...CandidateProfileSchema.pick({ phone: true, github: true, linkedin: true, portfolio: true })
		.shape,
	skills: z.array(ChosenSkillSchema),
	cvId: CvIdSchema,
	cvName: z.string().min(1),
});

export type ApplicantDetails = z.infer<typeof ApplicantDetailsSchema>;
