import { Assessments } from "@/models/assessments";
import { Candidates } from "@/models/candidates";
import { Cvs } from "@/models/cvs";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Skills } from "@/models/skills";

export * from "@/schemas";
export { Assessments, Candidates, Cvs, Jobs, Locations, Skills };

// Every model, over the `DB` binding of the request using it: `models.jobs.create(...)`.
export const models = {
	assessments: new Assessments(),
	candidates: new Candidates(),
	cvs: new Cvs(),
	jobs: new Jobs(),
	locations: new Locations(),
	skills: new Skills(),
};
