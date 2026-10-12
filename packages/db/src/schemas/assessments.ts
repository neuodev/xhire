import { type OrgId, OrgIdSchema } from "@xhire/common";
import { z } from "zod";

export const ASSESSMENT_SOURCES = ["generated", "library", "external"] as const;

const shared = {
	id: z.uuid(),
	title: z.string(),
	focus: z.string(),
	instructions: z.string().nullable(),
	durationMinutes: z.int().positive().nullable(),
	createdAt: z.int(),
	updatedAt: z.int(),
};

/**
 * One variant per source, mirroring the table's CHECKs, so the type says which columns a
 * given source carries.
 */
export const AssessmentSchema = z.discriminatedUnion("source", [
	/** Generated for one organization's job; instructions arrive once generated. */
	z.strictObject({
		...shared,
		source: z.literal("generated"),
		orgId: OrgIdSchema,
		provider: z.null(),
		providerAssessmentId: z.null(),
	}),
	/** Our pre-built library, shared by every organization. */
	z.strictObject({
		...shared,
		source: z.literal("library"),
		orgId: z.null(),
		provider: z.null(),
		providerAssessmentId: z.null(),
	}),
	/** Hosted by another platform, which carries the instructions. */
	z.strictObject({
		...shared,
		source: z.literal("external"),
		orgId: OrgIdSchema,
		provider: z.string(),
		providerAssessmentId: z.string(),
	}),
]);

export type Assessment = z.infer<typeof AssessmentSchema>;

type Content = {
	title: string;
	focus: string;
	instructions?: string | null;
	durationMinutes?: number | null;
};

export type NewAssessment =
	| (Content & { source: "generated"; orgId: OrgId })
	| (Content & { source: "library" })
	| (Content & {
			source: "external";
			orgId: OrgId;
			provider: string;
			providerAssessmentId: string;
	  });

export type AssessmentPatch = Partial<Content>;
