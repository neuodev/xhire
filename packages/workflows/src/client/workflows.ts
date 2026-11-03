import { AgentWorkflow } from "@/client/agent";
import { ApplicationWorkflow } from "@/client/application";
import { JobWorkflow } from "@/client/job";
import { type Connection, Temporal } from "@/client/temporal";

/**
 * Web's one door to the engine's workflows, one resource per workflow, all on one Temporal:
 *
 *   const workflows = new Workflows({ url, apiKey });
 *   await workflows.job.signal(jobId, "applied", { applicationId });
 *   await workflows.application.signal(applicationId, "assessment-submitted", {});
 *   await workflows.agent.send(args, { kind: "message", id, text });
 *
 * It holds no connection (each call is one HTTPS request), so it is cheap to make per
 * request, as a Worker must.
 */
export class Workflows {
	readonly job: JobWorkflow;
	readonly application: ApplicationWorkflow;
	readonly agent: AgentWorkflow;

	constructor(connection: Connection) {
		const temporal = new Temporal(connection);
		this.job = new JobWorkflow(temporal);
		this.application = new ApplicationWorkflow(temporal);
		this.agent = new AgentWorkflow(temporal);
	}
}
