import type { Message } from "@anthropic-ai/sdk/resources/messages";
import { buildPlan, FILES } from "@test/technical";
import { describe, expect, it } from "vitest";

import { PLAN_MODEL } from "@/interview/shared";
import { buildPlanRequest, PLAN_FORMAT, readPlanAnswer } from "@/interview/technical/request";

/** Sonnet's answer, writing `answer` as the plan. */
function buildAnswerMessage(answer: object): Message {
	return {
		id: "msg_1",
		container: null,
		diagnostics: null,
		type: "message",
		role: "assistant",
		model: PLAN_MODEL,
		content: [{ type: "text", text: JSON.stringify(answer), citations: null }],
		stop_reason: "end_turn",
		stop_sequence: null,
		stop_details: null,
		usage: {
			input_tokens: 9_000,
			output_tokens: 3_000,
			cache_creation_input_tokens: 1_500,
			cache_read_input_tokens: 0,
			cache_creation: null,
			inference_geo: null,
			output_tokens_details: null,
			server_tool_use: null,
			service_tier: null,
			speed: null,
		},
	};
}

describe("buildPlanRequest", () => {
	it("asks Sonnet in the plan's schema, the sources cached", () => {
		const request = buildPlanRequest("# Job", null);

		expect(request.model).toBe(PLAN_MODEL);
		expect(request.output_config?.format).toEqual(PLAN_FORMAT);
		expect(request.messages).toEqual([
			{
				role: "user",
				content: [{ type: "text", text: "# Job", cache_control: { type: "ephemeral" } }],
			},
		]);
	});

	it("goes on from its last plan when asked again, with the rules it broke", () => {
		const plan = buildPlan();
		const failed = [{ key: "anchors", rationale: "Line 2 is not what you copied." }];

		const { messages } = buildPlanRequest("# Job", { answer: plan, failed });

		expect(messages.at(1)).toEqual({ role: "assistant", content: JSON.stringify(plan) });
		expect(JSON.stringify(messages.at(2))).toContain("anchors: Line 2 is not what you copied.");
	});
});

describe("readPlanAnswer", () => {
	it("reads the plan and its tokens, breaking no rule", () => {
		const plan = buildPlan();

		const reviewed = readPlanAnswer(buildAnswerMessage(plan), FILES);

		expect(reviewed.answer).toEqual(plan);
		expect(reviewed.failed).toEqual([]);
		expect(reviewed.tokens).toEqual({
			inputTokens: 9_000,
			outputTokens: 3_000,
			cacheWriteTokens: 1_500,
			cacheReadTokens: 0,
		});
	});

	it("reviews the plan against the files Sonnet read", () => {
		const { failed } = readPlanAnswer(buildAnswerMessage(buildPlan()), []);

		expect(failed.map(({ key }) => key)).toEqual(["anchors"]);
	});
});
