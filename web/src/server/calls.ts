"use server";

import { interviewStanding, models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";

import { requireApplication } from "@/auth/candidate";
import { toLocale } from "@/i18n/config";
import { agentConnection, agentMcp, type Connection } from "@/server/livekit";

/**
 * Voice calls with our agent about one of the candidate's applications. Public endpoints, so
 * each rechecks the owner; agentConnection parses the metadata.
 */

/**
 * The screening interview the candidate was invited to, while it is open (@xhire/db,
 * interviewStanding): the page offers the call only then, and this checks again, as the
 * invitation may run out with the page open. Marks the interview started at the first join;
 * joining again after a dropped call holds the same interview. The agent gets an MCP token for
 * this interview only, to read its plan and mark it as the call goes (server/interviews.ts).
 */
export async function connectScreening(applicationId: string): Promise<Connection> {
	const { userId } = await requireApplication(applicationId);
	const interview = await models.interviews.ofApplication({ applicationId, kind: "screening" });
	const now = Date.now();
	if (interview === null || interviewStanding(interview, now) !== "open")
		throw new Error("The screening interview is not open");
	await models.interviews.start({ id: interview.id, startedAt: now });
	return agentConnection(userId, {
		task: "screening-interview",
		applicationId,
		interviewId: interview.id,
		locale: toLocale(await getLocale()),
		mcp: await agentMcp({ task: "screening-interview", applicationId, interviewId: interview.id }),
	});
}

/** The technical interview, which no invitation gates yet. */
export async function connectTechnical(applicationId: string): Promise<Connection> {
	const { userId } = await requireApplication(applicationId);
	return agentConnection(userId, {
		task: "technical-interview",
		applicationId,
		locale: toLocale(await getLocale()),
	});
}
