/**
 * Our LiveKit voice agent on Cloudflare Containers (agents/Dockerfile), not the job-creation agent,
 * which runs in the engine: one container holds up to CALLS_PER_CONTAINER calls, which the pool
 * seats on it (voice/pool.ts) by its name, voice-agent-<n>. It is woken for a call's seat, and
 * returns once its agent is registered with LiveKit, so the call it is woken for is dispatched to
 * it; it stops once it holds no call.
 *
 *   web ──assignVoiceAgent(room)──▶ pool ──wake("voice-agent-0")──▶ VoiceAgentContainer starts, registers
 *   candidate joins ──▶ LiveKit dispatches ──▶ every agent offered; voice-agent-0 alone takes it
 *   pool's sweep: voice-agent-0 holds no call ──▶ retire: no job running? ──▶ stop
 */
import { Container } from "@cloudflare/containers";
import { type Duration, msOf, safe, sleep, type VoiceAgentContainerId } from "@xhire/common";
import { z } from "zod";

import type { Env } from "@/types";

/** The agent's health port (agents/src/main.ts): `/` is 200 once registered, `/worker` its jobs. */
const HEALTH_PORT = 8081;

/**
 * How long the container may sit without a request before it checks whether it holds a call: the
 * pool stops it sooner once it holds no seat, so this only catches a container the pool lost track
 * of. Longer than a candidate's wait in the lobby, which a call's seat is woken at.
 */
const IDLE_CHECK = "20m";

/** How long the agent may take to register with LiveKit once its port is up. */
const REGISTER_TIMEOUT: Duration = "60s";

/** How often to ask whether it has registered: 60 s / 1 s = 60 tries at most. */
const REGISTER_POLL: Duration = "1s";

/** The agent's `/worker` answer, of which only its running jobs count. */
const WorkerSchema = z.looseObject({ active_jobs: z.int().min(0) });

/**
 * What the agent is started with: its own name, which it takes calls for (agents/src/seat.ts), and
 * the Worker's secrets it calls its services with. Its addresses it knows itself: its image runs
 * in production (@xhire/common, hosts).
 */
function agentEnv(env: Env, name: VoiceAgentContainerId): Record<string, string> {
	return {
		VOICE_AGENT_CONTAINER: name,
		LIVEKIT_API_KEY: env.LIVEKIT_API_KEY,
		LIVEKIT_API_SECRET: env.LIVEKIT_API_SECRET,
		EGRESS_TOKEN: env.EGRESS_TOKEN,
		R2_ACCESS_KEY_ID: env.R2_ACCESS_KEY_ID,
		R2_SECRET_ACCESS_KEY: env.R2_SECRET_ACCESS_KEY,
		TEMPORAL_API_KEY: env.TEMPORAL_API_KEY,
		CLOUDFLARE_API_TOKEN: env.CLOUDFLARE_API_TOKEN,
		AI_GATEWAY_TOKEN: env.AI_GATEWAY_TOKEN,
		ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
		ELEVEN_API_KEY: env.ELEVEN_API_KEY,
		OPENAI_API_KEY: env.OPENAI_API_KEY,
		GEMINI_API_KEY: env.GEMINI_API_KEY,
		VERTEX_API_KEY: env.VERTEX_API_KEY,
	};
}

export class VoiceAgentContainer extends Container<Env> {
	/** The port every request without one goes to: the agent's health port. */
	defaultPort = HEALTH_PORT;

	/** How often an idle container checks whether it holds a call (onActivityExpired). */
	sleepAfter = IDLE_CHECK;

	/**
	 * Starts the agent, named `name`, if it is not running yet, and returns once it is registered
	 * with LiveKit; one already registered returns at once. Throws when it does not register in
	 * REGISTER_TIMEOUT, so the seat's caller can say the call cannot start.
	 */
	async wake(name: VoiceAgentContainerId): Promise<void> {
		await this.startAndWaitForPorts({ startOptions: { envVars: agentEnv(this.env, name) } });
		const deadline = Date.now() + msOf(REGISTER_TIMEOUT);
		while (Date.now() < deadline) {
			const registered = await this.isRegistered();
			if (registered) return;
			await sleep(REGISTER_POLL);
		}
		throw new Error(`The agent in ${name} did not register with LiveKit`);
	}

	/** Whether the agent's health check says it is registered with LiveKit (200), not yet (503). */
	private async isRegistered(): Promise<boolean> {
		const response = await safe(this.containerFetch(`http://agent:${HEALTH_PORT}/`));
		return response.succeeded() && response.unwrap().ok;
	}

	/**
	 * How many calls the agent is running, from its `/worker`:
	 *   { "agent_name": "agent", "active_jobs": 2, … } → 2
	 */
	private async readActiveJobs(): Promise<number> {
		const response = await this.containerFetch(`http://agent:${HEALTH_PORT}/worker`);
		return WorkerSchema.parse(await response.json()).active_jobs;
	}

	/**
	 * Stops the container when its agent runs no call, as the pool asks once it holds no seat; one
	 * still running a call (a candidate rejoining, its seat freed early) is left to finish it.
	 * An agent that does not answer runs no call, so it is stopped too. Stopping sends SIGTERM, on
	 * which the agent drains: it ends no call, and takes no new one.
	 */
	async retire(): Promise<void> {
		const jobs = await safe(this.readActiveJobs());
		if (jobs.succeeded() && jobs.unwrap() > 0) return;
		await this.stop();
	}

	/** The pool's check, made by the container itself, for one the pool lost track of. */
	override async onActivityExpired(): Promise<void> {
		const jobs = await safe(this.readActiveJobs());
		if (jobs.succeeded() && jobs.unwrap() > 0) return this.renewActivityTimeout();
		await this.stop();
	}

	/** Logs a container that failed, and passes the error on. */
	override onError(error: unknown): unknown {
		console.error("agent container failed", error);
		return error;
	}
}
