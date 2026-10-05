import { expect, it } from "vitest";

import { Assessments, Jobs, Locations, models } from "@/index";

it("exports every model", () => {
	expect(models.assessments).toBeInstanceOf(Assessments);
	expect(models.jobs).toBeInstanceOf(Jobs);
	expect(models.locations).toBeInstanceOf(Locations);
});
