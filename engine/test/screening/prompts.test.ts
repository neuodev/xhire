import { describe, expect, it } from "vitest";

import { answerKey, promptKey, requestKey, schemaKey } from "@/screening/prompts";

const APPLICATION = "0b6f6b2e-5d1c-4a1f-9a3e-2f7c1d9e8b40";

describe("promptKey", () => {
	it("keeps the text under prompts/, the application, and what Clef read", () => {
		expect(promptKey(APPLICATION, "cv")).toBe(`prompts/${APPLICATION}/cv.txt`);
		expect(promptKey(APPLICATION, "github", "repositories", "ledger.js")).toBe(
			`prompts/${APPLICATION}/github/repositories/ledger.js.txt`,
		);
	});

	it("refuses a part that would leave the folder, or that is not one", () => {
		expect(() => promptKey(APPLICATION, "..")).toThrow(/takes no part "\.\."/);
		expect(() => promptKey(APPLICATION, "github/pick")).toThrow(/takes no part "github\/pick"/);
		expect(() => promptKey("", "cv")).toThrow(/takes no part ""/);
	});
});

describe("schemaKey", () => {
	it("keeps a request's schema next to its text", () => {
		expect(schemaKey(promptKey(APPLICATION, "cv"))).toBe(`prompts/${APPLICATION}/cv.schema.json`);
		expect(schemaKey(promptKey(APPLICATION, "github", "repositories", "ledger.js"))).toBe(
			`prompts/${APPLICATION}/github/repositories/ledger.js.schema.json`,
		);
	});

	it("refuses a key that is not a prompt's", () => {
		expect(() => schemaKey("interviews/0b6f/7c1e/plan.json")).toThrow(/Not a prompt's key/);
		expect(() => requestKey("interviews/0b6f/7c1e/plan.json")).toThrow(/Not a prompt's key/);
		expect(() => answerKey("interviews/0b6f/7c1e/plan.json")).toThrow(/Not a prompt's key/);
	});
});

describe("requestKey", () => {
	it("keeps a whole request next to its text, for a plan's attempt or an agent's turn", () => {
		expect(requestKey(promptKey(APPLICATION, "interviews", "7c1e", "plan-attempt-2"))).toBe(
			`prompts/${APPLICATION}/interviews/7c1e/plan-attempt-2.request.json`,
		);
		expect(requestKey(promptKey("agent", "8e76", "turn-12"))).toBe(
			"prompts/agent/8e76/turn-12.request.json",
		);
	});
});

describe("answerKey", () => {
	it("keeps what the model answered next to its text, under the same name", () => {
		expect(answerKey(promptKey(APPLICATION, "github", "pick"))).toBe(
			`prompts/${APPLICATION}/github/pick.json`,
		);
	});
});
