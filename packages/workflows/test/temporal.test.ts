import { describe, expect, it } from "vitest";

import {
	buildDeploymentWorkflowId,
	findDeploymentByWorkflowId,
	MEDIA_TASK_QUEUE,
	TASK_QUEUE,
	TEMPORAL_NAMESPACE,
} from "@/temporal";

describe("Temporal", () => {
	it("names the namespace and task queues engine workflows run on", () => {
		expect(TEMPORAL_NAMESPACE).toBe("default");
		expect(TASK_QUEUE).toBe("main");
		expect(MEDIA_TASK_QUEUE).toBe("media");
	});
});

describe("buildDeploymentWorkflowId", () => {
	it("prefixes a workflow's id with its deployment", () => {
		expect(buildDeploymentWorkflowId("main", "application-0b6f2c9e")).toBe(
			"main:application-0b6f2c9e",
		);
		expect(buildDeploymentWorkflowId("preview", "application-0b6f2c9e")).toBe(
			"preview:application-0b6f2c9e",
		);
	});
});

describe("findDeploymentByWorkflowId", () => {
	it("reads the deployment from the prefix", () => {
		expect(findDeploymentByWorkflowId("preview:application-0b6f2c9e")).toBe("preview");
		expect(findDeploymentByWorkflowId("main:application-0b6f2c9e")).toBe("main");
	});

	it("throws for an id with no deployment", () => {
		expect(() => findDeploymentByWorkflowId("application-0b6f2c9e")).toThrow();
	});
});
