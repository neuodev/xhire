import { describe, expect, it } from "vitest";

import { TASK_QUEUE, TEMPORAL_NAMESPACE } from "@/temporal";

describe("Temporal", () => {
	it("names the namespace and task queue engine workflows run on", () => {
		expect(TEMPORAL_NAMESPACE).toBe("default");
		expect(TASK_QUEUE).toBe("main");
	});
});
