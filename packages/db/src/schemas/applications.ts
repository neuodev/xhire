import { UserIdSchema } from "@xhire/common";
import { z } from "zod";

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
