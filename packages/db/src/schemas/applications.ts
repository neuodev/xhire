import { UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { JobSchema } from "@/schemas/jobs";

// A candidate's application to a job, and the CV they sent with it (see
// migrations/0011_applications.sql).
export const ApplicationSchema = z.strictObject({
	id: z.uuid(),
	jobId: z.uuid(),
	userId: UserIdSchema,
	cvId: z.uuid(),
	createdAt: z.number().int(),
});

export type Application = z.infer<typeof ApplicationSchema>;

// What an application's pages show of its job: enough to name it ("Senior Full Stack Engineer",
// "Senior · Full-time · Hybrid"), link to it, and tell whether it still takes applications.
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

// An application as the candidate's pages show it: with its job, and the name of the CV sent,
// which stays even after the candidate removes that CV from their list.
export const ApplicationViewSchema = z.strictObject({
	...ApplicationSchema.shape,
	job: AppliedJobSchema,
	cvName: z.string().min(1),
});

export type ApplicationView = z.infer<typeof ApplicationViewSchema>;
