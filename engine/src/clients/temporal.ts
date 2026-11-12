import { once } from "@xhire/common";
import { Workflows } from "@xhire/workflows/client";

import { config } from "@/config";

/**
 * The engine's workflows, over Temporal's HTTP API, as web and the agents reach them, for the one
 * workflow that reaches another: the job workflow starting its applications'. Made at the first use.
 */
export const workflows = once(() => {
	const temporal = config.temporal();
	return new Workflows({ url: temporal.http, apiKey: temporal.apiKey });
});
