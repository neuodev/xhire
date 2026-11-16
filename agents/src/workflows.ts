import type { Deployment } from "@xhire/common";
import { Workflows } from "@xhire/workflows/client";

import { config } from "@/config";

/**
 * The engine's workflows, over Temporal's HTTP API, as web reaches them, on the call's deployment:
 * the interviewer tells the application's workflow to look at the interview, and a test call its
 * workflow it ended. It holds no connection, so making one per call costs nothing.
 *   workflows("preview").application.signal(id, …) → preview:application-<id>
 */
export function workflows(deployment: Deployment): Workflows {
	return new Workflows({ ...config.temporal(), deployment });
}
