import { LOCALES, LocationIdSchema, safe, UserIdSchema } from "@xhire/common";
import { z } from "zod";

/** E.164: a plus, a country code, then the number, digits only, 8 to 15 of them in all. */
export const PHONE = /^\+[1-9]\d{7,14}$/;

/** GitHub's rule for usernames: letters, digits and single hyphens between them, up to 39. */
export const GITHUB_USERNAME = /^[A-Za-z\d](?:[A-Za-z\d]|-(?=[A-Za-z\d])){0,38}$/;

/** A LinkedIn profile's custom URL: 3 to 100 letters (in any script), digits and hyphens. */
export const LINKEDIN_USERNAME = /^[\p{L}\p{N}-]{3,100}$/u;

/**
 * A phone number as people type it, in E.164: spaces, dashes, dots and brackets go, a leading
 * 00 becomes +, and an Egyptian mobile written locally (01001234567) gets Egypt's +20.
 */
export function normalizePhone(typed: string): string {
	const compact = typed.replace(/[\s\-.()]/g, "");
	if (compact.startsWith("00")) return `+${compact.slice(2)}`;
	if (/^01\d{9}$/.test(compact)) return `+20${compact.slice(1)}`;
	return compact;
}

/** A host name with at least one dot: "behance.net", never a bare word such as "htttps". */
export const DOMAIN = /^([a-z\d]([a-z\d-]*[a-z\d])?\.)+[a-z]{2,}$/i;

/**
 * A link as people paste it, as an https URL: "behance.net/galal" reads as
 * "https://behance.net/galal". Empty stays empty, and anything already starting with a scheme
 * (even a mistyped one, "htttps://") stays as typed, for the URL check to judge: prefixing it
 * would turn the typo into a host.
 */
export function normalizeUrl(typed: string): string {
	const trimmed = typed.trim();
	if (trimmed === "" || /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)) return trimmed;
	return `https://${trimmed}`;
}

/** An https URL on a real domain, as a portfolio link. */
export function buildHttpsUrlSchema(params?: { message: string }) {
	return z.url({ protocol: /^https$/, hostname: DOMAIN, ...params }).max(500);
}

/** A GitHub username as people give it: the name, @name, or their profile's URL. */
export function normalizeGithubUsername(typed: string): string {
	return typed
		.trim()
		.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
		.replace(/^@/, "")
		.replace(/[/?#].*$/, "");
}

/**
 * A LinkedIn username as people give it: the name, or their profile's URL on any of LinkedIn's
 * country subdomains (eg.linkedin.com/in/galal-ali/?originalSubdomain=eg gives galal-ali).
 */
export function normalizeLinkedinUsername(typed: string): string {
	const name = typed
		.trim()
		.replace(/^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\/in\//i, "")
		.replace(/[/?#].*$/, "");
	// A name in Arabic arrives percent-encoded when pasted from the address bar.
	const decoded = safe(() => decodeURIComponent(name));
	if (decoded.errored()) return name;
	return decoded.unwrap();
}

/** The most years of experience a candidate can give: a whole career, and no more. */
export const MAX_EXPERIENCE_YEARS = 50;

/** The most skills a candidate can list: their strongest, not everything they once touched. */
export const MAX_CANDIDATE_SKILLS = 30;

/**
 * What a candidate tells us about themselves, as saved here. Their name is in their Clerk account
 * instead (see migrations/0009_candidate_identity.sql).
 */
export const CandidateProfileSchema = z.strictObject({
	/**
	 * In E.164. Null only for a candidate whose phone migration 0009 dropped, until they next save
	 * it (see migrations/0010_candidate_phone.sql).
	 */
	phone: z.string().regex(PHONE).nullable(),
	locationId: LocationIdSchema,
	/** Their GitHub username. Required to finish onboarding (OnboardedCandidateSchema). */
	github: z.string().regex(GITHUB_USERNAME).nullable(),
	linkedin: z.string().regex(LINKEDIN_USERNAME).nullable(),
	portfolio: buildHttpsUrlSchema().nullable(),
	/**
	 * Whole years, 0 for someone starting out. Null only for a candidate who onboarded before we
	 * asked, until they next save their profile.
	 */
	experienceYears: z.number().int().min(0).max(MAX_EXPERIENCE_YEARS).nullable(),
});

export type CandidateProfile = z.infer<typeof CandidateProfileSchema>;

export const CandidateSchema = z.strictObject({
	userId: UserIdSchema,
	...CandidateProfileSchema.shape,
	createdAt: z.number().int(),
	updatedAt: z.number().int(),
	/** The language they use Xhire in, which their emails are written in. */
	locale: z.enum(LOCALES),
});

export type Candidate = z.infer<typeof CandidateSchema>;

/**
 * A candidate who finished onboarding: what its steps require is there, so nothing reading one has to
 * handle it missing. The row's own columns stay nullable, as the steps fill them one at a time and
 * candidates from before they were required may lack them:
 *   { phone: "+20…", github: "ahmed", linkedin: "ahmed", experienceYears: 4 }  → onboarded
 *   { phone: "+20…", github: "ahmed", linkedin: null, experienceYears: 4 }     → not yet
 */
export const OnboardedCandidateSchema = CandidateSchema.extend({
	phone: CandidateProfileSchema.shape.phone.unwrap(),
	github: CandidateProfileSchema.shape.github.unwrap(),
	linkedin: CandidateProfileSchema.shape.linkedin.unwrap(),
	experienceYears: CandidateProfileSchema.shape.experienceYears.unwrap(),
});

export type OnboardedCandidate = z.infer<typeof OnboardedCandidateSchema>;
