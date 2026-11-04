/**
 * Runs one of the engine's Temporal workers. In production it polls until Cloudflare stops its
 * container (its class's sleepAfter), then drains in-flight tasks on SIGTERM and exits.
 */
import { hostname } from "node:os";
import { NativeConnection, Worker, type WorkerOptions } from "@temporalio/worker";
import { safe } from "@xhire/common";
import { TEMPORAL_NAMESPACE } from "@xhire/workflows";

import { payloadCodec } from "@/codec";
import { config } from "@/config";
import { connectDb } from "@/database";
import { BUILD_ID } from "@/version";

/** Connects to Temporal and runs the worker of this deployment until it is shut down. */
export async function runWorker({
	deployment,
	...options
}: WorkerOptions & { deployment: string }): Promise<void> {
	/** Activities query D1 through @xhire/db; plugged in before the worker takes any task. */
	connectDb();

	/** Payloads too large for a run's history go to R2, with Redis in front (codec/). */
	const payloads = payloadCodec();

	/** The connection to the server, over TLS unless the settings say otherwise. */
	const temporal = config.temporal.grpc();
	const connection = await NativeConnection.connect({
		address: temporal.address,
		apiKey: temporal.apiKey,
		tls: temporal.tls,
	});

	/** The worker, versioned by the deployment and the image's build. */
	const worker = await Worker.create({
		...options,
		connection,
		namespace: TEMPORAL_NAMESPACE,
		/**
		 * What Temporal's history and pollers list show for this worker: the build, and the
		 * container, whose hostname is new each time one starts. engine-v1@7f3c2a….
		 */
		identity: `${deployment}-${BUILD_ID}@${hostname()}`,
		dataConverter: { payloadCodecs: [payloads.codec] },
		workerDeploymentOptions: {
			useWorkerVersioning: true,
			version: { deploymentName: deployment, buildId: BUILD_ID },
			/**
			 * Pinned, not auto-upgrade: a run finishes on the build it started on, so changing
			 * workflow code can never break replay for an in-flight run.
			 */
			defaultVersioningBehavior: "PINNED",
		},
		/** Time in-flight activities get to finish after SIGTERM, which the SDK handles itself. */
		shutdownGraceTime: "30 seconds",
	});

	console.info(
		JSON.stringify({
			msg: "worker starting",
			namespace: TEMPORAL_NAMESPACE,
			taskQueue: options.taskQueue,
			deployment,
			build: BUILD_ID,
		}),
	);

	/** Closed whatever happens, a failure rethrown after. */
	const result = await safe(worker.run());
	await connection.close();
	await payloads.close();
	result.unwrap();
}
