import { PlaygroundCallIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	PLAYGROUND_SIGNAL,
	PLAYGROUND_WORKFLOW,
	PlaygroundArgsSchema,
	PlaygroundEndedSchema,
	playgroundWorkflowId,
} from "@/playground";

const callId = PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03");

describe("the playground workflow", () => {
	it("runs once per call, under an id made from it", () => {
		expect(PLAYGROUND_WORKFLOW).toBe("playground");
		expect(playgroundWorkflowId(callId)).toBe(`playground-${callId}`);
	});

	it("starts with the call alone", () => {
		expect(PlaygroundArgsSchema.parse({ callId })).toEqual({ callId });
		expect(PlaygroundArgsSchema.safeParse({ callId: "1" }).success).toBe(false);
		expect(PlaygroundArgsSchema.safeParse({ callId, userId: "user_2Z" }).success).toBe(false);
	});

	it("is told the call ended, with nothing more", () => {
		expect(PLAYGROUND_SIGNAL).toBe("call-ended");
		expect(PlaygroundEndedSchema.parse({})).toEqual({});
		expect(PlaygroundEndedSchema.safeParse({ at: 1 }).success).toBe(false);
	});
});
