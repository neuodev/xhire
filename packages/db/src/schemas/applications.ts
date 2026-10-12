import { UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { JobSchema } from "@/schemas/jobs";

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
	id: z.uuid(),
	jobId: z.uuid(),
	userId: UserIdSchema,
	cvId: z.uuid(),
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
