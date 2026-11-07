import { describe, expect, it } from "vitest";

import { MEDIA_TASK_QUEUE, TASK_QUEUE, TEMPORAL_NAMESPACE } from "@/temporal";

describe("Temporal", () => {
	it("names the namespace and task queues engine workflows run on", () => {
		expect(TEMPORAL_NAMESPACE).toBe("default");
		expect(TASK_QUEUE).toBe("main");
		expect(MEDIA_TASK_QUEUE).toBe("engine-media");
	});
});
