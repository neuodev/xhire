import { describe, expect, it } from "vitest";

import { Assessments, Jobs, Locations, models } from "@/worker";

describe("@xhire/db/worker", () => {
	it("exports every model", () => {
		expect(models.assessments).toBeInstanceOf(Assessments);
		expect(models.jobs).toBeInstanceOf(Jobs);
		expect(models.locations).toBeInstanceOf(Locations);
	});

	it("runs queries on the Worker's DB binding", async () => {
		expect(await models.locations.find(null, "Maadi")).not.toBeNull();
	});
});
