import { renderInEnglish } from "@test/intl";
import { asOrgId, newUsageId } from "@xhire/common";
import type { ModelUsage } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { readStage, sumByStage, UsageCosts } from "@/components/dev/usage";

/** A request to a model, as cheap as its cost says, with these changes. */
function buildRow(changes: Partial<ModelUsage>): ModelUsage {
	return {
		id: newUsageId(),
		orgId: asOrgId("org_1"),
		jobId: null,
		applicationId: null,
		sessionId: null,
		phase: "analysis",
		task: "cv",
		provider: "cloudflare",
		model: "clef",
		mode: "direct",
		inputTokens: 1000,
		outputTokens: 200,
		cacheWriteTokens: 0,
		cacheReadTokens: 0,
		audioMs: 0,
		characters: 0,
		inputPrice: 0.24,
		outputPrice: 0,
		cacheWritePrice: 0,
		cacheReadPrice: 0,
		audioPrice: 0,
		characterPrice: 0,
		costUsd: 1,
		prompt: null,
		createdAt: 1794245772103,
		...changes,
	};
}

describe("readStage", () => {
	it("reads the stage from the task", () => {
		expect(readStage({ task: "github-pick", prompt: null })).toBe("analysis");
		expect(readStage({ task: "screening-evaluation", prompt: null })).toBe("screening");
		expect(readStage({ task: "technical-interview", prompt: null })).toBe("technical");
		expect(readStage({ task: "assessment", prompt: null })).toBe("assessment");
		expect(readStage({ task: "agent-turn", prompt: null })).toBeNull();
	});

	it("tells an interview's plan by where its prompt is kept", () => {
		const technical = "applications/1/interviews/technical/prompts/plan/prompt.txt";
		const screening = "applications/1/interviews/screening/prompts/plan/prompt.txt";

		expect(readStage({ task: "interview-plan", prompt: technical })).toBe("technical");
		expect(readStage({ task: "interview-plan", prompt: screening })).toBe("screening");
		expect(readStage({ task: "interview-plan", prompt: null })).toBe("screening");
	});
});

describe("sumByStage", () => {
	it("adds up each stage, in the hiring order, leaving out one with no requests", () => {
		const totals = sumByStage([
			buildRow({ task: "assessment", costUsd: 0.5 }),
			buildRow({ task: "cv", costUsd: 0.00024 }),
			buildRow({ task: "linkedin", costUsd: 0.0001 }),
		]);

		expect(totals.map((each) => [each.stage, each.requests, each.cost.toString()])).toEqual([
			["analysis", 2, "0.00034"],
			["assessment", 1, "0.5"],
		]);
	});
});

describe("UsageCosts", () => {
	it("shows the rate, each request in USD and EGP, and the total", () => {
		const html = renderInEnglish(
			<UsageCosts
				value={[buildRow({ costUsd: 1 }), buildRow({ task: "assessment", costUsd: 2 })]}
			/>,
		);

		expect(html).toContain("1 USD = 55.65 EGP, with the card fee");
		expect(html).toContain("$1.000000");
		expect(html).toContain("55.6500");
		expect(html).toContain(">Total<");
		expect(html).toContain("$3.000000");
		expect(html).toContain("166.9500");
	});

	it("says what a request used, leaving out what it did not, and marks a batch", () => {
		const speech = renderInEnglish(
			<UsageCosts
				value={[buildRow({ inputTokens: 0, outputTokens: 0, audioMs: 90000, mode: "batch" })]}
			/>,
		);

		expect(renderInEnglish(<UsageCosts value={[buildRow({})]} />)).toContain("1,000 in · 200 out");
		expect(speech).toContain("90s audio");
		expect(speech).toContain(">batch<");
		expect(speech).not.toContain(" in ·");
	});

	it("says there is nothing yet, and why it could not read a row", () => {
		expect(renderInEnglish(<UsageCosts value={[]} />)).toContain("Nothing yet.");
		expect(renderInEnglish(<UsageCosts value={[{ task: "cv" }]} />)).toContain("text-error");
	});
});
