import { type OrgId, OrgIdSchema, type UserId, UserIdSchema } from "@xhire/common";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * Clerk's shape: a prefix and 27 base62 characters, e.g. `org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa`.
 * Fresh for every call, so every test works in its own organization.
 */
function clerkId(prefix: string): string {
	const bytes = crypto.getRandomValues(new Uint8Array(27));
	return prefix + Array.from(bytes, (byte) => BASE62.charAt(byte % BASE62.length)).join("");
}

export function newOrgId(): OrgId {
	return OrgIdSchema.parse(clerkId("org_"));
}

/** A SHA-256 in hex, as an uploaded file's: a different file every call. */
export function newSha256(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function newUserId(): UserId {
	return UserIdSchema.parse(clerkId("user_"));
}
