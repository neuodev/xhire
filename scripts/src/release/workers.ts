/**
 * The engine's Worker Deployment Versions in production's Temporal: what makes Temporal's Worker
 * Controller start the engine's containers. Without them nothing polls the engine's task queues, and
 * every workflow waits for ever.
 *
 * For each deployment (engine-main, engine-media) at engine/package.json's version (1.0.1):
 *
 *   version missing → the deployment created (unless there), then the version, with its compute config
 *   version there   → its compute config updated, so a new address or pool size takes effect
 *   → the version's worker has polled: the controller wakes a container as soon as a version's
 *     compute config is set while a task type it names has never been polled, and that first poll
 *     registers the version's task queues
 *   → the version made its deployment's current one, unless it is, so Temporal routes tasks to it
 *
 * The compute config names our fork's provider (cloudflare-container), which POSTs to the containers
 * Worker (containers/src/index.ts) to start a container, and leaves the scaling to the provider's
 * default (no-sync). Its pool size is the container class's max_instances in
 * containers/wrangler.jsonc, so work spreads over as many containers as the class may run.
 *
 * A container is woken only for work, then stops by itself (containers/src/container.ts):
 *   a task waits on its queue with no worker polling, or a backlog builds → no-sync wakes one
 *   no work                                                               → nothing is woken
 *   a new build's version, never polled                                  → one wake, once, so Temporal
 *                                                                          learns the version serves
 *                                                                          its queue
 * So each version names exactly the task types its worker polls (TASK_TYPES_BY_DEPLOYMENT): a type
 * it never polls (a catch-all group expects Nexus too) would never count as registered, and every
 * release would wake it again.
 */

import path from "node:path";
import { Connection, isGrpcServiceError } from "@temporalio/client";
import { defaultPayloadConverter } from "@temporalio/common";
import proto from "@temporalio/proto";
import { HOSTS_BY_ENVIRONMENT, type RetryPolicy, safe } from "@xhire/common";
import { keys } from "remeda";
import { unstable_readConfig } from "wrangler";
import { z } from "zod";

import type { VersionStatus } from "@/lib/prune";
import { ROOT } from "@/lib/root";
import { stopRelease } from "@/release/command";
import { readEngineBuild } from "@/release/images";

/** Production's addresses: this script runs on this machine, whose NODE_ENV says development. */
const HOSTS = HOSTS_BY_ENVIRONMENT.production;

/** The Temporal namespace our workflows run in. */
const NAMESPACE = "default";

/** A task queue's type, as Temporal numbers them: workflow 1, activity 2. */
const TaskQueueType = proto.temporal.api.enums.v1.TaskQueueType;

/**
 * The engine's Worker Deployments (engine/src/version.ts), each with the task types its worker
 * polls: engine-main runs the workflows and their activities (engine/src/worker.ts), engine-media
 * only the activities that render video (engine/src/media.ts).
 */
const TASK_TYPES_BY_DEPLOYMENT = {
	"engine-main": [TaskQueueType.TASK_QUEUE_TYPE_WORKFLOW, TaskQueueType.TASK_QUEUE_TYPE_ACTIVITY],
	"engine-media": [TaskQueueType.TASK_QUEUE_TYPE_ACTIVITY],
};

/** An engine deployment, by name: engine-main, engine-media. */
type Deployment = keyof typeof TASK_TYPES_BY_DEPLOYMENT;

/** Who Temporal records as having changed a deployment: the release. */
const IDENTITY = "release";

/** Our fork's compute provider, which wakes a container through the containers Worker. */
const PROVIDER = "cloudflare-container";

/** The one scaling group each version has: its key in the compute config. */
const SCALING_GROUP = "engine";

/** gRPC's status when the version asked about is not there. */
const GRPC_NOT_FOUND = 5;

/** gRPC's status when the deployment to create is there already. */
const GRPC_ALREADY_EXISTS = 6;

/**
 * How long a version's first worker has to poll: a cold container pulls its image before the
 * engine starts. 60 attempts 5 s apart wait up to 59 × 5 s ≈ 5 minutes.
 */
const POLL_WAIT: RetryPolicy = {
	maximumAttempts: 60,
	initialInterval: "5s",
	backoffCoefficient: 1,
	maximumInterval: "5s",
};

/** The containers in containers/wrangler.jsonc, by name with their max_instances. Loose: each says more. */
const ContainersSchema = z.array(
	z.looseObject({ name: z.string(), max_instances: z.int().positive() }),
);

/** A deployment's version: the deployment's name and the build it runs. */
type Version = { deploymentName: Deployment; buildId: string };

/**
 * Registers each engine deployment's version at engine/package.json's version, both at once, with the
 * containers Worker's Temporal key, and stops the release on the first that fails, saying why.
 */
export async function registerEngineVersions(apiKey: string): Promise<void> {
	const connection = await Connection.connect({
		address: HOSTS.temporal.grpc,
		tls: HOSTS.temporal.tls,
		apiKey,
	});
	const buildId = readEngineBuild();
	const registered = await safe(
		Promise.all(
			keys(TASK_TYPES_BY_DEPLOYMENT).map((deploymentName) =>
				registerVersion({ connection, version: { deploymentName, buildId } }),
			),
		),
	);
	await connection.close();
	if (registered.errored()) stopRelease(`the engine's versions: ${registered.error().message}`);
}

/**
 * Makes one deployment's version run on the containers Worker and take its deployment's tasks:
 *   engine-main v1, missing → created → its worker polled → current
 *   engine-main v1, current → compute config updated → its worker polled → left current
 */
async function registerVersion({
	connection,
	version,
}: {
	connection: Connection;
	version: Version;
}): Promise<void> {
	const name = `${version.deploymentName} ${version.buildId}`;
	const exists = await hasVersion({ connection, version });
	if (exists) await updateComputeConfig({ connection, version });
	else await createVersion({ connection, version });
	console.log(`✓ ${name}: compute config set; waiting for its worker to poll`);

	await waitForPoll({ connection, version });
	const current = await isCurrent({ connection, version });
	if (!current) await makeCurrent({ connection, version });
	console.log(`✓ ${name}: polled, and current`);
}

/** Whether Temporal has the version yet; any answer but "not found" is passed on. */
async function hasVersion({
	connection,
	version,
}: {
	connection: Connection;
	version: Version;
}): Promise<boolean> {
	const described = await safe(
		connection.workflowService.describeWorkerDeploymentVersion({
			namespace: NAMESPACE,
			deploymentVersion: version,
		}),
	);
	if (!described.errored()) return true;
	if (hasCode(described.error(), GRPC_NOT_FOUND)) return false;
	throw described.error();
}

/**
 * Creates the version with its compute config, its deployment first: a version can only be
 * created in a deployment that exists. A deployment already there is kept as it is.
 */
async function createVersion({
	connection,
	version,
}: {
	connection: Connection;
	version: Version;
}): Promise<void> {
	const deployment = await safe(
		connection.workflowService.createWorkerDeployment({
			namespace: NAMESPACE,
			deploymentName: version.deploymentName,
			identity: IDENTITY,
			requestId: crypto.randomUUID(),
		}),
	);
	if (deployment.errored() && !hasCode(deployment.error(), GRPC_ALREADY_EXISTS))
		throw deployment.error();

	await connection.workflowService.createWorkerDeploymentVersion({
		namespace: NAMESPACE,
		deploymentVersion: version,
		computeConfig: { scalingGroups: { [SCALING_GROUP]: buildScalingGroup(version) } },
		identity: IDENTITY,
		requestId: crypto.randomUUID(),
	});
}

/**
 * Sets the version's compute config again: its task types and its provider, with the address and
 * pool size as they are now. The mask names both, so an existing group's are replaced; a new group
 * is added whole, as the mask is ignored for it. A version whose types are all registered already
 * wakes nothing.
 */
async function updateComputeConfig({
	connection,
	version,
}: {
	connection: Connection;
	version: Version;
}): Promise<void> {
	await connection.workflowService.updateWorkerDeploymentVersionComputeConfig({
		namespace: NAMESPACE,
		deploymentVersion: version,
		computeConfigScalingGroups: {
			[SCALING_GROUP]: {
				scalingGroup: buildScalingGroup(version),
				updateMask: { paths: ["task_queue_types", "provider"] },
			},
		},
		identity: IDENTITY,
		requestId: crypto.randomUUID(),
	});
}

/**
 * The version's scaling group: the task types its worker polls, and our provider, told where the
 * containers Worker is and how many containers to spread over, as the JSON payload the controller
 * decodes (Temporal's default converter). No scaler, so the provider's default one (no-sync)
 * decides when to start a container.
 *   engine-media v1, max_instances 10
 *   → { taskQueueTypes: [activity],
 *       provider: { type: "cloudflare-container",
 *                   details: json { url: "https://containers.xhire.net", pool_size: 10 } } }
 */
function buildScalingGroup(version: Version) {
	const details = { url: HOSTS.containers, pool_size: readPoolSize(version) };
	return {
		taskQueueTypes: TASK_TYPES_BY_DEPLOYMENT[version.deploymentName],
		provider: { type: PROVIDER, details: defaultPayloadConverter.toPayload(details) },
	};
}

/**
 * How many containers the version's class may run, which the containers Worker spreads wakes over:
 * its container's max_instances in containers/wrangler.jsonc, named `<deployment>-<build>`, the
 * build's dots dashes.
 *   engine-media 1.0.1 → the container "engine-media-1-0-1", max_instances 10 → 10
 */
function readPoolSize(version: Version): number {
	const config = unstable_readConfig(
		{ config: path.join(ROOT, "containers/wrangler.jsonc") },
		{ hideWarnings: true },
	);
	const name = `${version.deploymentName}-${version.buildId.replaceAll(".", "-")}`;
	const container = ContainersSchema.parse(config.containers).find((entry) => entry.name === name);
	if (container === undefined)
		throw new Error(`containers/wrangler.jsonc has no container ${name}`);
	return container.max_instances;
}

/**
 * Waits until a worker of the version has polled, which registers its task queues with it: the
 * proof the controller could wake its container, and what making it current needs. Throws once
 * POLL_WAIT runs out.
 */
async function waitForPoll({
	connection,
	version,
}: {
	connection: Connection;
	version: Version;
}): Promise<void> {
	const polled = await safe(async () => {
		const described = await connection.workflowService.describeWorkerDeploymentVersion({
			namespace: NAMESPACE,
			deploymentVersion: version,
		});
		if (described.versionTaskQueues.length === 0) throw new Error("no worker has polled yet");
	}, POLL_WAIT);
	if (polled.errored())
		throw new Error(
			`${version.deploymentName} ${version.buildId}: no worker polled within 5 minutes; see the containers Worker's logs`,
		);
}

/** Whether the version is its deployment's current one already. */
async function isCurrent({
	connection,
	version,
}: {
	connection: Connection;
	version: Version;
}): Promise<boolean> {
	const described = await connection.workflowService.describeWorkerDeployment({
		namespace: NAMESPACE,
		deploymentName: version.deploymentName,
	});
	const current = described.workerDeploymentInfo?.routingConfig?.currentDeploymentVersion;
	return current?.buildId === version.buildId;
}

/** Makes the version its deployment's current one, so Temporal routes the deployment's tasks to it. */
async function makeCurrent({
	connection,
	version,
}: {
	connection: Connection;
	version: Version;
}): Promise<void> {
	await connection.workflowService.setWorkerDeploymentCurrentVersion({
		namespace: NAMESPACE,
		deploymentName: version.deploymentName,
		buildId: version.buildId,
		identity: IDENTITY,
	});
}

/** Temporal's Worker Deployment Version statuses, as it numbers them. */
const VersionStatusEnum = proto.temporal.api.enums.v1.WorkerDeploymentVersionStatus;

/** Each of Temporal's statuses, by its number, under the name lib/prune.ts reads. */
const STATUS_BY_NUMBER: Record<number, VersionStatus> = {
	[VersionStatusEnum.WORKER_DEPLOYMENT_VERSION_STATUS_UNSPECIFIED]: "unspecified",
	[VersionStatusEnum.WORKER_DEPLOYMENT_VERSION_STATUS_INACTIVE]: "inactive",
	[VersionStatusEnum.WORKER_DEPLOYMENT_VERSION_STATUS_CURRENT]: "current",
	[VersionStatusEnum.WORKER_DEPLOYMENT_VERSION_STATUS_RAMPING]: "ramping",
	[VersionStatusEnum.WORKER_DEPLOYMENT_VERSION_STATUS_DRAINING]: "draining",
	[VersionStatusEnum.WORKER_DEPLOYMENT_VERSION_STATUS_DRAINED]: "drained",
	[VersionStatusEnum.WORKER_DEPLOYMENT_VERSION_STATUS_CREATED]: "created",
};

/**
 * Each engine build's status on each of its deployments, with the containers Worker's Temporal key,
 * by `<deployment>:<build>`, for `pnpm scripts prune:images`; `missing` for a version Temporal has no
 * record of:
 *   ["v1", "v2"] → { "engine-main:v1": "drained", "engine-media:v1": "missing",
 *                    "engine-main:v2": "current", "engine-media:v2": "current" }
 */
export async function readVersionStatuses({
	apiKey,
	builds,
}: {
	apiKey: string;
	builds: readonly string[];
}): Promise<Record<string, VersionStatus>> {
	const connection = await Connection.connect({
		address: HOSTS.temporal.grpc,
		tls: HOSTS.temporal.tls,
		apiKey,
	});
	const versions = builds.flatMap((buildId) =>
		keys(TASK_TYPES_BY_DEPLOYMENT).map((deploymentName) => ({ deploymentName, buildId })),
	);
	const read = await safe(
		Promise.all(
			versions.map(async (version): Promise<[string, VersionStatus]> => {
				const status = await readVersionStatus({ connection, version });
				return [`${version.deploymentName}:${version.buildId}`, status];
			}),
		),
	);
	await connection.close();
	return Object.fromEntries(read.unwrap());
}

/** One version's status (STATUS_BY_NUMBER); `missing` when Temporal has no record of it. */
async function readVersionStatus({
	connection,
	version,
}: {
	connection: Connection;
	version: Version;
}): Promise<VersionStatus> {
	const described = await safe(
		connection.workflowService.describeWorkerDeploymentVersion({
			namespace: NAMESPACE,
			deploymentVersion: version,
		}),
	);
	if (described.errored()) {
		if (hasCode(described.error(), GRPC_NOT_FOUND)) return "missing";
		throw described.error();
	}
	const number = described.unwrap().workerDeploymentVersionInfo?.status;
	if (number === undefined || number === null) return "unspecified";
	const status = STATUS_BY_NUMBER[number];
	if (status === undefined) return "unspecified";
	return status;
}

/** Whether Temporal refused with this gRPC status: GRPC_NOT_FOUND, GRPC_ALREADY_EXISTS. */
function hasCode(error: Error, code: number): boolean {
	return isGrpcServiceError(error) && error.code === code;
}
