import { newOrgId, newUserId } from "@xhire/common";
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

/**
 * A recruiter's new session, in `locale` (English unless asked), in an organisation of its own,
 * so every test works on its own data.
 */
export function session(locale: "ar" | "en" = "en"): AgentArgs {
	return AgentArgsSchema.parse({
		sessionId: crypto.randomUUID(),
		orgId: newOrgId(),
		userId: newUserId(),
		locale,
	});
}
