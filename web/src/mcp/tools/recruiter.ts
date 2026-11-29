/**
 * v0: what a recruiter can do with their jobs from Claude, ChatGPT or any MCP client, as
 * themselves and inside their own organizations: list their organizations, read and draft jobs,
 * publish and close them. Their applicants are applicants.ts's. Candidate actions (approve,
 * reject, advance) come in phase 5.
 */
import "server-only";

import { type JobId, JobIdSchema, type UserId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { listOrganizations, OrganizationInput, resolveOrganization } from "@/mcp/organizations";
import { defineTool, type Tool } from "@/mcp/tool";
import {
	BudgetInput,
	DESCRIPTIONS,
	LocationInput,
	readJob,
	type Scope,
	SkillsInput,
	setBudget,
	setLocation,
	setSkills,
	UpdateInput,
	updateJob,
} from "@/server/drafting";

/** How many jobs a page of list-jobs holds. */
const JOBS_PAGE = 50;

/** The input of a tool about one job: the job, and its organization for a recruiter in several. */
const JobInput = z.strictObject({ jobId: JobIdSchema, organizationId: OrganizationInput });

/** A time in ms as the model reads it, null for none: 0 → "1970-01-01T00:00:00.000Z". */
function isoDate(timestamp: number | null): string | null {
	return timestamp === null ? null : new Date(timestamp).toISOString();
}

/** The recruiter's tools for their organizations and jobs, acting as `userId`. */
export function recruiterTools(userId: UserId): Tool[] {
	/** A job id from the arguments, as a scope only inside the recruiter's organization. */
	async function resolveScope(jobId: JobId, organizationId: string | undefined): Promise<Scope> {
		return { orgId: await resolveOrganization(userId, organizationId), jobId };
	}

	return [
		defineTool({
			name: "list-organizations",
			description: "List the companies you recruit for on Xhire, with your role in each.",
			input: z.strictObject({}),
			readOnly: true,
			run: () => listOrganizations(userId),
		}),
		defineTool({
			name: "list-jobs",
			description:
				"List an organization's jobs, newest first: drafts, open and closed ones, a page at a time. Pass the result's `next` as `from` for the following page; it is null after the last.",
			input: z.strictObject({
				organizationId: OrganizationInput,
				from: JobIdSchema.nullable()
					.default(null)
					.describe("The `next` of the previous page; leave out for the first page."),
			}),
			readOnly: true,
			run: async ({ organizationId, from }) => {
				const orgId = await resolveOrganization(userId, organizationId);
				const page = await models.jobs.list({ orgId, from, limit: JOBS_PAGE });
				return {
					jobs: page.jobs.map((job) => ({
						id: job.id,
						role: job.role,
						status: job.status,
						seniority: job.seniority,
						createdAt: isoDate(job.createdAt),
						publishedAt: isoDate(job.publishedAt),
						closedAt: isoDate(job.closedAt),
					})),
					next: page.next,
				};
			},
		}),
		defineTool({
			name: "get-job",
			description: DESCRIPTIONS.get,
			input: JobInput,
			readOnly: true,
			run: async ({ jobId, organizationId }) => readJob(await resolveScope(jobId, organizationId)),
		}),
		defineTool({
			name: "create-job",
			description:
				"Start a new job as an empty draft, then fill it in with update-job and the set-* tools.",
			input: z.strictObject({ organizationId: OrganizationInput }),
			readOnly: false,
			run: async ({ organizationId }) => {
				const orgId = await resolveOrganization(userId, organizationId);
				const job = await models.jobs.create(orgId, userId);
				return readJob({ orgId, jobId: job.id });
			},
		}),
		defineTool({
			name: "update-job",
			description: DESCRIPTIONS.update,
			input: UpdateInput.extend(JobInput.shape),
			readOnly: false,
			run: async ({ jobId, organizationId, ...patch }) =>
				updateJob(await resolveScope(jobId, organizationId), patch),
		}),
		defineTool({
			name: "set-location",
			description: DESCRIPTIONS.location,
			input: LocationInput.extend(JobInput.shape),
			readOnly: false,
			run: async ({ jobId, organizationId, ...place }) =>
				setLocation(await resolveScope(jobId, organizationId), place),
		}),
		defineTool({
			name: "set-skills",
			description: DESCRIPTIONS.skills,
			input: SkillsInput.extend(JobInput.shape),
			readOnly: false,
			run: async ({ jobId, organizationId, ...args }) =>
				setSkills(await resolveScope(jobId, organizationId), args),
		}),
		defineTool({
			name: "set-budget",
			description: DESCRIPTIONS.budget,
			input: BudgetInput.extend(JobInput.shape),
			readOnly: false,
			run: async ({ jobId, organizationId, ...caps }) =>
				setBudget(await resolveScope(jobId, organizationId), caps),
		}),
		defineTool({
			name: "publish-job",
			description:
				"Publish a complete draft: it gets its public link and starts taking applications. If something is still missing, nothing changes and the missing fields are returned.",
			input: JobInput,
			readOnly: false,
			destructive: true,
			run: async ({ jobId, organizationId }) => {
				const scope = await resolveScope(jobId, organizationId);
				const result = await models.jobs.publish(scope.orgId, scope.jobId);
				if (result === null) throw new Error("This job is not a draft.");
				return result.published ? readJob(scope) : { missing: result.missing };
			},
		}),
		defineTool({
			name: "close-job",
			description: "Close an open job: it stops taking applications.",
			input: JobInput,
			readOnly: false,
			destructive: true,
			run: async ({ jobId, organizationId }) => {
				const scope = await resolveScope(jobId, organizationId);
				const closed = await models.jobs.close(scope.orgId, scope.jobId);
				if (closed === null) throw new Error("This job is not open.");
				return readJob(scope);
			},
		}),
	];
}
