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
	newUserId,
	type OrgId,
	type SkillId,
	type UserId,
} from "@xhire/common";
import { local, models, setDb } from "@xhire/db/node";
import type { SignUpType, UserName } from "@xhire/db/schemas";

/** The schema D1 runs, as numbered SQL files. */
const MIGRATIONS = new URL("../../packages/db/migrations/", import.meta.url);

/** What a test candidate asks to be paid, in EGP a month. */
const SALARY = { salaryMin: 20_000, salaryMax: 30_000 };

/** A test candidate's years of experience. */
const EXPERIENCE_YEARS = 5;

/** A test CV's size, in bytes. */
const CV_BYTES = 1000;

/** How long a SHA-256 is in hex. */
const SHA256_LENGTH = 64;

/** The password hash every test account signs up with; nothing checks it. */
const PASSWORD = "pbkdf2$100000$c2FsdA$aGFzaA";

/** The name a test's candidate goes by, unless the test gives another. */
const GALAL_AHMED: UserName = { firstName: "Galal", lastName: "Ahmed" };

/** The database memoryDb made last, for what no model does (deleteAccount). */
let current: DatabaseSync | null = null;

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
	current = sqlite;
	const database = local(sqlite);
	setDb(() => database);
}

/** Deletes the user's account, which no model does yet, to test what a deleted account leaves. */
export function deleteAccount(userId: UserId): void {
	if (current === null) throw new Error("memoryDb should run first");
	current.prepare("DELETE FROM users WHERE id = ?").run(userId);
}

/**
 * An account of this type, as sign-up makes one, with an email of its own and this name: its id
 * and email.
 *   newAccount("candidate", { firstName: "Omar", lastName: null }) → "3f9a…", <id>@xhire.net
 */
async function newAccount(
	type: SignUpType,
	name: UserName,
): Promise<{ userId: UserId; email: string }> {
	const registered = await models.users.register({
		email: `${newUserId()}@xhire.net`,
		password: PASSWORD,
		type,
	});
	if (registered === null) throw new Error("A fresh email should register");
	await models.users.setName(registered.id, name);
	return { userId: registered.id, email: registered.email };
}

/** A recruiter's account, Galal Ahmed's, of no company yet: their id. */
export async function newRecruiter(): Promise<UserId> {
	const account = await newAccount("recruiter", GALAL_AHMED);
	return account.userId;
}

/**
 * A company, Acme unless named, with `admin` as its first admin, as onboarding sets one up, and
 * let in from the waitlist unless `waiting`.
 */
export async function newCompany(
	admin: UserId,
	{ name = "Acme", waiting = false }: { name?: string; waiting?: boolean } = {},
): Promise<OrgId> {
	const id = await models.organizations.create({
		admin,
		details: { name, website: null, size: "11-50" },
	});
	await models.organizations.setEarlyAccess({ id, on: !waiting });
	return id;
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

/** A company and one of its recruiters. */
type Company = { orgId: OrgId; recruiter: UserId };

/**
 * A new job, a draft by a recruiter of the company: a new company, set up by a new recruiter,
 * unless one is given.
 */
export async function newJob(company?: Company): Promise<{ orgId: OrgId; jobId: JobId }> {
	if (company !== undefined) return draftIn(company);
	const recruiter = await newRecruiter();
	return draftIn({ orgId: await newCompany(recruiter), recruiter });
}

/** A draft job of the company, by its recruiter. */
async function draftIn({ orgId, recruiter }: Company): Promise<{ orgId: OrgId; jobId: JobId }> {
	const job = await models.jobs.create(orgId, recruiter);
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
 * A candidate's application to the job: someone new, Galal Ahmed unless named, signed up with an
 * email of their own, onboarded with a CV, living in Maadi with 5 years of experience, React and
 * a phone, asking for 20,000 to 30,000 EGP a month.
 */
export async function applicant(
	jobId: JobId,
	name: UserName = GALAL_AHMED,
): Promise<{ id: ApplicationId; userId: UserId; email: string }> {
	const { userId, email } = await newAccount("candidate", name);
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
	return { id: applied.id, userId, email };
}

/**
 * Moves the application on to its screening, its invitation on its way, as the workflow saves it
 * while it writes the interview's plan: screening, inviting, since now.
 */
export async function inviting(applicationId: ApplicationId): Promise<void> {
	await models.applications.saveProgress(applicationId, { stage: "screening", state: "inviting" });
}
