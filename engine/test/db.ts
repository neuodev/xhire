/** The engine tests' database: one in memory, and the rows they start from, made through the models. */

import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
	type ApplicationId,
	type AssessmentId,
	type CvId,
	type JobId,
	type Locale,
	type LocationId,
	newAssessmentId,
	OrgIdSchema,
	type QuestionId,
	type UserId,
	UserIdSchema,
} from "@xhire/common";
import { local, models, setDb } from "@xhire/db/node";

/** The schema D1 runs, as numbered SQL files. */
const MIGRATIONS = new URL("../../packages/db/migrations/", import.meta.url);

/** A Clerk id's random part: 27 base62 characters. */
const CLERK_ID_LENGTH = 27;

/** The characters of a Clerk id's random part. */
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * A fresh database in memory, built from the very migrations D1 runs, and plugged in for the
 * models through @xhire/db/node's local(), as `pnpm engine dev` plugs in the web's file.
 */
export function memoryDb(): void {
	const sqlite = new DatabaseSync(":memory:");
	/** Every migration, in order: 0001_init.sql, 0002_egypt.sql, … */
	const migrations = readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql"))
		.sort();
	for (const file of migrations) sqlite.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
	const database = local(sqlite);
	setDb(() => database);
}

/** A Clerk id with this prefix: org_2Z8sQ8…, fresh every call. */
function clerkId(prefix: string): string {
	const bytes = crypto.getRandomValues(new Uint8Array(CLERK_ID_LENGTH));
	return prefix + Array.from(bytes, (byte) => BASE62.charAt(byte % BASE62.length)).join("");
}

/** A curated backend assessment with one check, indexed: what a job needs to be published. */
export async function graded(): Promise<AssessmentId> {
	const id = newAssessmentId();
	await models.assessments.curated.add([
		{
			id,
			slug: `rate-limiter-${id}`,
			title: "API rate limiter",
			focus: "Per-client limits on a REST API",
			instructions: "## Context\n\nLimit each client to 10 requests a second.",
			durationMinutes: 240,
			category: "backend",
			difficulty: "hard",
			tags: ["rest-api", "concurrency"],
			levels: [],
			rubric: ["Returns 429 once a client goes over its limit."],
			quality: 4,
			url: "https://github.com/acme/rate-limiter",
		},
	]);
	return id;
}

/** One of our questions, indexed: what a job's technical interview asks, needed to publish it. */
export async function asked(): Promise<QuestionId> {
	const title = crypto.randomUUID();
	await models.questions.upsert([
		{
			source: "leetcode",
			sourceId: title,
			number: null,
			title,
			difficulty: "medium",
			tags: ["Array"],
			statement: "Given an array of integers `nums`, return the largest sum of a subarray.",
			solution: null,
			templates: {},
		},
	]);
	const filters = { query: title, difficulty: null, topic: null, page: 1 };
	const found = (await models.questions.list(null, filters)).questions.at(0);
	if (found === undefined) throw new Error("the question should be indexed");
	return found.id;
}

/**
 * A candidate onboarded with a CV: this user, with this LinkedIn and this GitHub or none, using Xhire in
 * this language and living in the place given.
 */
async function onboardCandidate({
	userId,
	locationId,
	linkedin,
	github,
	locale,
}: {
	userId: UserId;
	locationId: LocationId;
	linkedin: string | null;
	github: string | null;
	locale: Locale;
}): Promise<CvId> {
	const onboarded = await models.candidates.onboard({
		userId,
		profile: {
			phone: "+201001234567",
			locationId,
			github,
			linkedin,
			portfolio: null,
			experienceYears: 5,
		},
		locale,
		skillIds: [],
		cv: { key: `cvs/${userId}/cv.pdf`, name: "Galal.pdf", size: 1000, sha256: "a".repeat(64) },
	});
	if (onboarded.cv === null) throw new Error("onboarding should add the CV");
	return onboarded.cv.id;
}

/** Another candidate's application to a job that already exists, with no LinkedIn or GitHub. */
export async function applicant(jobId: JobId): Promise<ApplicationId> {
	const userId = UserIdSchema.parse(clerkId("user_"));
	const maadi = await models.locations.find(null, "Maadi");
	if (maadi === null) throw new Error("Maadi should be seeded");
	const cvId = await onboardCandidate({
		userId,
		locationId: maadi.id,
		linkedin: null,
		github: null,
		locale: "ar",
	});
	const salary = { salaryMin: 20_000, salaryMax: 30_000 };
	const applied = await models.applications.apply({ userId, jobId, cvId, salary });
	return applied.id;
}

/**
 * An application, made through the models as the app makes one: a candidate with this
 * LinkedIn, and this GitHub or none, using Xhire in this language, applying to a published senior
 * backend job asking for React.
 */
export async function application({
	linkedin,
	github = null,
	locale = "ar",
}: {
	linkedin: string | null;
	github?: string | null;
	locale?: Locale;
}): Promise<ApplicationId> {
	/** The company and its recruiter, and the place, skill and assessment their job uses. */
	const orgId = OrgIdSchema.parse(clerkId("org_"));
	const userId = UserIdSchema.parse(clerkId("user_"));
	const [maadi, react, assessmentId, questionId] = await Promise.all([
		models.locations.find(null, "Maadi"),
		models.skills.find(orgId, "React"),
		graded(),
		asked(),
	]);
	if (maadi === null || react === null) throw new Error("Maadi and React should be seeded");

	/** The candidate, onboarded with a CV. */
	const cvId = await onboardCandidate({ userId, locationId: maadi.id, linkedin, github, locale });

	/** The job, filled in and published. */
	const draft = await models.jobs.create(orgId, userId);
	await models.jobs.setSkills(orgId, draft.id, [react.id]);
	await models.jobs.update(orgId, draft.id, {
		role: "Senior Backend Engineer",
		description: "Build our payments platform.",
		seniority: "senior",
		employmentType: "full-time",
		workplace: "hybrid",
		locationId: maadi.id,
		assessmentId,
		questionId,
	});
	const published = await models.jobs.publish(orgId, draft.id);
	if (published?.published !== true) throw new Error("the job should have been published");

	/** The candidate's application to it, with their CV and expected salary. */
	const applied = await models.applications.apply({
		userId,
		jobId: draft.id,
		cvId,
		salary: { salaryMin: 20_000, salaryMax: 30_000 },
	});
	return applied.id;
}
