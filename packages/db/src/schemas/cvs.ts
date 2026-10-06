import { UserIdSchema } from "@xhire/common";
import { z } from "zod";

// CVs are PDFs, up to 5 MB.
export const CV_TYPE = "application/pdf";
export const CV_MAX_BYTES = 5 * 1024 * 1024;

// A CV file as uploaded, before it is stored.
export const CvFileSchema = z.strictObject({
	name: z.string().min(1).max(255),
	size: z.number().int().positive().max(CV_MAX_BYTES),
});

export type CvFile = z.infer<typeof CvFileSchema>;

export const CvSchema = z.strictObject({
	id: z.uuid(),
	userId: UserIdSchema,
	// The object's key in the CVS bucket.
	key: z.string().min(1),
	...CvFileSchema.shape,
	createdAt: z.number().int(),
});

export type Cv = z.infer<typeof CvSchema>;
