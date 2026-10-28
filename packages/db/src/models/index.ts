import { Agents } from "@/models/agents";
import { Applications } from "@/models/applications";
import { Assessments } from "@/models/assessments";
import { AssessmentSubmissions } from "@/models/assessments/submissions";
import { Blog } from "@/models/blog";
import { Budgets } from "@/models/budgets";
import { Candidates } from "@/models/candidates";
import { Cvs } from "@/models/cvs";
import { Dev } from "@/models/dev";
import { Interviews } from "@/models/interviews";
import { Jobs } from "@/models/jobs";
import { Linkedin } from "@/models/linkedin";
import { Locations } from "@/models/locations";
import { Posts } from "@/models/posts";
import { Questions } from "@/models/questions";
import { Screenings } from "@/models/screenings";
import { Skills } from "@/models/skills";
import { Transactions } from "@/models/transactions";
import { Usage } from "@/models/usage";
import { Vault } from "@/models/vault";
import { Waitlist } from "@/models/waitlist";

/**
 * The models, one per domain, each over the database plugged in: every query lives in one of them.
 * Its classes, for a caller that builds its own; `models` holds one of each.
 */

/** The library's assessments that fit a job best, best first (models/assessments/suggestions.ts). */
export { type JobTerms, SUGGESTIONS } from "@/models/assessments/suggestions";

/** The vault log's page size and how long it keeps a row, which its pages show. */
export { ACCESS_PAGE_SIZE, LOG_RETENTION_DAYS } from "@/models/vault";

export {
	Agents,
	Applications,
	AssessmentSubmissions,
	Assessments,
	Blog,
	Budgets,
	Candidates,
	Cvs,
	Dev,
	Interviews,
	Jobs,
	Linkedin,
	Locations,
	Posts,
	Questions,
	Screenings,
	Skills,
	Transactions,
	Usage,
	Vault,
	Waitlist,
};

/** Every model, over the database plugged in (see database.ts): `models.jobs.create(...)`. */
export const models = {
	agents: new Agents(),
	applications: new Applications(),
	assessments: new Assessments(),
	assessmentSubmissions: new AssessmentSubmissions(),
	blog: new Blog(),
	budgets: new Budgets(),
	candidates: new Candidates(),
	cvs: new Cvs(),
	dev: new Dev(),
	interviews: new Interviews(),
	jobs: new Jobs(),
	linkedin: new Linkedin(),
	locations: new Locations(),
	posts: new Posts(),
	questions: new Questions(),
	screenings: new Screenings(),
	skills: new Skills(),
	transactions: new Transactions(),
	usage: new Usage(),
	vault: new Vault(),
	waitlist: new Waitlist(),
};
