import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Skills } from "@/models/skills";

export * from "@/schemas";
export { Assessments, Jobs, Locations, Skills };

// Every model, over the `DB` binding of the request using it: `models.jobs.create(...)`.
export const models = {
	assessments: new Assessments(),
	jobs: new Jobs(),
	locations: new Locations(),
	skills: new Skills(),
};
