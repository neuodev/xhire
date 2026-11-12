/**
 * What our voice agent's health port answers (agents/src/main.ts), as a fake container's process
 * gives it (test/container.ts, `runtime.answer`): `/` is 200 once the agent is registered with
 * LiveKit and 503 before, `/worker` lists its running jobs.
 */
import { vi } from "vitest";
import { z } from "zod";

/** How long the agent may take to register, in ms: src/voice/container.ts's REGISTER_TIMEOUT, 60 s. */
export const REGISTER_TIMEOUT_MS = 60_000;

/** The agent's `/worker` answer, as it reports its running jobs. */
const WORKER_PATH = "/worker";

/** How a test reads what was sent to the agent: its path, e.g. "/worker". */
const UrlSchema = z.url().transform((url) => new URL(url).pathname);

/** Whether `url` asks for the agent's jobs: http://agent:8081/worker → true; …/ → false. */
function isJobsRequest(url: string): boolean {
	return UrlSchema.parse(url) === WORKER_PATH;
}

/**
 * The `/worker` answer of an agent running `jobs` calls:
 *   2 → { "agent_name": "agent", "active_jobs": 2 }
 */
function answerJobs(jobs: number): Response {
	return Response.json({ agent_name: "agent", active_jobs: jobs });
}

/**
 * A registered agent running `jobs` calls: `/` is 200, `/worker` says `jobs`:
 *   answerAgent(0) → / 200; /worker { active_jobs: 0 }
 */
export function answerAgent(jobs: number): (url: string) => Promise<Response> {
	return async (url) => {
		if (isJobsRequest(url)) return answerJobs(jobs);
		return new Response(null, { status: 200 });
	};
}

/**
 * An agent that registers on its second poll, a second after its port is up: `/` is 503, then 200.
 */
export function answerRegisteringLate(): (url: string) => Promise<Response> {
	const polls = { count: 0 };
	return async () => {
		polls.count += 1;
		if (polls.count === 1) return new Response(null, { status: 503 });
		return new Response(null, { status: 200 });
	};
}

/**
 * An agent that never registers, without the test waiting out REGISTER_TIMEOUT: its port refuses
 * the poll, and the clock jumps past the timeout as it does, so the wake gives up after one poll
 * and one second's wait:
 *   poll at 0 s, refused, the clock now 60 s → wait 1 s → 60 s is past the deadline → throws
 */
export function answerNeverRegistered(): (url: string) => Promise<Response> {
	return async () => {
		vi.setSystemTime(Date.now() + REGISTER_TIMEOUT_MS);
		throw new TypeError("connection refused");
	};
}
