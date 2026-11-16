import { AgentWorkflow } from "@/client/agent";
import { ApplicationWorkflow } from "@/client/application";
import { JobWorkflow } from "@/client/job";
import { CallPlaygroundWorkflow } from "@/client/playground";
import { type Connection, Temporal } from "@/client/temporal";

/**
 * Web's one door to the engine's workflows, one resource per workflow, all on one Temporal:
 *
 *   const workflows = new Workflows({ url, apiKey, deployment: "main" });
 *   await workflows.job.signal(jobId, "applied", { applicationId });
 *   await workflows.application.signal(applicationId, "assessment-submitted", {});
 *   await workflows.agent.send(args, { kind: "message", id, text });
 *   await workflows.callPlayground.end({ callId });
 *
 * It holds no connection (each call is one HTTPS request), so it is cheap to make per
 * request, as a Worker must.
 */
export class Workflows {
	readonly job: JobWorkflow;
	readonly application: ApplicationWorkflow;
	readonly agent: AgentWorkflow;
	readonly callPlayground: CallPlaygroundWorkflow;

	constructor(connection: Connection) {
		const temporal = new Temporal(connection);
		this.job = new JobWorkflow(temporal);
		this.application = new ApplicationWorkflow(temporal);
		this.agent = new AgentWorkflow(temporal);
		this.callPlayground = new CallPlaygroundWorkflow(temporal);
	}
}
