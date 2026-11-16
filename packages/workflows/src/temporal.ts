/**
 * Where engine workflows run: the engine's workers poll these queues in this namespace, and the
 * client (web) starts workflows on the main one. Changing a value here changes both ends of the wire.
 *
 * Both deployments (@xhire/common, DEPLOYMENTS) run on the same namespace, queues and workers: a
 * workflow is told apart by its id alone, which starts with its deployment's name
 * (buildDeploymentWorkflowId), so the engine's activities know which deployment's data to use
 * (findDeploymentByWorkflowId), and a preview run can never be a main one, even for a row copied from main
 * with its id.
 */
import { type Deployment, DeploymentSchema } from "@xhire/common";

/** The namespace every workflow runs in. */
export const TEMPORAL_NAMESPACE = "default";

/** The queue of every workflow, and of every activity but the video ones. */
export const TASK_QUEUE = "main";

/**
 * The media queue: the video activities, so their larger workers (the engine-media deployment's)
 * run nothing else.
 */
export const MEDIA_TASK_QUEUE = "media";

/** What parts a workflow's deployment from the rest of its id: main:application-0b6f2c9e-…. */
const DEPLOYMENT_SEPARATOR = ":";

/**
 * A workflow's id on a deployment, from its id as the contract names it (applicationWorkflowId…):
 *   main,    application-0b6f2c9e-… → main:application-0b6f2c9e-…
 *   preview, application-0b6f2c9e-… → preview:application-0b6f2c9e-…
 */
export function buildDeploymentWorkflowId(deployment: Deployment, id: string): string {
	return `${deployment}${DEPLOYMENT_SEPARATOR}${id}`;
}

/**
 * The deployment a workflow runs for, from its id (buildDeploymentWorkflowId); throws for an id with no
 * deployment before the separator, which no workflow of ours has:
 *   preview:application-0b6f2c9e-… → preview
 *   main:application-0b6f2c9e-…    → main
 *   application-0b6f2c9e-…         → throws
 */
export function findDeploymentByWorkflowId(workflowId: string): Deployment {
	const [deployment] = workflowId.split(DEPLOYMENT_SEPARATOR, 1);
	return DeploymentSchema.parse(deployment);
}
