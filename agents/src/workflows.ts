import { once } from "@xhire/common";
import { Workflows } from "@xhire/workflows/client";

import { config } from "@/config";

/**
 * The engine's workflows, over Temporal's HTTP API, as web reaches them: the interviewer tells
 * the application's workflow to look at the interview. Made at the first use.
 */
export const workflows = once(() => new Workflows(config.temporal()));
