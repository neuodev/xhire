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
	newUserId,
	type OrgId,
	type QuestionId,
	type UserId,
} from "@xhire/common";
import { local, models, setDb } from "@xhire/db/node";
import type { User, UserName } from "@xhire/db/schemas";

/** The schema D1 runs, as numbered SQL files. */
const MIGRATIONS = new URL("../../packages/db/migrations/", import.meta.url);

/** The database memoryDb made last, for a test to change what no model changes (deleteAccount). */
let current: DatabaseSync | null = null;

/**
 * A fresh database in memory, built from the very migrations D1 runs, and plugged in for the
 * models through @xhire/db/node's local(), as `pnpm engine dev` plugs in the web's file.
 */
export function memoryDb(): void {
	const sqlite = new DatabaseSync(":memory:");
	current = sqlite;
	/** Every migration, in order: 0001_init.sql, 0002_egypt.sql, … */
	const migrations = readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql"))
		.sort();
	for (const file of migrations) sqlite.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
	const database = local(sqlite);
	setDb(() => database);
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

/** The password hash every test account signs up with; nothing checks it. */
const PASSWORD = "pbkdf2$100000$c2FsdA$aGFzaA";

/** The name a test's candidate goes by, unless the test gives another. */
const GALAL: UserName = { firstName: "Galal", lastName: null };

/**
 * A candidate's account, as sign-up makes one, with an email of its own and this name: its id.
 *   newCandidate({ firstName: "Omar", lastName: "Ahmed" }) → "3f9a…", Omar Ahmed, 3f9a…@xhire.net
 */
async function newCandidate(name: UserName): Promise<UserId> {
	const registered = await models.users.register({
		email: `${newUserId()}@xhire.net`,
		password: PASSWORD,
		type: "candidate",
	});
	if (registered === null) throw new Error("A fresh email should register");
	await models.users.setName(registered.id, name);
	return registered.id;
}

/** Deletes the user's account, which no model does yet, to test what a deleted account leaves. */
export function deleteAccount(userId: UserId): void {
	if (current === null) throw new Error("memoryDb should run first");
	current.prepare("DELETE FROM users WHERE id = ?").run(userId);
}

/** The candidate behind an application, as their account has them, for a test to check against. */
export async function candidateOf(applicationId: ApplicationId): Promise<User> {
	const application = await models.applications.byId(applicationId);
	if (application === null) throw new Error("the application should exist");
	const user = await models.users.byId(application.userId);
	if (user === null) throw new Error("the candidate should exist");
	return user;
}

/** Another candidate's application to a job that already exists, with no LinkedIn or GitHub. */
export async function applicant(jobId: JobId): Promise<ApplicationId> {
	const userId = await newCandidate(GALAL);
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

/** A company, Xhire, with a recruiter of its own as its admin, as onboarding sets one up: its id. */
async function newCompany(): Promise<OrgId> {
	const recruiter = await models.users.register({
		email: `${newUserId()}@xhire.net`,
		password: PASSWORD,
		type: "recruiter",
	});
	if (recruiter === null) throw new Error("A fresh email should register");
	return models.organizations.create({
		admin: recruiter.id,
		details: { name: "Xhire", website: null, size: "11-50" },
	});
}

/**
 * An application, made through the models as the app makes one: a candidate by this name (Galal
 * unless told), with this LinkedIn, and this GitHub or none, using Xhire in this language,
 * applying to a published senior backend job asking for React.
 */
export async function application({
	linkedin,
	github = null,
	locale = "ar",
	name = GALAL,
}: {
	linkedin: string | null;
	github?: string | null;
	locale?: Locale;
	name?: UserName;
}): Promise<ApplicationId> {
	/** The company, Xhire, set up by its recruiter, and the place, skill and assessment its job uses. */
	const orgId = await newCompany();
	const userId = await newCandidate(name);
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
