/**
 * What Egress's health check answers (GET / on its health port), as a fake container's process
 * gives it (test/container.ts, `runtime.answer`): its CPU load, and one entry per active
 * recording, keyed by the recording's id.
 */
import { times } from "remeda";

/** The CPU load every health check reports, as a share of the container's CPUs. */
const CPU_LOAD = 0.31;

/**
 * Egress's health check with `recordings` active:
 *   0 → { "CpuLoad": 0.31 }
 *   2 → { "CpuLoad": 0.31, "EG_0": { "status": "active" }, "EG_1": { "status": "active" } }
 */
export function buildHealth(recordings: number): Record<string, unknown> {
	const active = times(recordings, (index) => [`EG_${index}`, { status: "active" }]);
	return { CpuLoad: CPU_LOAD, ...Object.fromEntries(active) };
}

/** An Egress recording `recordings` at once, answering its health check with them. */
export function answerHealth(recordings: number): (url: string) => Promise<Response> {
	return async () => Response.json(buildHealth(recordings));
}
