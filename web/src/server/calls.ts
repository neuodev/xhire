"use server";

import { AgentMetadataSchema, type CallTask } from "@xhire/common";
import { getLocale } from "next-intl/server";

import { requireApplication } from "@/auth/candidate";
import { toLocale } from "@/i18n/config";
import { agentConnection, type Connection } from "@/server/livekit";

/**
 * A voice call about one of the candidate's applications. A public endpoint, so it rechecks
 * the owner and parses the task.
 */
export async function connectCall(applicationId: string, task: CallTask): Promise<Connection> {
	const { userId } = await requireApplication(applicationId);
	const locale = toLocale(await getLocale());
	return agentConnection(userId, AgentMetadataSchema.parse({ task, locale }));
}
