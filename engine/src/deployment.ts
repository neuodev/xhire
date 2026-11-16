/**
 * The deployment an activity works for (@xhire/common, DEPLOYMENTS): main's or preview's data,
 * through the same workers. Nothing but the workflow's id says which (@xhire/workflows,
 * deploymentWorkflowId), so it is read from the running activity's own: its database
 * (database.ts), its bucket (clients/r2.ts), its web address (config.app) and its workflows
 * (clients/temporal.ts) follow.
 */
import { Context } from "@temporalio/activity";
import { type Deployment, isDev } from "@xhire/common";
import { findDeploymentByWorkflowId } from "@xhire/workflows";

/**
 * The deployment of the running activity's workflow, by its id; main on the local stack, which is
 * main alone, where scripts and tests run activities outside any activity's context. In production
 * it throws outside an activity, or for an activity no workflow started, as no deployment can be
 * told:
 *   production, workflow preview:application-0b6f2c9e-… → preview
 *   production, workflow main:job-7c9e6679-…            → main
 *   development                                          → main
 */
export function readCurrentDeployment(): Deployment {
	if (isDev()) return "main";
	const workflow = Context.current().info.workflowExecution;
	if (workflow === undefined) throw new Error("This activity runs for no workflow");
	return findDeploymentByWorkflowId(workflow.workflowId);
}
