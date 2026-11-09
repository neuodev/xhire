import { AGENT_CONFIRM_TOOLS } from "@xhire/workflows";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { AGENT_TOOLS, findTool } from "@/agent/tools";
import { toClaude, tool } from "@/agent/tools/tool";

describe("toClaude", () => {
	it("hands the model a tool's name, words and input as a JSON Schema object", () => {
		const echo = tool({
			name: "echo",
			description: "Say it back.",
			input: z.strictObject({ text: z.string().describe("What to say.") }),
			run: async (_context, { text }) => ({ output: text }),
		});

		expect(toClaude(echo)).toEqual({
			name: "echo",
			description: "Say it back.",
			input_schema: {
				type: "object",
				properties: { text: { type: "string", description: "What to say." } },
				required: ["text"],
				additionalProperties: false,
			},
		});
	});
});

describe("AGENT_TOOLS", () => {
	it("names every tool once, in kebab-case", () => {
		const names = AGENT_TOOLS.map((each) => each.name);

		expect(new Set(names).size).toBe(names.length);
		for (const name of names) expect(name).toMatch(/^[a-z]+(-[a-z]+)*$/u);
	});

	it("has every tool that waits for the recruiter", () => {
		for (const name of AGENT_CONFIRM_TOOLS) expect(findTool(name)).toBeDefined();
		expect(findTool("hire-everyone")).toBeUndefined();
	});
});
