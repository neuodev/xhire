import { PlaygroundCallIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	CALL_PLAYGROUND_SIGNAL,
	CALL_PLAYGROUND_WORKFLOW,
	CallPlaygroundArgsSchema,
	CallPlaygroundEndedSchema,
	callPlaygroundWorkflowId,
} from "@/playground";

const callId = PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03");

describe("the call playground's workflow", () => {
	it("runs once per call, under an id made from it", () => {
		expect(CALL_PLAYGROUND_WORKFLOW).toBe("call-playground");
		expect(callPlaygroundWorkflowId(callId)).toBe(`call-playground-${callId}`);
	});

	it("starts with the call alone", () => {
		expect(CallPlaygroundArgsSchema.parse({ callId })).toEqual({ callId });
		expect(CallPlaygroundArgsSchema.safeParse({ callId: "1" }).success).toBe(false);
		expect(
			CallPlaygroundArgsSchema.safeParse({ callId, userId: "9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d" })
				.success,
		).toBe(false);
	});

	it("is told the call ended, with nothing more", () => {
		expect(CALL_PLAYGROUND_SIGNAL).toBe("call-ended");
		expect(CallPlaygroundEndedSchema.parse({})).toEqual({});
		expect(CallPlaygroundEndedSchema.safeParse({ at: 1 }).success).toBe(false);
	});
});
