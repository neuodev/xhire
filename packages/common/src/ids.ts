import { z } from "zod";

/**
 * Users and organizations live in Clerk; we only hold their IDs. Branding makes them
 * distinct types, so a UserId cannot be passed where an OrgId is expected, and the only way
 * to get one from a plain string is through these schemas, which check it once.
 *
 * Clerk's format: a prefix and a base62 body, 31–32 characters in total today. Clerk does
 * not document the length, so it is bounded rather than pinned.
 */
export const OrgIdSchema = z
	.string()
	.regex(/^org_[0-9A-Za-z]{1,60}$/)
	.brand("OrgId");
export const UserIdSchema = z
	.string()
	.regex(/^user_[0-9A-Za-z]{1,59}$/)
	.brand("UserId");

export type OrgId = z.infer<typeof OrgIdSchema>;
export type UserId = z.infer<typeof UserIdSchema>;

export function asOrgId(value: string): OrgId | null {
	const parsed = OrgIdSchema.safeParse(value);
	return parsed.success ? parsed.data : null;
}

export function asUserId(value: string): UserId | null {
	const parsed = UserIdSchema.safeParse(value);
	return parsed.success ? parsed.data : null;
}
