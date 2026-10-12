import { z } from "zod";

/**
 * What a candidate's Clerk account carries from the moment it exists. The candidate sign-up
 * hands it to Clerk, which creates the user with it in the same step, so no candidate account is
 * ever without its role. Recruiters carry no role: they are told apart by their organization.
 * Kept apart from candidate.ts, which is server-only, so the browser can read it too.
 */
export const CANDIDATE_METADATA = { role: "candidate" } as const;

const RoleMetadataSchema = z.strictObject({ role: z.literal(CANDIDATE_METADATA.role) });

export type Role = z.infer<typeof RoleMetadataSchema>["role"];

/**
 * The role a user's metadata names exactly, or null when it names none we know:
 *   { role: "candidate" }  → candidate
 *   {} (a recruiter)       → null
 *   { role: "admin" }      → null
 *   undefined (no user)    → null
 */
export function roleOf(metadata: unknown): Role | null {
	const parsed = RoleMetadataSchema.safeParse(metadata);
	if (!parsed.success) return null;
	return parsed.data.role;
}
