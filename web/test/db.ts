/**
 * web's tests' database: D1 played by SQLite in memory, built from the very migrations D1 runs,
 * and the rows they start from, made through the models as the app makes them. Code under test
 * imports the models from `@xhire/db/worker`, which plugs in the Worker's `DB` binding; a test
 * fakes `cloudflare:workers` (a runtime module, not ours) and plugs this database in instead,
 * through `@xhire/db/node`'s setDb, which sets the same models' database:
 *
 *   vi.mock("cloudflare:workers", () => ({ env: {} }));
 *   beforeAll(() => { memoryDb(); });
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
	type ApplicationId,
	type JobId,
	type LocationId,
	newAssessmentId,
	type OrgId,
	OrgIdSchema,
	type SkillId,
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

/** What a test candidate asks to be paid, in EGP a month. */
const SALARY = { salaryMin: 20_000, salaryMax: 30_000 };

/** A test candidate's years of experience. */
const EXPERIENCE_YEARS = 5;

/** A test CV's size, in bytes. */
const CV_BYTES = 1000;

/** How long a SHA-256 is in hex. */
const SHA256_LENGTH = 64;

/**
 * A fresh database in memory, every migration run on it in order (0001_init.sql,
 * 0002_egypt.sql, …), plugged in for the models.
 */
export function memoryDb(): void {
	const sqlite = new DatabaseSync(":memory:");
	readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql"))
		.sort()
		.forEach((file) => {
			sqlite.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
		});
	const database = local(sqlite);
	setDb(() => database);
}

/** A Clerk id with this prefix: org_2Z8sQ8…, fresh every call. */
function clerkId(prefix: string): string {
	const bytes = crypto.getRandomValues(new Uint8Array(CLERK_ID_LENGTH));
	return prefix + Array.from(bytes, (byte) => BASE62.charAt(byte % BASE62.length)).join("");
}

/** A new organization's id, so every test works in its own. */
export function newOrgId(): OrgId {
	return OrgIdSchema.parse(clerkId("org_"));
}

/** A new person's id. */
export function newUserId(): UserId {
	return UserIdSchema.parse(clerkId("user_"));
}

/** Maadi, where every test candidate lives, seeded by the migrations. */
async function maadi(): Promise<LocationId> {
	const found = await models.locations.find(null, "Maadi");
	if (found === null) throw new Error("Maadi should be seeded");
	return found.id;
}

/** Cairo, the governorate Maadi is in, as the applicants' places filter names it. */
export async function cairo(): Promise<LocationId> {
	const found = await models.locations.find(null, "Cairo");
	if (found === null) throw new Error("Cairo should be seeded");
	return found.id;
}

/** React, the skill every test candidate has, seeded by the migrations. */
async function react(): Promise<SkillId> {
	const found = await models.skills.find(null, "React");
	if (found === null) throw new Error("React should be seeded");
	return found.id;
}

/** A new job: a draft of a new organization's, by a recruiter of its own. */
export async function newJob(): Promise<{ orgId: OrgId; jobId: JobId }> {
	const orgId = newOrgId();
	const job = await models.jobs.create(orgId, newUserId());
	return { orgId, jobId: job.id };
}

/**
 * A curated backend assessment, "API rate limiter", with one check, set on the organization's
 * job, as a recruiter chooses it for their draft.
 */
export async function assessing({ orgId, jobId }: { orgId: OrgId; jobId: JobId }): Promise<void> {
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
	await models.jobs.update(orgId, jobId, { assessmentId: id });
}

/**
 * A candidate's application to the job: someone new, onboarded with a CV, living in Maadi with
 * 5 years of experience, React and a phone, asking for 20,000 to 30,000 EGP a month.
 */
export async function applicant(jobId: JobId): Promise<{ id: ApplicationId; userId: UserId }> {
	const userId = newUserId();
	const onboarded = await models.candidates.onboard({
		userId,
		profile: {
			phone: "+201001234567",
			locationId: await maadi(),
			github: null,
			linkedin: "galal-ahmed",
			portfolio: null,
			experienceYears: EXPERIENCE_YEARS,
		},
		locale: "ar",
		skillIds: [await react()],
		cv: {
			key: `cvs/${userId}/cv.pdf`,
			name: "Galal.pdf",
			size: CV_BYTES,
			sha256: "a".repeat(SHA256_LENGTH),
		},
	});
	if (onboarded.cv === null) throw new Error("onboarding should add the CV");
	const applied = await models.applications.apply({
		userId,
		jobId,
		cvId: onboarded.cv.id,
		salary: SALARY,
	});
	return { id: applied.id, userId };
}

/**
 * Moves the application on to its screening, its invitation on its way, as the workflow saves it
 * while it writes the interview's plan: screening, inviting, since now.
 */
export async function inviting(applicationId: ApplicationId): Promise<void> {
	await models.applications.saveProgress(applicationId, { stage: "screening", state: "inviting" });
}
