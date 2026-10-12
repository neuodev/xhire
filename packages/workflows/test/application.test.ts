import { describe, expect, it } from "vitest";

import {
	APPLICATION_SIGNAL,
	APPLICATION_WORKFLOW,
	ApplicationArgsSchema,
	ApplicationEventSchema,
	applicationWorkflowId,
} from "@/application";
import { TASK_QUEUE, TEMPORAL_NAMESPACE } from "@/temporal";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";

describe("the application workflow", () => {
	it("runs once per application, under an id made from it", () => {
		expect(APPLICATION_WORKFLOW).toBe("application");
		expect(applicationWorkflowId(applicationId)).toBe(`application-${applicationId}`);
	});

	it("starts with the application's id, and nothing else", () => {
		expect(ApplicationArgsSchema.parse({ applicationId })).toEqual({ applicationId });
		expect(ApplicationArgsSchema.safeParse({ applicationId: "1" }).success).toBe(false);
		expect(ApplicationArgsSchema.safeParse({ applicationId, extra: 1 }).success).toBe(false);
	});

	it("takes every event on one signal, and only the kinds it knows", () => {
		expect(APPLICATION_SIGNAL).toBe("application-event");
		expect(ApplicationEventSchema.parse({ kind: "applied" })).toEqual({ kind: "applied" });
		expect(ApplicationEventSchema.safeParse({ kind: "hired" }).success).toBe(false);
	});
});

describe("Temporal", () => {
	it("names the namespace and task queue engine workflows run on", () => {
		expect(TEMPORAL_NAMESPACE).toBe("default");
		expect(TASK_QUEUE).toBe("main");
	});
});
