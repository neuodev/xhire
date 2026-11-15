/**
 * Applications: what a candidate sends a job, how the candidate's and the recruiter's pages read them,
 * how a recruiter narrows a job's applicants, and what the application workflow rebuilds its state from.
 */
import {
	ApplicationIdSchema,
	CvIdSchema,
	INTERVIEW_END_REASONS,
	InterviewIdSchema,
	JobIdSchema,
	LocationIdSchema,
	STAGES,
	UserIdSchema,
} from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { AssessmentSubmissionSchema } from "@/schemas/assessments";
import { CandidateProfileSchema } from "@/schemas/candidates";
import { InterviewSchema } from "@/schemas/interviews";
import { JobSchema } from "@/schemas/jobs";
import { ChosenLocationSchema } from "@/schemas/locations";
import { json, NameSchema } from "@/schemas/names";
import { APPLICANT_STATUSES, ApplicantProgressSchema, SavedStatesSchema } from "@/schemas/progress";
import { ChosenSkillSchema } from "@/schemas/skills";
import { TransactionFieldsSchema } from "@/schemas/transactions";

/**
 * An interview, as the application workflow rebuilds its Temporal state from it, by its status, so a
 * completed one always has its reason. Non-strict: the rest of the row stays out of the run's history.
 */
const StoredInterviewSchema = z.discriminatedUnion("status", [
	z.object({
		/** Invited, and not over: the candidate may still join. */
		status: z.literal("invited"),
		/** The interview. */
		id: InterviewIdSchema,
		/** When they were invited, in ms since the epoch. */
		invitedAt: z.number().int(),
		/** When its first question began; null before. */
		startedAt: z.number().int().nullable(),
		/** When they last left the call; null while they never have. */
		leftAt: z.number().int().nullable(),
	}),
	z.object({
		/** Over. */
		status: z.literal("completed"),
		/** The interview. */
		id: InterviewIdSchema,
		/** Why it ended. */
		endReason: z.enum(INTERVIEW_END_REASONS),
		/** Its final video's key; null until it is built. */
		video: z.string().min(1).nullable(),
	}),
	z.object({
		/** Over, with no question reached in time. */
		status: z.literal("dormant"),
		/** The interview. */
		id: InterviewIdSchema,
	}),
]);

/** See StoredInterviewSchema. */
export type StoredInterview = z.infer<typeof StoredInterviewSchema>;

/** A charge, as the application workflow rebuilds its Temporal state from it. */
const StoredChargeSchema = TransactionFieldsSchema.pick({ id: true, status: true, stage: true });

/** See StoredChargeSchema. */
export type StoredCharge = z.infer<typeof StoredChargeSchema>;

/** A SQL `exists` as D1 answers it, 0 or 1, read as a boolean. */
const ExistsSchema = z.union([z.literal(0), z.literal(1)]).transform((exists) => exists === 1);

/**
 * Everything in D1 the application workflow needs to rebuild its Temporal state after a restart, as
 * Applications.getFullState reads it in one query:
 *
 *   assessmentEvaluated column 1 → assessmentEvaluated: true
 *   charges column '[{"id":"…","status":"settled","stage":"assessment"}]' → charges: [{ id, … }]
 */
export const ApplicationFullStateSchema = z.strictObject({
	/** The application. */
	applicationId: ApplicationIdSchema,
	/** Its job. */
	jobId: JobIdSchema,
	/** Its charges, oldest first. */
	charges: jsonColumn(z.array(StoredChargeSchema)),
	/** The screening interview; null until invited. */
	screening: jsonColumn(StoredInterviewSchema).nullable(),
	/** The technical interview; null until invited. */
	technical: jsonColumn(StoredInterviewSchema).nullable(),
	/** The assessment's submission; null until assigned. */
	submission: jsonColumn(AssessmentSubmissionSchema).nullable(),
	/** Whether the assessment was evaluated. */
	assessmentEvaluated: ExistsSchema,
	/** Whether the screening interview was evaluated, a skipped report not counting. */
	screeningEvaluated: ExistsSchema,
	/** Whether the technical interview was evaluated, a skipped report not counting. */
	technicalEvaluated: ExistsSchema,
	/** Whether candidate analysis's score raised a flag. */
	flagged: ExistsSchema,
});

/** See ApplicationFullStateSchema. */
export type ApplicationFullState = z.infer<typeof ApplicationFullStateSchema>;

/** A phase as D1 keeps it for a move: its names are the workflows' to check (@xhire/workflows). */
const StoredPhaseSchema = z.strictObject({
	/** The phase: "analysis". */
	name: z.string().min(1),
	/** The sub-phase within it: "analyzed". */
	sub: z.string().min(1),
});

/** A move the job has ordered: where the application was seen, and where that leaves it. */
const StoredAdvanceSchema = z.strictObject({
	/** Where it was seen. */
	from: StoredPhaseSchema,
	/** Where the move leaves it. */
	to: StoredPhaseSchema,
});

/**
 * A move the job is about to order, written before it is sent:
 *   { applicationId, from: { name: "analysis", sub: "analyzed" }, to: { name: "screening", sub: "inviting" } }
 */
export const ReservedAdvanceSchema = StoredAdvanceSchema.extend({
	/** The application it moves. */
	applicationId: ApplicationIdSchema,
});

/** See ReservedAdvanceSchema. */
export type ReservedAdvance = z.infer<typeof ReservedAdvanceSchema>;

/** An application as a job's fresh run reads it: its full state, and how it last reported. */
export const JobApplicationStateSchema = ApplicationFullStateSchema.extend({
	/** How many times it has told the job where it stands; 0 before the first. */
	version: z.number().int().min(0),
	/** The move ordered that it has not reported on since; null for none. */
	advance: jsonColumn(StoredAdvanceSchema).nullable(),
});

/** See JobApplicationStateSchema. */
export type JobApplicationState = z.infer<typeof JobApplicationStateSchema>;

/** The most a candidate can ask for, in EGP a month: refuses a typo such as an extra zero. */
export const MAX_MONTHLY_SALARY = 1_000_000;

/** Whole pounds a month, from 1 to MAX_MONTHLY_SALARY. */
const AmountSchema = z.number().int().positive().max(MAX_MONTHLY_SALARY);

/** The salary a candidate asks for, in EGP a month. */
const salaryShape = {
	/** The least they ask for. */
	salaryMin: AmountSchema,
	/** The most they ask for. */
	salaryMax: AmountSchema,
};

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

/** See SalarySchema. */
export type Salary = z.infer<typeof SalarySchema>;

/**
 * A candidate's application to a job, with the CV and the salary they sent. The database checks
 * the salary's order, so reading it back needs only its shape.
 */
export const ApplicationSchema = z.strictObject({
	/** The application. */
	id: ApplicationIdSchema,
	/** The job applied to. */
	jobId: JobIdSchema,
	/** The candidate. */
	userId: UserIdSchema,
	/** The CV sent. */
	cvId: CvIdSchema,
	...salaryShape,
	...ApplicantProgressSchema.shape,
	/** Where it last stood in each stage it reached: { analysis: "analyzed", screening: "invited" }. */
	states: jsonColumn(SavedStatesSchema),
	/** When they applied, in ms since the epoch. */
	createdAt: z.number().int(),
});

/** See ApplicationSchema. */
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

/** See AppliedJobSchema. */
export type AppliedJob = z.infer<typeof AppliedJobSchema>;

/**
 * An application as the candidate's pages show it: with its job, and the name of the CV sent,
 * which stays even after the candidate removes that CV from their list.
 */
export const ApplicationViewSchema = z.strictObject({
	...ApplicationSchema.omit({ states: true }).shape,
	/** The job applied to. */
	job: AppliedJobSchema,
	/** The name of the CV sent. */
	cvName: z.string().min(1),
});

/** See ApplicationViewSchema. */
export type ApplicationView = z.infer<typeof ApplicationViewSchema>;

/**
 * An application as the candidate's list of them shows it: the view, and what says where it
 * stands, each null before its stage reaches it.
 */
export const ListedApplicationSchema = z.strictObject({
	...ApplicationViewSchema.shape,
	/** The screening interview. */
	screening: jsonColumn(InterviewSchema).nullable(),
	/** The assessment's submission. */
	submission: jsonColumn(AssessmentSubmissionSchema).nullable(),
	/** The technical interview. */
	technical: jsonColumn(InterviewSchema).nullable(),
});

/** See ListedApplicationSchema. */
export type ListedApplication = z.infer<typeof ListedApplicationSchema>;

/** Orders for a job's applicants: latest, most experienced or lowest salary first. */
export const APPLICANT_SORTS = ["newest", "experience", "salary"] as const;

/** One of APPLICANT_SORTS. */
export type ApplicantSort = (typeof APPLICANT_SORTS)[number];

/** Ranges of experience a filter keeps, the fewest years first (BOUNDS_BY_EXPERIENCE). */
export const EXPERIENCE_RANGES = ["0-2", "3-5", "6-9", "10-plus"] as const;

/** One of EXPERIENCE_RANGES. */
export type ExperienceRange = (typeof EXPERIENCE_RANGES)[number];

/** Ranges of the lowest monthly salary asked for a filter keeps, the lowest first (BOUNDS_BY_SALARY). */
export const SALARY_RANGES = ["under-10k", "10k-20k", "20k-30k", "30k-50k", "50k-plus"] as const;

/** One of SALARY_RANGES. */
export type SalaryRange = (typeof SALARY_RANGES)[number];

/** What a range keeps: from `min` up to `below`, not included. */
export type Bounds = {
	/** Its least value. */
	min: number;
	/** The value just above it; null for no upper end. */
	below: number | null;
};

/** Each experience range's years: "3-5" keeps 3, 4 or 5. */
export const BOUNDS_BY_EXPERIENCE: Record<ExperienceRange, Bounds> = {
	"0-2": { min: 0, below: 3 },
	"3-5": { min: 3, below: 6 },
	"6-9": { min: 6, below: 10 },
	"10-plus": { min: 10, below: null },
};

/**
 * Each salary range's lowest monthly salary asked for, in EGP: "10k-20k" keeps 10,000 to 19,999,
 * so asking 20K–30K is in "20k-30k".
 */
export const BOUNDS_BY_SALARY: Record<SalaryRange, Bounds> = {
	"under-10k": { min: 0, below: 10_000 },
	"10k-20k": { min: 10_000, below: 20_000 },
	"20k-30k": { min: 20_000, below: 30_000 },
	"30k-50k": { min: 30_000, below: 50_000 },
	"50k-plus": { min: 50_000, below: null },
};

/**
 * What a recruiter narrows a job's applicants to. Within a filter any value chosen will do;
 * across filters every one set must hold; an empty filter leaves that side open. So
 * { stages: ["assessment"], statuses: ["done"], experience: ["3-5", "6-9"] } keeps those whose
 * assessment was evaluated, with 3 to 9 years. A status keeps the states it holds
 * (STATUS_BY_STATE). A place keeps those living there and, for a governorate, in its districts:
 * Cairo keeps Nasr City. Who gave no experience is in no experience range.
 */
export const ApplicantFiltersSchema = z.strictObject({
	/** The stages kept. */
	stages: z.array(z.enum(STAGES)),
	/** How their states stand. */
	statuses: z.array(z.enum(APPLICANT_STATUSES)),
	/** Where they live. */
	places: z.array(LocationIdSchema),
	/** Their years of experience. */
	experience: z.array(z.enum(EXPERIENCE_RANGES)),
	/** The lowest monthly salary they ask for. */
	salary: z.array(z.enum(SALARY_RANGES)),
});

/** See ApplicantFiltersSchema. */
export type ApplicantFilters = z.infer<typeof ApplicantFiltersSchema>;

/** Every applicant. */
export const NO_APPLICANT_FILTERS: ApplicantFilters = {
	stages: [],
	statuses: [],
	places: [],
	experience: [],
	salary: [],
};

/**
 * A place a job's applicants live in, as their place filter lists it: a governorate, or a place
 * of the organization's own.
 */
export const ApplicantPlaceSchema = z.strictObject({
	/** The place. */
	id: LocationIdSchema,
	/** Its name, in Arabic and English. */
	name: json(NameSchema),
});

/** See ApplicantPlaceSchema. */
export type ApplicantPlace = z.infer<typeof ApplicantPlaceSchema>;

/** A row of a job's applicants list. Name, email and photo are the user's (models.users.byIds). */
export const ApplicantSchema = z.strictObject({
	...ApplicationSchema.omit({ cvId: true, stage: true, state: true, since: true, states: true })
		.shape,
	/** Where they live. */
	location: ChosenLocationSchema,
	/** Their years of experience, as they gave them. */
	experienceYears: CandidateProfileSchema.shape.experienceYears,
});

/** See ApplicantSchema. */
export type Applicant = z.infer<typeof ApplicantSchema>;

/** An applicant's page: the row, contacts, links, skills and the CV sent. */
export const ApplicantDetailsSchema = z.strictObject({
	...ApplicantSchema.shape,
	...CandidateProfileSchema.pick({ phone: true, github: true, linkedin: true, portfolio: true })
		.shape,
	/** Their skills, the strongest first. */
	skills: z.array(ChosenSkillSchema),
	/** The CV sent. */
	cvId: CvIdSchema,
	/** Its name. */
	cvName: z.string().min(1),
});

/** See ApplicantDetailsSchema. */
export type ApplicantDetails = z.infer<typeof ApplicantDetailsSchema>;
