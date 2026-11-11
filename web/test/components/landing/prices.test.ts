import { egp } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { START as SIMULATOR } from "@/components/dev/pricing/scenario";
import { START as LANDING, totalPrice } from "@/components/landing/prices";
import { simulate } from "@/cost/simulate";

describe("the landing's starting job", () => {
	it("is the job the pricing simulator opens on: 100/40/20/5", () => {
		expect(LANDING).toEqual({
			applied: SIMULATOR.applicants,
			call: SIMULATOR.countByStage.called,
			task: SIMULATOR.countByStage.assessed,
			interview: SIMULATOR.countByStage.interviewed,
		});
	});

	it("costs what the simulator's price per job says: 6,200 EGP", () => {
		expect(totalPrice(LANDING)).toBe(egp(6_200).units);
		expect(totalPrice(LANDING)).toBe(simulate(SIMULATOR).job.revenue);
	});
});
