import type { Locale } from "@xhire/common";
import {
	type Candidate,
	type ChosenLocation,
	ChosenLocationSchema,
	CV_MAX_BYTES,
	CV_TYPE,
	GITHUB_USERNAME,
	httpsUrl,
	LINKEDIN_USERNAME,
	locationLabel,
	PHONE,
	toGithubUsername,
	toLinkedinUsername,
	toPhone,
	toUrl,
} from "@xhire/db/schemas";
import { z } from "zod";

// What can be wrong with a field, as the key of its message (profile.errors.*).
export const PROFILE_ERRORS = [
	"required",
	"tooLong",
	"phone",
	"place",
	"github",
	"linkedin",
	"url",
	"cvType",
	"cvSize",
	"cvDuplicate",
] as const;

export type ProfileError = (typeof PROFILE_ERRORS)[number];

const error = (key: ProfileError) => ({ message: key });

// An optional text field: empty, or what `check` accepts once `normalize` has read it.
function optional(normalize: (typed: string) => string, check: z.ZodType<string, string>) {
	return z
		.string()
		.transform(normalize)
		.pipe(z.union([z.literal(""), check]));
}

// A candidate's profile as its form holds it, made at onboarding and edited in settings.
// Validating normalizes the values as the server stores them: a phone in E.164, GitHub and
// LinkedIn as usernames, the portfolio as an https URL.
export const ProfileSchema = z.strictObject({
	name: z.string().trim().min(1, error("required")).max(200, error("tooLong")),
	phone: z
		.string()
		.transform(toPhone)
		.pipe(z.string().min(1, error("required")).regex(PHONE, error("phone"))),
	// The place as typed, and the one picked from the suggestions, if one was.
	location: z
		.strictObject({ text: z.string(), picked: ChosenLocationSchema.nullable() })
		.refine((place) => place.picked !== null || place.text.trim() !== "", error("required")),
	github: optional(toGithubUsername, z.string().regex(GITHUB_USERNAME, error("github"))),
	linkedin: optional(toLinkedinUsername, z.string().regex(LINKEDIN_USERNAME, error("linkedin"))),
	portfolio: optional(toUrl, httpsUrl(error("url"))),
});

export type ProfileForm = z.input<typeof ProfileSchema>;
export type ProfileValues = z.output<typeof ProfileSchema>;

export const EMPTY_PROFILE: ProfileForm = {
	name: "",
	phone: "",
	location: { text: "", picked: null },
	github: "",
	linkedin: "",
	portfolio: "",
};

// A saved profile as its form shows it, with its place in the candidate's language.
export function toProfileForm({
	candidate,
	place,
	locale,
}: {
	candidate: Candidate;
	place: ChosenLocation;
	locale: Locale;
}): ProfileForm {
	return {
		name: candidate.name,
		phone: toLocalPhone(candidate.phone),
		location: { text: locationLabel(place, locale), picked: place },
		github: toText(candidate.github),
		linkedin: toText(candidate.linkedin),
		portfolio: toText(candidate.portfolio),
	};
}

// A saved phone as its field takes it, written locally: +201001234567 becomes 01001234567.
function toLocalPhone(phone: string): string {
	if (!phone.startsWith("+20")) return phone;
	return `0${phone.slice(3)}`;
}

function toText(value: string | null): string {
	if (value === null) return "";
	return value;
}

// What is wrong with a CV file, or null when it is a PDF of up to 5 MB. Its content is checked
// again on the server, where the file is read.
export function cvError(file: { type: string; size: number }): ProfileError | null {
	if (file.type !== CV_TYPE) return "cvType";
	if (file.size > CV_MAX_BYTES) return "cvSize";
	return null;
}

// Each field's problem after a submission that failed: the form's fields, and the CV.
export type ProfileErrors = Partial<Record<keyof ProfileForm | "cv", ProfileError>>;
