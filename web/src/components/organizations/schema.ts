import {
	buildHttpsUrlSchema,
	COMPANY_SIZES,
	type CompanySize,
	MAX_ORGANIZATION_NAME_LENGTH,
	normalizeUrl,
} from "@xhire/db/schemas";
import { z } from "zod";

/**
 * A company as its form asks for it, at onboarding and from New company: its name, website and
 * size, saved as an organization (models.organizations, server/organizations.ts).
 */

/** What can be wrong with a field, as the key of its message (organization.errors.*). */
export const ORGANIZATION_ERRORS = ["nameRequired", "sizeRequired", "tooLong", "url"] as const;

/** One of the form's problems (ORGANIZATION_ERRORS). */
export type OrganizationError = (typeof ORGANIZATION_ERRORS)[number];

/** A check's message: its problem's key, which the form translates: "url" → { message: "url" }. */
const error = (key: OrganizationError) => ({ message: key });

/**
 * The form's values as typed. Validating normalizes them as they are stored:
 *   name     "  Xhire " is "Xhire"; empty is "nameRequired", over 100 characters "tooLong".
 *   website  optional: "xhire.net" is "https://xhire.net", empty stays empty, and
 *            "http://xhire.net" or "xhire" is "url".
 *   size     one of COMPANY_SIZES; null (nothing picked) is "sizeRequired".
 */
export const OrganizationFormSchema = z.strictObject({
	/** The company's name, required. */
	name: z
		.string()
		.trim()
		.min(1, error("nameRequired"))
		.max(MAX_ORGANIZATION_NAME_LENGTH, error("tooLong")),
	/** Its website, an https address; empty for none. */
	website: z
		.string()
		.transform(normalizeUrl)
		.pipe(z.union([z.literal(""), buildHttpsUrlSchema(error("url"))])),
	/**
	 * Typed nullable even once valid, since useForm keeps the form's state as the schema's output
	 * and nothing is picked at first (see isPicked).
	 */
	size: z.enum(COMPANY_SIZES).nullable().refine(isPicked, error("sizeRequired")),
});

/**
 * Whether a size is picked. Declared to return a plain boolean on purpose: an inline
 * `(size) => size !== null` is inferred as a type predicate, which would make zod drop null
 * from the output type.
 */
function isPicked(
	/** The size picked; null for none yet. */
	size: CompanySize | null,
): boolean {
	return size !== null;
}

/** An empty form, nothing typed or picked yet. */
export const NEW_ORGANIZATION: z.input<typeof OrganizationFormSchema> = {
	name: "",
	website: "",
	size: null,
};
