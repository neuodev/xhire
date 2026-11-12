"use server";

import {
	CvIdSchema,
	type LocationId,
	orNull,
	route,
	type SkillId,
	type UserId,
} from "@xhire/common";
import {
	type CandidateProfile,
	type ChosenLocation,
	type ChosenSkill,
	chosenLocation,
	chosenSkill,
	JOB_CODE,
	models,
	type UserName,
} from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { readCandidateAccount, requireCandidate, requireCandidateAccount } from "@/auth/candidate";
import {
	AboutStepSchema,
	type AboutStepValues,
	ExperienceStepSchema,
	type ExperienceStepValues,
	FIELD_SCHEMAS,
	LinksStepSchema,
	type LinksStepValues,
	type ProfileError,
	type ProfileErrors,
	ProfileSchema,
	type ProfileValues,
	readYears,
} from "@/components/candidates/schema";
import { toLocale } from "@/i18n/config";
import { checkCv, storeCv } from "@/server/uploads";

/**
 * The candidate's server actions. Every export of a "use server" file is a public endpoint the
 * browser can call, so each re-checks the candidate, and nothing else is exported from here. The two
 * searches behind the jobs' filters are open to signed-out visitors too, as the jobs are: they read
 * only our own lists of places and skills.
 */

/** The places matching what the candidate typed, best first: our list of Egypt's places. */
export async function searchPlaces(query: string): Promise<ChosenLocation[]> {
	await readCandidateAccount();
	const places = await models.locations.search(null, z.string().max(200).parse(query));
	return places.map(chosenLocation);
}

/**
 * The skills matching what the candidate typed, best first: our catalogue only. With nothing
 * typed, the skills open jobs ask for most.
 */
export async function searchCandidateSkills(query: string): Promise<ChosenSkill[]> {
	await readCandidateAccount();
	const skills = await models.skills.search(null, z.string().max(200).parse(query));
	return skills.map(chosenSkill);
}

/**
 * Onboarding's first step: their name, then their phone, where they live and the language they
 * use, which makes their candidate row. Sent again after going back, it changes only those.
 * Returns what is wrong; nothing once it is saved.
 */
export async function saveAboutStep(form: AboutStepValues): Promise<ProfileErrors> {
	const { userId } = await requireCandidateAccount();
	const values = AboutStepSchema.parse(form);
	const locationId = await resolvePlace(values.location);
	if (locationId === null) return { location: "place" };
	await models.users.setName(userId, { firstName: values.firstName, lastName: values.lastName });
	await models.candidates.patch(userId, { phone: values.phone, locationId });
	await models.candidates.setLocale(userId, toLocale(await getLocale()));
	return {};
}

/** Onboarding's second step: their years of experience and their skills. */
export async function saveExperienceStep(form: ExperienceStepValues): Promise<ProfileErrors> {
	const { userId } = await requireCandidateAccount();
	const values = ExperienceStepSchema.parse(form);
	const skillIds = await resolveSkills(values.skills);
	if (skillIds === null) return { skills: "skill" };
	await models.candidates.patch(userId, { experienceYears: readYears(values.experience) });
	await models.candidates.setSkills(userId, skillIds);
	return {};
}

/** Onboarding's third step: their work online. */
export async function saveLinksStep(form: LinksStepValues): Promise<ProfileErrors> {
	const { userId } = await requireCandidateAccount();
	const values = LinksStepSchema.parse(form);
	await models.candidates.patch(userId, {
		github: values.github,
		linkedin: values.linkedin,
		portfolio: orNull(values.portfolio),
	});
	return {};
}

/** What onboarding's last step sends: the CV, and the job to return to. */
const CvStepSchema = z.strictObject({ cv: z.instanceof(File), job: z.string() });

/**
 * Onboarding's last step: their first CV, which finishes it. Returns what is wrong with the file, or
 * where they go next: the job they came from, or the jobs to browse.
 */
export async function saveCvStep(
	data: FormData,
): Promise<{ problem: ProfileError } | { destination: string }> {
	const { userId } = await requireCandidateAccount();
	const submission = CvStepSchema.parse(Object.fromEntries(data));
	const problem = await checkCv(submission.cv);
	if (problem !== null) return { problem };
	await storeCv(userId, submission.cv, ({ key, ...file }) => models.cvs.add({ userId, key, file }));
	return { destination: await findNextPage(submission.job) };
}

/**
 * Saves one field of the candidate's profile, as their profile page saves each on its own (see
 * useAutosave): the name to their user, the rest to their candidate row. Returns what is
 * wrong with the value, or null once it is saved.
 */
export async function saveProfileField(
	field: unknown,
	value: unknown,
): Promise<ProfileError | null> {
	const { userId } = await requireCandidate();
	return saveField(userId, ProfileSchema.keyof().parse(field), value);
}

/** Checks one field's value by its part of ProfileSchema, and saves it where SAVERS says. */
function saveField<K extends ProfileField>(userId: UserId, field: K, value: unknown) {
	const parsed = FIELD_SCHEMAS[field].safeParse(value);
	if (!parsed.success) throw new Error(`The profile page sent a ${field} it should have rejected`);
	return SAVERS[field](userId, parsed.data);
}

type ProfileField = keyof ProfileValues;

/**
 * Where each field of the profile is saved, given its value as ProfileSchema reads it. A save
 * resolves to what is wrong (a place or skill not on our lists), or null once saved.
 */
const SAVERS: {
	[K in ProfileField]: (userId: UserId, value: ProfileValues[K]) => Promise<ProfileError | null>;
} = {
	firstName: (userId, firstName) => saveName(userId, { firstName }),
	lastName: (userId, lastName) => saveName(userId, { lastName }),
	phone: (userId, phone) => patchProfile(userId, { phone }),
	location: async (userId, location) => {
		const locationId = await resolvePlace(location);
		if (locationId === null) return "place";
		return patchProfile(userId, { locationId });
	},
	github: (userId, github) => patchProfile(userId, { github }),
	linkedin: (userId, linkedin) => patchProfile(userId, { linkedin }),
	portfolio: (userId, portfolio) => patchProfile(userId, { portfolio: orNull(portfolio) }),
	experience: (userId, experience) =>
		patchProfile(userId, { experienceYears: readYears(experience) }),
	skills: async (userId, entries) => {
		const skillIds = await resolveSkills(entries);
		if (skillIds === null) return "skill";
		await models.candidates.setSkills(userId, skillIds);
		return null;
	},
};

/** Saves part of the profile to our database. */
async function patchProfile(userId: UserId, profile: Partial<CandidateProfile>): Promise<null> {
	await models.candidates.patch(userId, profile);
	return null;
}

/** Saves one part of the candidate's name; nothing can be wrong with it once parsed. */
async function saveName(userId: UserId, name: Partial<UserName>): Promise<null> {
	await models.users.setName(userId, name);
	return null;
}

/**
 * Adds a CV to the candidate's list, from their profile page. Returns what is wrong with the file
 * (including that they already have it), or null once it is added.
 */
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

/**
 * Takes one of the candidate's CVs off their list, unless it is their last. Its file stays, for
 * any application that sent it (see Cvs.remove).
 */
export async function removeCv(id: string): Promise<void> {
	const { userId } = await requireCandidate();
	const removed = await models.cvs.remove(userId, CvIdSchema.parse(id));
	if (removed === null) return;
	revalidatePath(route("cProfile"));
}

/**
 * The listed place the address field names: the one picked from its suggestions, else the one
 * with exactly the typed name. Null when neither is one of ours: a candidate cannot add places.
 */
async function resolvePlace(location: ProfileValues["location"]): Promise<LocationId | null> {
	const place = await findPlace(location);
	if (place === null) return null;
	return place.id;
}

/** The place the field names: picked by its id, or typed by its exact name. */
function findPlace(location: ProfileValues["location"]) {
	if (location.picked !== null) return models.locations.get(null, location.picked.id);
	return models.locations.find(null, location.text);
}

/**
 * The catalogue skills the skills field names, in its order: a picked one by its id, typed
 * text by the skill it names exactly (see Skills.find), so "golang" typed and entered is Go.
 * Null when any typed text names none of ours, or several: a candidate cannot add skills. A
 * picked id outside our catalogue is dropped when saving (see Candidates.update).
 */
async function resolveSkills(entries: ProfileValues["skills"]): Promise<SkillId[] | null> {
	const ids = await Promise.all(entries.map(resolveSkill));
	if (ids.some((id) => id === null)) return null;
	return ids.filter((id) => id !== null);
}

/** One entry's skill id: a picked one's own, or the skill typed text names; null for none. */
async function resolveSkill(entry: ProfileValues["skills"][number]): Promise<SkillId | null> {
	if (!("typed" in entry)) return entry.id;
	const skill = await models.skills.find(null, entry.typed);
	if (skill === null) return null;
	return skill.id;
}

/**
 * The job the candidate was applying to when they signed up, if it is still published; else
 * the jobs to browse.
 */
async function findNextPage(code: string): Promise<string> {
	if (!JOB_CODE.test(code)) return route("cJobs");
	const job = await models.jobs.readPublishedJob(code);
	if (job === null) return route("cJobs");
	return route("cJob", { code });
}
