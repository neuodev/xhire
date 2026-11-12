/**
 * Development only: makes the local workers' build each deployment's current version, so
 * Temporal routes new tasks to them. In production the Worker Controller does this; locally
 * nothing does, and tasks would sit on the queues with no eligible worker.
 *
 * A version exists only once its worker has polled, so this waits for it (up to a
 * minute). Started in the background by start.sh; it never fails the script.
 */
import { Connection, isGrpcServiceError } from "@temporalio/client";
import { safe, sleep } from "@xhire/common";
import { TEMPORAL_NAMESPACE } from "@xhire/workflows";

import { config } from "@/config";
import { BUILD_ID, MAIN_DEPLOYMENT_NAME, MEDIA_DEPLOYMENT_NAME } from "@/version";

/** gRPC NOT_FOUND: the version has not registered yet. Any other error is misconfiguration. */
const NOT_FOUND = 5;

/** How long a worker gets to register, in ms. */
const TIMEOUT_MS = 60_000;

/** How long to wait between two checks, in ms. */
const INTERVAL_MS = 1_000;

/** When to stop waiting, in ms since the epoch. */
const DEADLINE = Date.now() + TIMEOUT_MS;

/** The connection to the local server. */
const temporal = config.temporal();
const connection = await Connection.connect({
	address: temporal.grpc,
	apiKey: temporal.apiKey,
	tls: temporal.tls,
});

/** Waits for the deployment's version to exist, and says whether it did before the deadline. */
async function waitForVersion(deployment: string): Promise<boolean> {
	while (Date.now() < DEADLINE) {
		const found = await connection.workflowService
			.describeWorkerDeploymentVersion({
				namespace: TEMPORAL_NAMESPACE,
				deploymentVersion: { deploymentName: deployment, buildId: BUILD_ID },
			})
			.then(
				() => true,
				(error: unknown) => {
					if (isGrpcServiceError(error) && error.code === NOT_FOUND) return false;
					throw error;
				},
			);
		if (found) return true;
		await sleep(INTERVAL_MS);
	}
	return false;
}

/** Makes the build the deployment's current version once it has registered. */
async function promote(deployment: string): Promise<void> {
	const ready = await waitForVersion(deployment);
	if (!ready) {
		console.warn(`${deployment}:${BUILD_ID} did not register within a minute; not promoted.`);
		return;
	}
	await connection.workflowService.setWorkerDeploymentCurrentVersion({
		namespace: TEMPORAL_NAMESPACE,
		deploymentName: deployment,
		buildId: BUILD_ID,
		identity: "engine dev:promote",
	});
	console.info(`${deployment}:${BUILD_ID} is now the current version.`);
}

/** Promotes one deployment, warning instead of failing, so the other still goes ahead. */
async function promoteOrWarn(deployment: string): Promise<void> {
	const result = await safe(promote(deployment));
	if (result.errored())
		console.warn(`Could not promote ${deployment}:${BUILD_ID}:`, result.error());
}

await Promise.all([MAIN_DEPLOYMENT_NAME, MEDIA_DEPLOYMENT_NAME].map(promoteOrWarn));
await connection.close();
