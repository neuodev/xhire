"use server";

import { orNull, route, safe, safeAsync, type UserId } from "@xhire/common";
import {
	type CandidateProfile,
	type ChosenLocation,
	type ChosenSkill,
	type Cv,
	chosenLocation,
	chosenSkill,
	JOB_CODE,
	models,
} from "@xhire/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireCandidate, requireCandidateAccount } from "@/auth/candidate";
import { saveIdentity, saveName, savePhone } from "@/auth/identity";
import {
	cvError,
	FIELD_SCHEMAS,
	type ProfileError,
	type ProfileErrors,
	ProfileSchema,
	type ProfileValues,
	toYears,
} from "@/components/candidates/schema";
import { bucket } from "@/server/bucket";

// The candidate's server actions. Every export of a "use server" file is a public endpoint the
// browser can call, so each re-checks the candidate, and nothing else is exported from here.

// The places matching what the candidate typed, best first: our list of Egypt's places.
export async function searchPlaces(query: string): Promise<ChosenLocation[]> {
	await requireCandidateAccount();
	const places = await models.locations.search(null, z.string().max(200).parse(query));
	return places.map(chosenLocation);
}

// The skills matching what the candidate typed, best first: our catalogue only. With nothing
// typed, the skills open jobs ask for most.
export async function searchCandidateSkills(query: string): Promise<ChosenSkill[]> {
	await requireCandidateAccount();
	const skills = await models.skills.search(null, z.string().max(200).parse(query));
	return skills.map(chosenSkill);
}

// What the onboarding form sends: its values as JSON, the CV, and the job to return to.
const OnboardingSchema = z.strictObject({
	values: z.string(),
	cv: z.instanceof(File),
	job: z.string(),
});

// Saves a new candidate's profile and first CV, then takes them back to the job they came from
// (or to the jobs to browse). Returns what is wrong when the form does not check out.
export async function onboard(data: FormData): Promise<ProfileErrors> {
	const { userId } = await requireCandidateAccount();
	const submission = OnboardingSchema.parse(Object.fromEntries(data));
	const json = safe(() => JSON.parse(submission.values));
	if (json.errored()) throw new Error("The onboarding form sent values that are not JSON");
	const values = parseProfile(json.unwrap());

	const locationId = await resolvePlace(values.location);
	if (locationId === null) return { location: "place" };
	const skillIds = await resolveSkills(values.skills);
	if (skillIds === null) return { skills: "skill" };
	const problem = await checkCv(submission.cv);
	if (problem !== null) return { cv: problem };
	// Last of the checks, since it saves the name and phone to Clerk when the phone is free.
	if ((await saveIdentity({ userId, ...identityOf(values) })) !== null) {
		return { phone: "phoneTaken" };
	}

	// Onboarding again with a CV they already have adds no copy, and is no error.
	const profile = toProfile(values, locationId);
	await storeCv(userId, submission.cv, async (cv) => {
		const saved = await models.candidates.onboard({ userId, profile, skillIds, cv });
		return saved.cv;
	});
	redirect(await nextPage(submission.job));
}

// Saves one field of the candidate's profile, as their profile page saves each on its own (see
// useAutosave): the name and phone to their Clerk account, the rest to ours. Returns what is
// wrong with the value, or null once it is saved.
export async function saveProfileField(
	field: unknown,
	value: unknown,
): Promise<ProfileError | null> {
	const { userId } = await requireCandidate();
	return saveField(userId, ProfileSchema.keyof().parse(field), value);
}

function saveField<K extends ProfileField>(userId: UserId, field: K, value: unknown) {
	const parsed = FIELD_SCHEMAS[field].safeParse(value);
	if (!parsed.success) throw new Error(`The profile page sent a ${field} it should have rejected`);
	return SAVERS[field](userId, parsed.data);
}

type ProfileField = keyof ProfileValues;

// Where each field of the profile is saved, given its value as ProfileSchema reads it. A save
// resolves to what is wrong (a place or skill not on our lists, a phone another account has), or
// null once saved.
const SAVERS: {
	[K in ProfileField]: (userId: UserId, value: ProfileValues[K]) => Promise<ProfileError | null>;
} = {
	firstName: (userId, firstName) => saveName(userId, { firstName }),
	lastName: (userId, lastName) => saveName(userId, { lastName }),
	phone: savePhone,
	location: async (userId, location) => {
		const locationId = await resolvePlace(location);
		if (locationId === null) return "place";
		return patch(userId, { locationId });
	},
	github: (userId, github) => patch(userId, { github: orNull(github) }),
	linkedin: (userId, linkedin) => patch(userId, { linkedin: orNull(linkedin) }),
	portfolio: (userId, portfolio) => patch(userId, { portfolio: orNull(portfolio) }),
	experience: (userId, experience) => patch(userId, { experienceYears: toYears(experience) }),
	skills: async (userId, entries) => {
		const skillIds = await resolveSkills(entries);
		if (skillIds === null) return "skill";
		await models.candidates.setSkills(userId, skillIds);
		return null;
	},
};

// Saves part of the profile to our database.
async function patch(userId: UserId, profile: Partial<CandidateProfile>): Promise<null> {
	await models.candidates.patch(userId, profile);
	return null;
}

// Adds a CV to the candidate's list, from their profile page. Returns what is wrong with the file
// (including that they already have it), or null once it is added.
export async function addCv(data: FormData): Promise<ProfileError | null> {
	const { userId } = await requireCandidate();
	const cv = z.instanceof(File).parse(data.get("cv"));
	const problem = await checkCv(cv);
	if (problem !== null) return problem;

	const added = await storeCv(userId, cv, ({ key, ...file }) =>
		models.cvs.add({ userId, key, file }),
	);
	if (added === null) return "cvDuplicate";
	revalidatePath(route("cProfile"));
	return null;
}

// Removes one of the candidate's CVs, and its file, unless it is their last.
export async function removeCv(id: string): Promise<void> {
	const { userId } = await requireCandidate();
	const removed = await models.cvs.remove(userId, z.uuid().parse(id));
	if (removed === null) return;
	await bucket().delete(removed.key);
	revalidatePath(route("cProfile"));
}

// The profile's values as the form sent them, which the form checks before sending.
function parseProfile(form: unknown): ProfileValues {
	const parsed = ProfileSchema.safeParse(form);
	if (!parsed.success) throw new Error("The profile form sent values it should have rejected");
	return parsed.data;
}

// What of the profile goes to the candidate's Clerk account.
function identityOf({ firstName, lastName, phone }: ProfileValues) {
	return { firstName, lastName, phone };
}

// What of the profile goes to our database.
function toProfile(values: ProfileValues, locationId: string): CandidateProfile {
	return {
		locationId,
		github: orNull(values.github),
		linkedin: orNull(values.linkedin),
		portfolio: orNull(values.portfolio),
		experienceYears: toYears(values.experience),
	};
}

// The listed place the address field names: the one picked from its suggestions, else the one
// with exactly the typed name. Null when neither is one of ours: a candidate cannot add places.
async function resolvePlace(location: ProfileValues["location"]): Promise<string | null> {
	const place = await findPlace(location);
	if (place === null) return null;
	return place.id;
}

function findPlace(location: ProfileValues["location"]) {
	if (location.picked !== null) return models.locations.get(null, location.picked.id);
	return models.locations.find(null, location.text);
}

// The catalogue skills the skills field names, in its order: a picked one by its id, typed
// text by the skill it names exactly (see Skills.find), so "golang" typed and entered is Go.
// Null when any typed text names none of ours, or several: a candidate cannot add skills. A
// picked id outside our catalogue is dropped when saving (see Candidates.update).
async function resolveSkills(entries: ProfileValues["skills"]): Promise<string[] | null> {
	const ids = await Promise.all(entries.map(resolveSkill));
	if (ids.some((id) => id === null)) return null;
	return ids.filter((id) => id !== null);
}

async function resolveSkill(entry: ProfileValues["skills"][number]): Promise<string | null> {
	if (!("typed" in entry)) return entry.id;
	const skill = await models.skills.find(null, entry.typed);
	if (skill === null) return null;
	return skill.id;
}

// What is wrong with the CV: not a PDF (by its type and its first bytes), or over 5 MB.
async function checkCv(cv: File): Promise<ProfileError | null> {
	const problem = cvError(cv);
	if (problem !== null) return problem;
	const head = new TextDecoder().decode(await cv.slice(0, 5).arrayBuffer());
	if (head !== "%PDF-") return "cvType";
	return null;
}

type StoredCv = { key: string; name: string; size: number; sha256: string };

// Stores the CV in the bucket under cvs/<user id>/, hashed, then saves its row with `save`,
// which returns null when the candidate already has the file. The stored copy goes again when
// the row is not saved, failing or a duplicate, so no file is left that nothing points to. Each
// upload gets its own key, never the hash: deleting a duplicate's copy must not touch the file
// it duplicates.
async function storeCv(
	userId: UserId,
	cv: File,
	save: (stored: StoredCv) => Promise<Cv | null>,
): Promise<Cv | null> {
	const bytes = await cv.arrayBuffer();
	const key = `cvs/${userId}/${crypto.randomUUID()}.pdf`;
	await bucket().put(key, bytes, { httpMetadata: { contentType: "application/pdf" } });

	const saved = await safeAsync(async () =>
		save({ key, name: cv.name, size: cv.size, sha256: await sha256(bytes) }),
	);
	if (saved.errored()) {
		await bucket().delete(key);
		throw saved.error();
	}
	const added = saved.unwrap();
	if (added === null) await bucket().delete(key);
	return added;
}

// A file's SHA-256, in lower-case hex.
async function sha256(bytes: ArrayBuffer): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
	return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The job the candidate was applying to when they signed up, if it is still published; else
// the jobs to browse.
async function nextPage(code: string): Promise<string> {
	if (!JOB_CODE.test(code)) return route("cJobs");
	const job = await models.jobs.getPublished(code);
	if (job === null) return route("cJobs");
	return route("posting", { code });
}
