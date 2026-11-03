/**
 * The engine: a Temporal worker running every workflow and activity. Web starts workflows
 * and reads their results.
 *
 * In production the Worker Controller on our Temporal server notices a backlog on the task
 * queue and asks the containers Worker (containers/) to start a container running this file. The
 * worker polls until Cloudflare stops the container (its class's sleepAfter), then drains
 * in-flight tasks on SIGTERM and exits.
 */
import { existsSync } from "node:fs";
import { hostname } from "node:os";
import { fileURLToPath } from "node:url";
import { NativeConnection, Worker } from "@temporalio/worker";
import { TASK_QUEUE, TEMPORAL_NAMESPACE } from "@xhire/workflows";

import * as activities from "@/activities";
import { bundlerOptions } from "@/bundler";
import { payloadCodec } from "@/codec";
import { config } from "@/config";
import { connectDb } from "@/database";
import { BUILD_ID, DEPLOYMENT_NAME } from "@/version";

/**
 * `pnpm engine build` pre-bundles the workflows (scripts/bundle.ts), so a cold container
 * skips webpack. `pnpm engine dev` runs from source, has no bundle, and bundles at start.
 */
const BUNDLE = fileURLToPath(new URL("./bundle.js", import.meta.url));
const WORKFLOWS = fileURLToPath(new URL("./workflows/index.ts", import.meta.url));

/** The pre-built bundle when there is one; otherwise the workflows' source, bundled now. */
function workflows() {
	if (existsSync(BUNDLE)) return { workflowBundle: { codePath: BUNDLE } };
	return { workflowsPath: WORKFLOWS, bundlerOptions };
}

// Activities query D1 through @xhire/db; plugged in before the worker takes any task.
connectDb();

// Payloads too large for a run's history go to R2, with Redis in front (codec/).
const payloads = payloadCodec();

const temporal = config.temporal.grpc();
const connection = await NativeConnection.connect({
	address: temporal.address,
	apiKey: temporal.apiKey,
	tls: temporal.tls,
});

const worker = await Worker.create({
	connection,
	namespace: TEMPORAL_NAMESPACE,
	taskQueue: TASK_QUEUE,
	// What Temporal's history and pollers list show for this worker: the build, and the
	// container, whose hostname is new each time one starts. engine-v1@7f3c2a….
	identity: `${DEPLOYMENT_NAME}-${BUILD_ID}@${hostname()}`,
	...workflows(),
	activities,
	dataConverter: { payloadCodecs: [payloads.codec] },
	workerDeploymentOptions: {
		useWorkerVersioning: true,
		version: { deploymentName: DEPLOYMENT_NAME, buildId: BUILD_ID },
		// Pinned, not auto-upgrade: a run finishes on the build it started on, so changing
		// workflow code can never break replay for an in-flight run.
		defaultVersioningBehavior: "PINNED",
	},
	// Time in-flight activities get to finish after SIGTERM, which the SDK handles itself.
	shutdownGraceTime: "30 seconds",
});

console.info(
	JSON.stringify({
		msg: "engine starting",
		namespace: TEMPORAL_NAMESPACE,
		taskQueue: TASK_QUEUE,
		deployment: DEPLOYMENT_NAME,
		build: BUILD_ID,
	}),
);

try {
	await worker.run();
} finally {
	await connection.close();
	await payloads.close();
}
