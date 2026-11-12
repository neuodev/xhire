import { Container } from "@cloudflare/containers";
import { CLOUDFLARE, hosts, reachFromDocker, safe } from "@xhire/common";
import { z } from "zod";

import type { Env } from "@/types";

/**
 * LiveKit Egress on Cloudflare Containers: one container per interview, woken by our agent
 * before it starts recording the room (POST /egress, src/index.ts), and stopped once it has
 * nothing left to record.
 *
 * Egress takes its work from LiveKit over Redis, not from this Worker: LiveKit hands each
 * recording to any Egress with room to spare. So a container may record another interview than
 * the one it was woken for, and it is stopped only when its own health check lists no active
 * recording, never when "its" interview ends.
 *
 *   agent ──POST /egress {room}──▶ containers ──▶ EgressContainer(room) starts, health port up
 *   agent ──StartEgress──▶ LiveKit ──Redis──▶ any Egress ──upload──▶ R2 (xhire/applications/…)
 *   every minute without a request: idle? ──▶ stop
 */

/** Egress's health port: GET / answers with its CPU load and every active recording. */
const HEALTH_PORT = 8080;

/**
 * Egress's own limit on one recording, in Egress's duration format: the file is closed there,
 * so a room left open never records for ever. Longer than any interview.
 */
const MAX_RECORDING = "1h";

/**
 * What Egress believes each recording costs, in CPUs, when it decides whether it has room for
 * one more: it refuses a recording past 80% of its CPUs. Its defaults (1 for the mixed audio,
 * 0.5 for a track) assume it runs on a whole machine; standard-1 gives it half a CPU (0.4 usable),
 * which would refuse everything. Mixing two voices and copying one camera, as sent, use far
 * less: 0.2 + 0.1 leaves room for a second camera track while the first one closes. To measure.
 */
const CPU_COST = { sdk_audio_room_composite_cpu_cost: 0.2, track_cpu_cost: 0.1 };

/** How long the container may sit without a request before it checks whether it is idle. */
const IDLE_CHECK = "1m";

/** Egress's recording ids: EG_ then letters and digits, e.g. EG_jSZx7Y3DgcVm. */
const EGRESS_ID = /^EG_/u;

/** Egress's health check: its CPU load, and one entry per active recording, keyed by its id. */
const HealthSchema = z.looseObject({ CpuLoad: z.number() });

/**
 * Egress's settings, as the YAML it reads from EGRESS_CONFIG_BODY: JSON is YAML, so no YAML
 * library is needed. Recordings go over the S3 API to the bucket web and the engine use, in each
 * call's folder under applications/ (the agent names each file). Where everything is comes from
 * this environment's hosts (@xhire/common, hosts: wrangler writes NODE_ENV in as it bundles,
 * production on deploy, development on dev), as Egress reaches them from its container
 * (reachFromDocker); only the keys and passwords are the Worker's secrets:
 *
 *                 production                                 development (local Docker)
 *   LiveKit       wss://livekit.xhire.net                    ws://host.docker.internal:7880
 *   Redis         redis.xhire.net:6380, TLS                  host.docker.internal:6379, plaintext
 *   S3 endpoint   https://<account>.r2.cloudflarestorage.com http://host.docker.internal:9100 (r2dev)
 */
export function egressConfig(env: Env): string {
	return JSON.stringify({
		api_key: env.LIVEKIT_API_KEY,
		api_secret: env.LIVEKIT_API_SECRET,
		ws_url: reachFromDocker(hosts().livekit),
		redis: {
			address: reachFromDocker(hosts().redis.address),
			password: env.REDIS_PASSWORD,
			use_tls: hosts().redis.tls,
		},
		health_port: HEALTH_PORT,
		session_limits: { file_output_max_duration: MAX_RECORDING },
		cpu_cost: CPU_COST,
		storage: {
			s3: {
				access_key: env.R2_ACCESS_KEY_ID,
				secret: env.R2_SECRET_ACCESS_KEY,
				// R2 has one region, which the S3 API calls auto; r2dev takes any.
				region: "auto",
				endpoint: reachFromDocker(hosts().r2),
				bucket: CLOUDFLARE.bucket,
				force_path_style: true,
			},
		},
		logging: { level: "info", json: true },
	});
}

/**
 * How many recordings Egress is running, from its health check:
 *   { "CpuLoad": 0.12 }                                        → 0
 *   { "CpuLoad": 0.31, "EG_jSZx7Y3DgcVm": {…}, "EG_q8Lw…": {…} } → 2
 */
export function activeRecordings(health: unknown): number {
	return Object.keys(HealthSchema.parse(health)).filter((key) => EGRESS_ID.test(key)).length;
}

/** One interview's Egress, named by its LiveKit room (src/index.ts, wakeEgress). */
export class EgressContainer extends Container<Env> {
	/** The port the container is up on once it answers: Egress's health check. */
	defaultPort = HEALTH_PORT;

	/**
	 * Nothing sends Egress requests after the wake, so this is how often it checks whether it is
	 * idle (onActivityExpired), not a sleep: the first check comes a minute after the wake, by
	 * when the agent has started the interview's recordings.
	 */
	sleepAfter = IDLE_CHECK;

	/** Starts Egress, if it is not running yet, and returns once its health port answers. */
	async wake(): Promise<void> {
		await this.startAndWaitForPorts({
			startOptions: { envVars: { EGRESS_CONFIG_BODY: egressConfig(this.env) } },
		});
	}

	/**
	 * Stops the container when Egress records nothing: its interview is over, or LiveKit gave
	 * the interview's recordings to another container. Otherwise it waits for the next check.
	 * An Egress whose health check does not answer is stopped too, as it records nothing.
	 * Stopping sends SIGTERM, on which Egress finishes and uploads what it has.
	 */
	override async onActivityExpired(): Promise<void> {
		const active = await safe(async () => {
			const response = await this.containerFetch(`http://egress:${HEALTH_PORT}/`);
			return activeRecordings(await response.json());
		});
		if (active.succeeded() && active.unwrap() > 0) return this.renewActivityTimeout();
		await this.stop();
	}

	/** Logs an Egress that failed, and passes the error on. */
	override onError(error: unknown): unknown {
		console.error("egress container failed", error);
		return error;
	}
}
