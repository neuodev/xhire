import { describe, expect, it } from "vitest";
import { z } from "zod";

import { check, failedChecks } from "@/arq";

describe("check", () => {
	const open = check("Is every question open-ended?");

	it("asks the rule as its description, with the rationale before the verdict", () => {
		const schema = z.toJSONSchema(open);

		expect(schema.description).toBe("Is every question open-ended?");
		expect(Object.keys(schema.properties ?? {})).toEqual(["rationale", "isSatisfied"]);
		expect(schema.additionalProperties).toBe(false);
	});

	it("keeps each check's question when several share a schema built with shared definitions", () => {
		// As Anthropic's SDK builds a schema (zodOutputFormat): z.toJSONSchema with reused: "ref".
		const checks = z.strictObject({
			open: check("Is every question open-ended?"),
			timed: check("Do the questions fit in 13 minutes?"),
		});

		const json = JSON.stringify(z.toJSONSchema(checks, { reused: "ref" }));

		expect(json).toContain("Is every question open-ended?");
		expect(json).toContain("Do the questions fit in 13 minutes?");
	});

	it("reads a check, and refuses one with a field it does not know", () => {
		expect(open.parse({ rationale: "Each asks how.", isSatisfied: true })).toEqual({
			rationale: "Each asks how.",
			isSatisfied: true,
		});
		expect(open.safeParse({ rationale: "", isSatisfied: true, score: 3 }).success).toBe(false);
	});
});

describe("failedChecks", () => {
	it("lists the checks that fail, in order, with the model's reason", () => {
		expect(
			failedChecks({
				open: { rationale: "Each asks how or why.", isSatisfied: true },
				timed: { rationale: "17 of 15 minutes.", isSatisfied: false },
				grounded: { rationale: "The AI question is generic.", isSatisfied: false },
			}),
		).toEqual([
			{ key: "timed", rationale: "17 of 15 minutes." },
			{ key: "grounded", rationale: "The AI question is generic." },
		]);
	});

	it("finds none when every check holds", () => {
		expect(failedChecks({ open: { rationale: "Each asks how.", isSatisfied: true } })).toEqual([]);
	});
});
