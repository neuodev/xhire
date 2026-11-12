import { type Locale, westernDigits } from "@xhire/common";
import {
	buildHttpsUrlSchema,
	type Candidate,
	type ChosenLocation,
	ChosenLocationSchema,
	type ChosenSkill,
	ChosenSkillSchema,
	CV_MAX_BYTES,
	CV_TYPE,
	GITHUB_USERNAME,
	LINKEDIN_USERNAME,
	locationLabel,
	MAX_CANDIDATE_SKILLS,
	MAX_EXPERIENCE_YEARS,
	normalizeGithubUsername,
	normalizeLinkedinUsername,
	normalizePhone,
	normalizeUrl,
	PHONE,
} from "@xhire/db/schemas";
import { z } from "zod";

import type { Identity } from "@/auth/identity";

/** What can be wrong with a field, as the key of its message (profile.errors.*). */
export const PROFILE_ERRORS = [
	"required",
	"tooLong",
	"phone",
	"place",
	"github",
	"linkedin",
	"url",
	"portfolio",
	"years",
	"skill",
	"tooManySkills",
	"cvType",
	"cvSize",
	/** A PDF that needs a password to open, which screening cannot read. */
	"cvLocked",
	/** A PDF too broken to open. */
	"cvBroken",
	"cvDuplicate",
	/** Saving a field failed outright: the network, or the server (see useAutosave). */
	"saveFailed",
] as const;

export type ProfileError = (typeof PROFILE_ERRORS)[number];

/** A schema's message for this error: { message: "required" }. */
const buildError = (key: ProfileError) => ({ message: key });

/** An optional text field: empty, or what `check` accepts once `normalize` has read it. */
function buildOptionalField(
	normalize: (typed: string) => string,
	check: z.ZodType<string, string>,
) {
	return z
		.string()
		.transform(normalize)
		.pipe(z.union([z.literal(""), check]));
}

/**
 * Years of experience as typed: whole years from 0 to MAX_EXPERIENCE_YEARS, in Western or
 * Arabic digits, kept as text like every field of the form (the server reads the number with
 * readYears). "4" and "٤" give "4", " 04 " gives "04" (4 years), "0" is someone just starting
 * out. Empty is "required"; "3.5", "three" and "51" are "years".
 */
const ExperienceSchema = z
	.string()
	.transform((typed) => westernDigits(typed).trim())
	.pipe(
		z
			.string()
			.min(1, buildError("required"))
			.regex(/^\d+$/, buildError("years"))
			.refine((digits) => readYears(digits) <= MAX_EXPERIENCE_YEARS, buildError("years")),
	);

/** The years a validated experience field holds: "04" is 4. */
export function readYears(digits: string): number {
	return Number(digits);
}

/** GitHub and LinkedIn have their own fields: "galal.github.io" passes, "github.com/galal" doesn't. */
const PROFILE_LINK = /^https:\/\/([^/]+\.)?(github|linkedin)\.com(\/|$)/i;

/**
 * A skill as the skills field holds it: one picked from the suggestions, or text typed in,
 * which saving matches to our catalogue (see updateProfile).
 */
const SkillEntrySchema = z.union([ChosenSkillSchema, z.strictObject({ typed: z.string().min(1) })]);

/** A name as Clerk keeps it: trimmed, and no longer than its limit. */
const NameSchema = z.string().trim().min(1, buildError("required")).max(100, buildError("tooLong"));

/**
 * A candidate's profile as its form holds it, made at onboarding and edited on their profile
 * page. Their name is saved to their Clerk account, the rest to our database (see
 * auth/identity.ts). Validating normalizes the values as they are stored: a phone in E.164,
 * GitHub and LinkedIn as usernames, the portfolio as an https URL.
 */
export const ProfileSchema = z.strictObject({
	firstName: NameSchema,
	lastName: NameSchema,
	phone: z
		.string()
		.transform(normalizePhone)
		.pipe(z.string().min(1, buildError("required")).regex(PHONE, buildError("phone"))),
	/** The place as typed, and the one picked from the suggestions, if one was. */
	location: z
		.strictObject({ text: z.string(), picked: ChosenLocationSchema.nullable() })
		.refine((place) => place.picked !== null || place.text.trim() !== "", buildError("required")),
	/** Required, as screening reads it: "@galal-ali" and its profile's link both give "galal-ali". */
	github: z
		.string()
		.transform(normalizeGithubUsername)
		.pipe(z.string().min(1, buildError("required")).regex(GITHUB_USERNAME, buildError("github"))),
	/** Required, as screening reads it too: its profile's link gives the username. */
	linkedin: z
		.string()
		.transform(normalizeLinkedinUsername)
		.pipe(
			z.string().min(1, buildError("required")).regex(LINKEDIN_USERNAME, buildError("linkedin")),
		),
	portfolio: buildOptionalField(
		normalizeUrl,
		buildHttpsUrlSchema(buildError("url")).refine(
			(url) => !PROFILE_LINK.test(url),
			buildError("portfolio"),
		),
	),
	experience: ExperienceSchema,
	/** Strongest first: at least one, at most MAX_CANDIDATE_SKILLS. */
	skills: z
		.array(SkillEntrySchema)
		.min(1, buildError("required"))
		.max(MAX_CANDIDATE_SKILLS, buildError("tooManySkills")),
});

/** The form as it holds the profile: all text, with the ids of the place and skills it was given. */
export type ProfileForm = z.output<typeof ProfileSchema>;
export type ProfileValues = z.output<typeof ProfileSchema>;

/** Onboarding's first step: who they are and where they live. Its own form, and its own save. */
export const AboutStepSchema = ProfileSchema.pick({
	firstName: true,
	lastName: true,
	phone: true,
	location: true,
});

/** Onboarding's second step: their years of experience and their skills. */
export const ExperienceStepSchema = ProfileSchema.pick({ experience: true, skills: true });

/** Onboarding's third step: their work online. */
export const LinksStepSchema = ProfileSchema.pick({
	github: true,
	linkedin: true,
	portfolio: true,
});

/** What each step's form holds. */
export type AboutStepValues = z.output<typeof AboutStepSchema>;
export type ExperienceStepValues = z.output<typeof ExperienceStepSchema>;
export type LinksStepValues = z.output<typeof LinksStepSchema>;

/** Onboarding's steps, in order; the last is the first CV, which finishes it. */
export const ONBOARDING_STEPS = ["about", "experience", "links", "cv"] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/**
 * The step to carry on from, by what is saved so far, so a refresh or a return loses nothing:
 *   no row, or no phone             → about
 *   no years, or no skills          → experience
 *   no GitHub, or no LinkedIn       → links
 *   all of those                    → cv
 */
export function findOnboardingStep({
	candidate,
	skills,
}: {
	candidate: Candidate | null;
	skills: readonly ChosenSkill[];
}): OnboardingStep {
	if (candidate === null || candidate.phone === null) return "about";
	if (candidate.experienceYears === null || skills.length === 0) return "experience";
	if (candidate.github === null || candidate.linkedin === null) return "links";
	return "cv";
}

/**
 * Each field's part of ProfileSchema on its own, for a field that checks and saves itself (see
 * useAutosave and saveProfileField). Typed per field, so FIELD_SCHEMAS.phone reads a phone and
 * FIELD_SCHEMAS.skills a list of skills, where ProfileSchema.shape[field] would mix them.
 */
export const FIELD_SCHEMAS: {
	[K in keyof ProfileForm]: z.ZodType<ProfileValues[K]>;
} = ProfileSchema.shape;

/**
 * A new candidate's profile: blank, but for the name their Clerk account may already hold
 * (Clerk's sign-up can ask for it).
 */
export function buildNewProfileForm(identity: Identity): ProfileForm {
	return {
		...readNameFields(identity),
		phone: "",
		location: { text: "", picked: null },
		github: "",
		linkedin: "",
		portfolio: "",
		experience: "",
		skills: [],
	};
}

/**
 * A saved profile as its form shows it, with its place in the candidate's language. What is
 * missing shows empty, to fill in: the experience of a candidate who onboarded before we asked
 * for it, the phone of one whose phone migration 0009 dropped, or a name their Clerk account
 * lacks.
 */
export function buildProfileForm({
	identity,
	candidate,
	place,
	skills,
	locale,
}: {
	identity: Identity;
	candidate: Candidate;
	place: ChosenLocation;
	skills: ChosenSkill[];
	locale: Locale;
}): ProfileForm {
	return {
		...readNameFields(identity),
		phone: formatLocalPhone(candidate.phone),
		location: { text: locationLabel(place, locale), picked: place },
		github: formatText(candidate.github),
		linkedin: formatText(candidate.linkedin),
		portfolio: formatText(candidate.portfolio),
		experience: formatYears(candidate.experienceYears),
		skills,
	};
}

/** Saved years as their field shows them: 4 reads "4", and none yet reads empty. */
function formatYears(years: number | null): string {
	if (years === null) return "";
	return String(years);
}

/** The name fields, from the candidate's Clerk account. */
function readNameFields(identity: Identity): Pick<ProfileForm, "firstName" | "lastName"> {
	return { firstName: formatText(identity.firstName), lastName: formatText(identity.lastName) };
}

/**
 * A saved phone as its field takes it, written locally: +201001234567 becomes 01001234567, a
 * number outside Egypt stays as saved (+971501234567), and none reads empty.
 */
function formatLocalPhone(phone: string | null): string {
	if (phone === null) return "";
	if (!phone.startsWith("+20")) return phone;
	return `0${phone.slice(3)}`;
}

/** A saved value as its field shows it: none reads empty. */
function formatText(value: string | null): string {
	if (value === null) return "";
	return value;
}

/**
 * What is wrong with a CV file, or null when it is a PDF of up to 5 MB. Its content is checked
 * again on the server, where the file is read.
 */
export function findCvError(file: { type: string; size: number }): ProfileError | null {
	if (file.type !== CV_TYPE) return "cvType";
	if (file.size > CV_MAX_BYTES) return "cvSize";
	return null;
}

/** Each field's problem after a submission that failed: the form's fields, and the CV. */
export type ProfileErrors = Partial<Record<keyof ProfileForm | "cv", ProfileError>>;
