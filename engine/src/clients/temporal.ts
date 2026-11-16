import { Workflows } from "@xhire/workflows/client";

import { config } from "@/config";
import { readCurrentDeployment } from "@/deployment";

/**
 * The engine's workflows, over Temporal's HTTP API, as web and the agents reach them, for the one
 * workflow that reaches another: the job workflow starting its applications'. Made per call, for
 * the running activity's deployment (deployment.ts), so a preview job reaches only preview's
 * applications; it holds no connection, so making one costs nothing.
 *   an activity of preview:job-7c9e… → workflows().application.signal(id, …) reaches preview:application-<id>
 */
export function workflows(): Workflows {
	const temporal = config.temporal();
	return new Workflows({
		url: temporal.http,
		apiKey: temporal.apiKey,
		deployment: readCurrentDeployment(),
	});
}
