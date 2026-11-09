import { OrgIdSchema, UserIdSchema } from "@xhire/common";
import { type JobSnapshot, JobSnapshotSchema } from "@xhire/db/schemas";
import { type AgentArgs, AgentArgsSchema } from "@xhire/workflows";
import { z } from "zod";

import type { Reply } from "@/agent/tools/tool";

/**
 * The job a write shows the page (its reply's display), as the call left it; a write that shows
 * none fails the test.
 */
export function shownJob(reply: Reply<unknown>): JobSnapshot {
	return z.looseObject({ job: JobSnapshotSchema }).parse(reply.display).job;
}

/** A Clerk id's random part: 27 base62 characters. */
const CLERK_ID_LENGTH = 27;

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** A Clerk id with this prefix: org_2Z8sQ8…, fresh every call. */
function clerkId(prefix: string): string {
	const bytes = crypto.getRandomValues(new Uint8Array(CLERK_ID_LENGTH));
	return prefix + Array.from(bytes, (byte) => BASE62.charAt(byte % BASE62.length)).join("");
}

/**
 * A recruiter's new session, in `locale` (English unless asked), in an organisation of its own,
 * so every test works on its own data.
 */
export function session(locale: "ar" | "en" = "en"): AgentArgs {
	return AgentArgsSchema.parse({
		sessionId: crypto.randomUUID(),
		orgId: OrgIdSchema.parse(clerkId("org_")),
		userId: UserIdSchema.parse(clerkId("user_")),
		locale,
	});
}
