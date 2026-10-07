import {
	ChosenLocationSchema,
	CV_MAX_BYTES,
	CV_TYPE,
	GITHUB_USERNAME,
	LINKEDIN_USERNAME,
	PHONE,
	toGithubUsername,
	toLinkedinUsername,
	toPhone,
	toUrl,
} from "@xhire/db/schemas";
import { z } from "zod";

// What can be wrong with a field, as the key of its message (candidateOnboarding.errors.*).
export const ONBOARDING_ERRORS = [
	"required",
	"tooLong",
	"phone",
	"place",
	"github",
	"linkedin",
	"url",
	"cvType",
	"cvSize",
] as const;

export type OnboardingError = (typeof ONBOARDING_ERRORS)[number];

const error = (key: OnboardingError) => ({ message: key });

// An optional text field: empty, or what `check` accepts once `normalize` has read it.
function optional(normalize: (typed: string) => string, check: z.ZodType<string, string>) {
	return z
		.string()
		.transform(normalize)
		.pipe(z.union([z.literal(""), check]));
}

// The onboarding form's values, as typed. Validating normalizes them as the server stores
// them: a phone in E.164, GitHub and LinkedIn as usernames, the portfolio as an https URL.
export const OnboardingSchema = z.strictObject({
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
	portfolio: optional(toUrl, z.url({ protocol: /^https$/, ...error("url") }).max(500)),
});

export type OnboardingForm = z.input<typeof OnboardingSchema>;
export type OnboardingValues = z.output<typeof OnboardingSchema>;

export const EMPTY_ONBOARDING: OnboardingForm = {
	name: "",
	phone: "",
	location: { text: "", picked: null },
	github: "",
	linkedin: "",
	portfolio: "",
};

// What is wrong with a CV file, or null when it is a PDF of up to 5 MB. Its content is checked
// again on the server, where the file is read.
export function cvError(file: { type: string; size: number }): OnboardingError | null {
	if (file.type !== CV_TYPE) return "cvType";
	if (file.size > CV_MAX_BYTES) return "cvSize";
	return null;
}

// Each field's problem after a submission that failed: the form's fields, and the CV.
export type OnboardingErrors = Partial<Record<keyof OnboardingForm | "cv", OnboardingError>>;
