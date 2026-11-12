/**
 * The engine: a Temporal worker running every workflow, and every activity but the video ones,
 * which the engine-media worker runs (media.ts). Web starts workflows and reads their results.
 *
 * In production the Worker Controller on our Temporal server notices a backlog on the task
 * queue and asks the containers Worker (containers/) to start a container running this file.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TASK_QUEUE } from "@xhire/workflows";

import * as activities from "@/activities";
import { bundlerOptions } from "@/bundler";
import { runWorker } from "@/runner";
import { MAIN_DEPLOYMENT_NAME } from "@/version";

/**
 * `pnpm engine build` pre-bundles the workflows (scripts/bundle.ts), so a cold container
 * skips webpack. `pnpm engine dev` runs from source, has no bundle, and bundles at start.
 */
const BUNDLE = fileURLToPath(new URL("./bundle.js", import.meta.url));

/** The workflows' source, for when there is no bundle. */
const WORKFLOWS = fileURLToPath(new URL("./workflows/index.ts", import.meta.url));

/** The pre-built bundle when there is one; otherwise the workflows' source, bundled now. */
function workflows() {
	if (existsSync(BUNDLE)) return { workflowBundle: { codePath: BUNDLE } };
	return { workflowsPath: WORKFLOWS, bundlerOptions };
}

await runWorker({
	deployment: MAIN_DEPLOYMENT_NAME,
	taskQueue: TASK_QUEUE,
	activities,
	...workflows(),
});
