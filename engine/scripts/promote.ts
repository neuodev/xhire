/**
 * Development only: makes the local engine's build the deployment's current version, so
 * Temporal routes new workflows to it. In production the Worker Controller does this; locally
 * nothing does, and workflows would sit on the queue with no eligible worker.
 *
 * The version exists only once the worker has polled, so this waits for it (up to a
 * minute). Started in the background by start.sh; it never fails the script.
 */
import { Connection, isGrpcServiceError } from "@temporalio/client";
import { TEMPORAL_NAMESPACE } from "@xhire/workflows";

import { config } from "@/config";
import { BUILD_ID, DEPLOYMENT_NAME } from "@/version";

/** gRPC NOT_FOUND: the version has not registered yet. Any other error is misconfiguration. */
const NOT_FOUND = 5;
const DEADLINE = Date.now() + 60_000;

const temporal = config.temporal.grpc();
const connection = await Connection.connect({
	address: temporal.address,
	apiKey: temporal.apiKey,
	tls: temporal.tls,
});

async function registered(): Promise<boolean> {
	while (Date.now() < DEADLINE) {
		const found = await connection.workflowService
			.describeWorkerDeploymentVersion({
				namespace: TEMPORAL_NAMESPACE,
				deploymentVersion: { deploymentName: DEPLOYMENT_NAME, buildId: BUILD_ID },
			})
			.then(
				() => true,
				(error: unknown) => {
					if (isGrpcServiceError(error) && error.code === NOT_FOUND) return false;
					throw error;
				},
			);
		if (found) return true;
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	return false;
}

try {
	if (await registered()) {
		await connection.workflowService.setWorkerDeploymentCurrentVersion({
			namespace: TEMPORAL_NAMESPACE,
			deploymentName: DEPLOYMENT_NAME,
			buildId: BUILD_ID,
			identity: "engine dev:promote",
		});
		console.info(`${DEPLOYMENT_NAME}:${BUILD_ID} is now the current version.`);
	} else {
		console.warn(`${DEPLOYMENT_NAME}:${BUILD_ID} did not register within a minute; not promoted.`);
	}
} catch (error) {
	console.warn(`Could not promote ${DEPLOYMENT_NAME}:${BUILD_ID}:`, error);
} finally {
	await connection.close();
}
