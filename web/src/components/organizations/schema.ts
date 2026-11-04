import { buildHttpsUrlSchema, normalizeUrl } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * A recruiter's company as onboarding asks for it. We create its Clerk organization for them
 * (see server/organizations.ts): Clerk keeps the name, and the rest in the organization's
 * public metadata (OrganizationMetadataSchema), since our database has no organizations table.
 */

/** What can be wrong with a field, as the key of its message (organization.errors.*). */
export const ORGANIZATION_ERRORS = ["required", "tooLong", "url"] as const;

export type OrganizationError = (typeof ORGANIZATION_ERRORS)[number];

const error = (key: OrganizationError) => ({ message: key });

/**
 * How many people work at the company, as ranges: "1-10" is a team of up to ten, "1000-plus"
 * one of over a thousand. Each value's label is organization.sizes.<value>.
 */
export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-1000", "1000-plus"] as const;

export type CompanySize = (typeof COMPANY_SIZES)[number];

/**
 * The form's values as typed. Validating normalizes them as they are stored:
 *   name     "  Nile Labs " is "Nile Labs"; empty is "required", over 100 characters "tooLong".
 *   website  optional: "nilelabs.com" is "https://nilelabs.com", empty stays empty, and
 *            "http://nilelabs.com" or "nilelabs" is "url".
 *   size     one of COMPANY_SIZES; null (nothing picked) is "required".
 */
export const OrganizationSchema = z.strictObject({
	name: z.string().trim().min(1, error("required")).max(100, error("tooLong")),
	website: z
		.string()
		.transform(normalizeUrl)
		.pipe(z.union([z.literal(""), buildHttpsUrlSchema(error("url"))])),
	/**
	 * Typed nullable even once valid, since useForm keeps the form's state as the schema's output
	 * and nothing is picked at first (see isPicked).
	 */
	size: z.enum(COMPANY_SIZES).nullable().refine(isPicked, error("required")),
});

/**
 * Whether a size is picked. Declared to return a plain boolean on purpose: an inline
 * `(size) => size !== null` is inferred as a type predicate, which would make zod drop null
 * from the output type.
 */
function isPicked(size: CompanySize | null): boolean {
	return size !== null;
}

export type OrganizationForm = z.input<typeof OrganizationSchema>;
export type OrganizationValues = z.output<typeof OrganizationSchema>;

export const NEW_ORGANIZATION: OrganizationForm = { name: "", website: "", size: null };

/**
 * What the organization's Clerk public metadata holds: the website (null when they gave none)
 * and the company's size.
 */
export const OrganizationMetadataSchema = z.strictObject({
	website: z.string().nullable(),
	size: z.enum(COMPANY_SIZES),
});

export type OrganizationMetadata = z.infer<typeof OrganizationMetadataSchema>;
