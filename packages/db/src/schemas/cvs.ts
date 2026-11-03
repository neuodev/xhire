import { CvIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

/** CVs are PDFs, up to 5 MB. */
export const CV_TYPE = "application/pdf";
export const CV_MAX_BYTES = 5 * 1024 * 1024;

/** A SHA-256 digest in lower-case hex: what tells two uploads of the same file apart from two files. */
export const SHA256 = /^[0-9a-f]{64}$/;

/** A CV file as uploaded, before it is stored: its name, size and content's hash. */
export const CvFileSchema = z.strictObject({
	name: z.string().min(1).max(255),
	size: z.number().int().positive().max(CV_MAX_BYTES),
	sha256: z.string().regex(SHA256),
});

export type CvFile = z.infer<typeof CvFileSchema>;

export const CvSchema = z.strictObject({
	id: CvIdSchema,
	userId: UserIdSchema,
	/** The object's key in the bucket. */
	key: z.string().min(1),
	...CvFileSchema.shape,
	/** Null only for a CV uploaded before CVs were hashed. */
	sha256: z.string().regex(SHA256).nullable(),
	createdAt: z.number().int(),
	/**
	 * When the candidate removed it from their list; null while it is on it (see
	 * migrations/0011_applications.sql).
	 */
	removedAt: z.number().int().nullable(),
});

export type Cv = z.infer<typeof CvSchema>;
