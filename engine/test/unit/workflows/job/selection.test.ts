import { newApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { selectAdvancing } from "@/workflows/job/selection";

describe("selectAdvancing", () => {
	it("moves on everyone at a gate, from the phase they are at, in the order they arrived", () => {
		const analyzed = newApplicationId();
		const completed = newApplicationId();
		const evaluated = newApplicationId();

		expect(
			selectAdvancing({
				[analyzed]: { name: "analysis", sub: "analyzed" },
				[completed]: { name: "screening", sub: "completed" },
				[evaluated]: { name: "assessment", sub: "evaluated" },
			}),
		).toEqual([
			{
				applicationId: analyzed,
				from: { name: "analysis", sub: "analyzed" },
				to: { name: "screening", sub: "inviting" },
			},
			{
				applicationId: completed,
				from: { name: "screening", sub: "completed" },
				to: { name: "assessment", sub: "inviting" },
			},
			{
				applicationId: evaluated,
				from: { name: "assessment", sub: "evaluated" },
				to: { name: "technical", sub: "inviting" },
			},
		]);
	});

	it.each([
		{ name: "analysis", sub: "reading" },
		{ name: "screening", sub: "invited" },
		{ name: "screening", sub: "started" },
		{ name: "screening", sub: "dormant" },
		{ name: "screening", sub: "uninvited" },
		{ name: "assessment", sub: "invited" },
		{ name: "assessment", sub: "dormant" },
		{ name: "technical", sub: "completed" },
	] as const)("leaves one at $name, $sub where it is", (phase) => {
		expect(selectAdvancing({ [newApplicationId()]: phase })).toEqual([]);
	});

	it("selects no one from nothing", () => {
		expect(selectAdvancing({})).toEqual([]);
	});
});
