import { type Locale, westernDigits } from "@xhire/common";
import {
	type Candidate,
	type ChosenLocation,
	ChosenLocationSchema,
	type ChosenSkill,
	ChosenSkillSchema,
	CV_MAX_BYTES,
	CV_TYPE,
	GITHUB_USERNAME,
	httpsUrl,
	LINKEDIN_USERNAME,
	locationLabel,
	MAX_CANDIDATE_SKILLS,
	MAX_EXPERIENCE_YEARS,
	PHONE,
	toGithubUsername,
	toLinkedinUsername,
	toPhone,
	toUrl,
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

const error = (key: ProfileError) => ({ message: key });

/** An optional text field: empty, or what `check` accepts once `normalize` has read it. */
function optional(normalize: (typed: string) => string, check: z.ZodType<string, string>) {
	return z
		.string()
		.transform(normalize)
		.pipe(z.union([z.literal(""), check]));
}

/**
 * Years of experience as typed: whole years from 0 to MAX_EXPERIENCE_YEARS, in Western or
 * Arabic digits, kept as text like every field of the form (the server reads the number with
 * toYears). "4" and "٤" give "4", " 04 " gives "04" (4 years), "0" is someone just starting
 * out. Empty is "required"; "3.5", "three" and "51" are "years".
 */
const ExperienceSchema = z
	.string()
	.transform((typed) => westernDigits(typed).trim())
	.pipe(
		z
			.string()
			.min(1, error("required"))
			.regex(/^\d+$/, error("years"))
			.refine((digits) => toYears(digits) <= MAX_EXPERIENCE_YEARS, error("years")),
	);

/** The years a validated experience field holds: "04" is 4. */
export function toYears(digits: string): number {
	return Number(digits);
}

/** GitHub and LinkedIn have their own fields: "sara.github.io" passes, "github.com/sara" doesn't. */
const PROFILE_LINK = /^https:\/\/([^/]+\.)?(github|linkedin)\.com(\/|$)/i;

/**
 * A skill as the skills field holds it: one picked from the suggestions, or text typed in,
 * which saving matches to our catalogue (see updateProfile).
 */
const SkillEntrySchema = z.union([ChosenSkillSchema, z.strictObject({ typed: z.string().min(1) })]);

/** A name as Clerk keeps it: trimmed, and no longer than its limit. */
const NameSchema = z.string().trim().min(1, error("required")).max(100, error("tooLong"));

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
		.transform(toPhone)
		.pipe(z.string().min(1, error("required")).regex(PHONE, error("phone"))),
	/** The place as typed, and the one picked from the suggestions, if one was. */
	location: z
		.strictObject({ text: z.string(), picked: ChosenLocationSchema.nullable() })
		.refine((place) => place.picked !== null || place.text.trim() !== "", error("required")),
	github: optional(toGithubUsername, z.string().regex(GITHUB_USERNAME, error("github"))),
	linkedin: optional(toLinkedinUsername, z.string().regex(LINKEDIN_USERNAME, error("linkedin"))),
	portfolio: optional(
		toUrl,
		httpsUrl(error("url")).refine((url) => !PROFILE_LINK.test(url), error("portfolio")),
	),
	experience: ExperienceSchema,
	/** Strongest first: at least one, at most MAX_CANDIDATE_SKILLS. */
	skills: z
		.array(SkillEntrySchema)
		.min(1, error("required"))
		.max(MAX_CANDIDATE_SKILLS, error("tooManySkills")),
});

/** The form as it holds the profile: all text, with the ids of the place and skills it was given. */
export type ProfileForm = z.output<typeof ProfileSchema>;
export type ProfileValues = z.output<typeof ProfileSchema>;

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
export function toNewProfileForm(identity: Identity): ProfileForm {
	return {
		...nameFields(identity),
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
export function toProfileForm({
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
		...nameFields(identity),
		phone: toLocalPhone(candidate.phone),
		location: { text: locationLabel(place, locale), picked: place },
		github: toText(candidate.github),
		linkedin: toText(candidate.linkedin),
		portfolio: toText(candidate.portfolio),
		experience: toYearsText(candidate.experienceYears),
		skills,
	};
}

/** Saved years as their field shows them: 4 reads "4", and none yet reads empty. */
function toYearsText(years: number | null): string {
	if (years === null) return "";
	return String(years);
}

/** The name fields, from the candidate's Clerk account. */
function nameFields(identity: Identity): Pick<ProfileForm, "firstName" | "lastName"> {
	return { firstName: toText(identity.firstName), lastName: toText(identity.lastName) };
}

/**
 * A saved phone as its field takes it, written locally: +201001234567 becomes 01001234567, a
 * number outside Egypt stays as saved (+971501234567), and none reads empty.
 */
function toLocalPhone(phone: string | null): string {
	if (phone === null) return "";
	if (!phone.startsWith("+20")) return phone;
	return `0${phone.slice(3)}`;
}

function toText(value: string | null): string {
	if (value === null) return "";
	return value;
}

/**
 * What is wrong with a CV file, or null when it is a PDF of up to 5 MB. Its content is checked
 * again on the server, where the file is read.
 */
export function cvError(file: { type: string; size: number }): ProfileError | null {
	if (file.type !== CV_TYPE) return "cvType";
	if (file.size > CV_MAX_BYTES) return "cvSize";
	return null;
}

/** Each field's problem after a submission that failed: the form's fields, and the CV. */
export type ProfileErrors = Partial<Record<keyof ProfileForm | "cv", ProfileError>>;
