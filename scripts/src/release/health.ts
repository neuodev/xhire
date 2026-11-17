/**
 * Checks that every service of production answers once the release is out, all at once, each
 * tried again for about a minute (POLICY) while a new deploy comes up:
 *
 *   web         https://xhire.net and https://p.xhire.net (main and preview, one Worker) answer 200
 *   containers  https://containers.xhire.net would wake engine-main and engine-media at
 *               engine/package.json's version (`validate`, which starts nothing)
 *   temporal    https://temporal.xhire.net gives the `default` namespace to our API key
 *   livekit     wss://livekit.xhire.net lists its rooms to our key pair
 *   redis       redis.xhire.net:6380 answers PING to our password, over TLS
 *
 * The VPS's services (Temporal, LiveKit, Redis) are deployed apart (`pnpm infra apply`), but the
 * Workers need them, so they are checked too. Egress's and the voice agent's containers start only
 * for a call, so they are not: checking them would start one.
 */

import {
	buildRedisUrl,
	DEPLOYMENTS,
	HOSTS_BY_ENVIRONMENT,
	type RetryPolicy,
	safe,
} from "@xhire/common";
import { Redis } from "ioredis";
import { RoomServiceClient } from "livekit-server-sdk";
import { stopRelease } from "@/release/command";
import type { ContainersSettings } from "@/release/containers";
import { readEngineBuild } from "@/release/images";

/** Production's addresses: this script runs on this machine, whose NODE_ENV says development. */
const HOSTS = HOSTS_BY_ENVIRONMENT.production;

/** How long one probe has to answer, in milliseconds, before it counts as a failure. */
const TIMEOUT_MS = 10_000;

/** How long LiveKit has to list its rooms, in seconds, as its SDK takes it. */
const LIVEKIT_TIMEOUT_SECONDS = 10;

/**
 * How each check is tried again while the deploy comes up: 6 attempts, waiting 5 s, then 7.5,
 * 11.25, 16.9 and 20 s → about a minute (60.7 s) of waits before a service counts as down.
 */
const POLICY: RetryPolicy = {
	maximumAttempts: 6,
	initialInterval: "5s",
	backoffCoefficient: 1.5,
	maximumInterval: "20s",
};

/** The Temporal namespace our workflows run in, which the engine's workers poll. */
const NAMESPACE = "default";

/** The engine's Worker Deployments, each woken by the containers Worker (containers/src/index.ts). */
const ENGINE_DEPLOYMENTS = ["engine-main", "engine-media"];

/** A service's check: its name, where it is, and a probe that throws when it is not healthy. */
type Check = { name: string; address: string; probe: () => Promise<void> };

/** What a check found: nothing wrong (null), or why the service is not healthy. */
type Outcome = { check: Check; problem: string | null };

/** Checks every service, prints each one's outcome, and stops the release when any is down. */
export async function checkHealth(settings: ContainersSettings): Promise<void> {
	const outcomes = await Promise.all(listChecks(settings).map(runCheck));
	outcomes.forEach(printOutcome);
	const down = outcomes.filter((outcome) => outcome.problem !== null);
	if (down.length > 0)
		stopRelease(`not healthy: ${down.map((outcome) => outcome.check.name).join(", ")}`);
}

/** Every service's check, with the secrets each presents. */
function listChecks(settings: ContainersSettings): Check[] {
	const build = readEngineBuild();
	return [
		...DEPLOYMENTS.map((deployment) => ({
			name: `web (${deployment})`,
			address: HOSTS.appUrlByDeployment[deployment],
			probe: () => probeWeb(HOSTS.appUrlByDeployment[deployment]),
		})),
		...ENGINE_DEPLOYMENTS.map((deployment) => ({
			name: `containers (${deployment}:${build})`,
			address: HOSTS.containers,
			probe: () => probeContainers({ deployment, build, token: settings.WORKER_CONTROLLER_TOKEN }),
		})),
		{
			name: "temporal",
			address: HOSTS.temporal.http,
			probe: () => probeTemporal(settings.TEMPORAL_API_KEY),
		},
		{ name: "livekit", address: HOSTS.livekit, probe: () => probeLivekit(settings) },
		{
			name: "redis",
			address: HOSTS.redis.address,
			probe: () => probeRedis(settings.REDIS_PASSWORD),
		},
	];
}

/** Runs a check, tried again as POLICY says; the last failure's message when it never passes. */
async function runCheck(check: Check): Promise<Outcome> {
	const result = await safe(() => check.probe(), POLICY);
	if (result.errored()) return { check, problem: result.error().message };
	return { check, problem: null };
}

/**
 * One line per check:
 *   ✓ web  https://xhire.net
 *   ✗ redis  redis.xhire.net:6380: connect ECONNREFUSED
 */
function printOutcome(outcome: Outcome): void {
	const service = `${outcome.check.name}  ${outcome.check.address}`;
	if (outcome.problem === null) {
		console.log(`✓ ${service}`);
		return;
	}
	console.error(`✗ ${service}: ${outcome.problem}`);
}

/**
 * Web's home page answers 200 at a deployment's URL, the one Worker serving both:
 *   https://xhire.net, https://p.xhire.net
 */
async function probeWeb(url: string): Promise<void> {
	const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!response.ok) throw new Error(`answered ${response.status}`);
}

/**
 * The containers Worker would wake the deployment's build, as Temporal's Worker Controller asks it
 * to, with `validate`, which only checks that its container class exists and starts nothing:
 *   POST https://containers.xhire.net
 *   { "namespace": "default", "deployment": "engine-main", "build_id": "1.0.1", "validate": true }
 *   → 204
 */
async function probeContainers({
	deployment,
	build,
	token,
}: {
	deployment: string;
	build: string;
	token: string;
}): Promise<void> {
	const response = await fetch(HOSTS.containers, {
		method: "POST",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: JSON.stringify({ namespace: NAMESPACE, deployment, build_id: build, validate: true }),
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`answered ${response.status}: ${await response.text()}`);
}

/** Temporal's HTTP API gives our namespace to our API key: GET /api/v1/namespaces/default → 200. */
async function probeTemporal(token: string): Promise<void> {
	const response = await fetch(`${HOSTS.temporal.http}/api/v1/namespaces/${NAMESPACE}`, {
		headers: { Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`answered ${response.status}: ${await response.text()}`);
}

/** LiveKit lists its rooms to our key pair, which proves both it and the pair. */
async function probeLivekit(settings: ContainersSettings): Promise<void> {
	const livekit = new RoomServiceClient(
		HOSTS.livekit,
		settings.LIVEKIT_API_KEY,
		settings.LIVEKIT_API_SECRET,
		{ requestTimeout: LIVEKIT_TIMEOUT_SECONDS, failover: false },
	);
	await livekit.listRooms();
}

/**
 * Redis answers PING with our password, over TLS, on one connection that is closed after: no
 * retries of its own (POLICY retries the whole probe), and no queue while it is not connected.
 */
async function probeRedis(password: string): Promise<void> {
	const redis = new Redis(buildRedisUrl(HOSTS.redis, password), {
		lazyConnect: true,
		enableOfflineQueue: false,
		maxRetriesPerRequest: 0,
		retryStrategy: () => null,
		connectTimeout: TIMEOUT_MS,
	});
	/**
	 * A failure reaches the probe through connect()'s and ping()'s rejections; listening keeps
	 * ioredis from also printing it as an unhandled error event.
	 */
	redis.on("error", () => {});
	const answer = await safe(async () => {
		await redis.connect();
		return redis.ping();
	});
	redis.disconnect();
	if (answer.errored()) throw answer.error();
	const pong = answer.unwrap();
	if (pong !== "PONG") throw new Error(`answered ${pong}`);
}
