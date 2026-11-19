import { Agents } from "@/models/agents";
import { Analyses } from "@/models/analyses";
import { Applications } from "@/models/applications";
import { Assessments } from "@/models/assessments";
import { Blog } from "@/models/blog";
import { Budgets } from "@/models/budgets";
import { Candidates } from "@/models/candidates";
import { EmailCodes } from "@/models/codes";
import { Connections } from "@/models/connections";
import { Cvs } from "@/models/cvs";
import { Dev } from "@/models/dev";
import { Devices } from "@/models/devices";
import { Interviews } from "@/models/interviews";
import { Invitations } from "@/models/invitations";
import { Jobs } from "@/models/jobs";
import { Linkedin } from "@/models/linkedin";
import { Locations } from "@/models/locations";
import { Members } from "@/models/members";
import { OAuthSignups } from "@/models/oauth";
import { Organizations } from "@/models/organizations";
import { Playground } from "@/models/playground";
import { Posts } from "@/models/posts";
import { Questions } from "@/models/questions";
import { Rounds } from "@/models/rounds";
import { Scores } from "@/models/scores";
import { Sessions } from "@/models/sessions";
import { Skills } from "@/models/skills";
import { Summaries } from "@/models/summaries";
import { Transactions } from "@/models/transactions";
import { Usage } from "@/models/usage";
import { Users } from "@/models/users";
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
	Analyses,
	Applications,
	Assessments,
	Blog,
	Budgets,
	Candidates,
	Connections,
	Cvs,
	Dev,
	Devices,
	EmailCodes,
	Interviews,
	Invitations,
	Jobs,
	Linkedin,
	Locations,
	Members,
	OAuthSignups,
	Organizations,
	Playground,
	Posts,
	Questions,
	Rounds,
	Scores,
	Sessions,
	Skills,
	Summaries,
	Transactions,
	Usage,
	Users,
	Vault,
	Waitlist,
};

/** Every model, over the database plugged in (see database.ts): `models.jobs.create(...)`. */
export const models = {
	agents: new Agents(),
	analyses: new Analyses(),
	applications: new Applications(),
	assessments: new Assessments(),
	blog: new Blog(),
	budgets: new Budgets(),
	candidates: new Candidates(),
	connections: new Connections(),
	cvs: new Cvs(),
	dev: new Dev(),
	devices: new Devices(),
	emailCodes: new EmailCodes(),
	interviews: new Interviews(),
	invitations: new Invitations(),
	jobs: new Jobs(),
	linkedin: new Linkedin(),
	playground: new Playground(),
	locations: new Locations(),
	members: new Members(),
	oauthSignups: new OAuthSignups(),
	organizations: new Organizations(),
	posts: new Posts(),
	questions: new Questions(),
	rounds: new Rounds(),
	scores: new Scores(),
	sessions: new Sessions(),
	skills: new Skills(),
	summaries: new Summaries(),
	transactions: new Transactions(),
	users: new Users(),
	usage: new Usage(),
	vault: new Vault(),
	waitlist: new Waitlist(),
};
