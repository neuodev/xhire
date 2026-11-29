/**
 * Every Temporal workflow the engine runs.
 *
 * Workflow code is replayed from history after a crash, so it must be deterministic. It
 * runs in Temporal's sandbox, which replaces Date, Math.random and timers with replay-safe
 * versions; anything else non-deterministic (network, disk, environment) goes in an
 * activity. Import activities as types only, so their code never enters the bundle.
 *
 * Workflows inherit the worker's PINNED versioning (src/worker.ts): a run finishes on the
 * build it started on. Long-lived workflows must roll forward explicitly at
 * continue-as-new, or an old build's container class can never be retired, as the
 * application workflow does:
 *
 *   makeContinueAsNewFunc<typeof myWorkflow>({ initialVersioningBehavior: "AUTO_UPGRADE" })
 */
import { proxyActivities } from "@temporalio/workflow";

import type * as activities from "@/activities";

export { agent } from "@/workflows/agent";
export { application } from "@/workflows/application";
export { job } from "@/workflows/job";
/**
 * A workflow's type is the name its function is exported under, and enum values are kebab-case
 * (AGENTS.md), so one named with more than one word is exported under its kebab-case name
 * (@xhire/workflows: CALL_PLAYGROUND_WORKFLOW), which Temporal looks it up by.
 */
export { callPlayground as "call-playground" } from "@/workflows/playground";
export { summary } from "@/workflows/summary";

/**
 * Temporal refuses to schedule an activity with no timeout: a lost worker would otherwise
 * leave the workflow waiting forever.
 */
const { ping: pingActivity } = proxyActivities<typeof activities>({
	startToCloseTimeout: "10 seconds",
});

/** Runs the ping activity once. */
export async function ping(name: string): Promise<string> {
	return pingActivity(name);
}
