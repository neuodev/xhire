/**
 * How the Micropub endpoint answers (https://www.w3.org/TR/micropub/#error-response): a refusal is
 * JSON with one of the spec's error codes and a sentence saying what to change, under the status
 * the code goes with. Nothing it answers is cached.
 *
 *   refusal("invalid_request", "Send content as Markdown text, not HTML.")
 *   → 400 { "error": "invalid_request", "error_description": "Send content as Markdown text, not HTML." }
 */
import { LOCALES } from "@xhire/common";

import type { MissingField, PostProblems } from "@/blog/publish";

/** The spec's error codes, each with its status. */
export const ERROR_STATUSES = {
	/** Something in the request is missing or wrong, or asks for what we do not do. */
	invalid_request: 400,
	/** No token, or one we do not know, or one revoked. */
	unauthorized: 401,
	/** A token whose maker is no longer in management. */
	forbidden: 403,
} as const;

/** One of the spec's error codes. */
export type ErrorCode = keyof typeof ERROR_STATUSES;

/** Why a request is refused: its code, and what to change, for the client to show. */
export type Refusal = { error: ErrorCode; description: string };

/** A refusal to answer with: refused("invalid_request", "…") → { error, description }. */
export function refused(error: ErrorCode, description: string): Refusal {
	return { error, description };
}

/** Whether a parse gave a refusal rather than what it parsed. */
export function isRefusal(value: unknown): value is Refusal {
	return typeof value === "object" && value !== null && "error" in value && "description" in value;
}

/** Each field a published text must have, by the property a client sends it as. */
const PROPERTIES: Record<MissingField, string> = {
	title: "name",
	image: "featured",
	body: "content",
};

/**
 * Why a post cannot be published, as a refusal: each language's missing properties, and the
 * problems in its content, each at its line.
 *   { en: { missing: ["image"], mdx: [] } }
 *   → "Not published. en: send featured."
 *   { ar: { missing: [], mdx: [{ kind: "element", line: 3, detail: "Chart", … }] } }
 *   → "Not published. ar: content line 3: element Chart."
 */
export function unpublishable(problems: PostProblems): Refusal {
	const languages = LOCALES.flatMap((locale) => {
		const found = problems[locale];
		if (found === undefined) return [];
		const missing = found.missing.map((field) => `send ${PROPERTIES[field]}`);
		const mdx = found.mdx.map(
			({ kind, line, detail }) => `content line ${line}: ${kind} ${detail}`,
		);
		return [`${locale}: ${[...missing, ...mdx].join("; ")}.`];
	});
	return refused("invalid_request", `Not published. ${languages.join(" ")}`);
}

/** The refusal as its response: its status, and its code and description as the spec names them. */
export function refusal({ error, description }: Refusal): Response {
	return Response.json(
		{ error, error_description: description },
		{ status: ERROR_STATUSES[error], headers: NO_STORE },
	);
}

/** What every answer carries: nothing here is for a cache. */
const NO_STORE = { "Cache-Control": "no-store" };

/** A query's answer, as JSON: 200 { "syndicate-to": [] }. */
export function answered(body: unknown): Response {
	return Response.json(body, { headers: NO_STORE });
}

/** What a create or a moving update answers: 201, with the post's address in Location. */
export function created(url: string): Response {
	return new Response(null, { status: CREATED, headers: { ...NO_STORE, Location: url } });
}

/** What an update or a delete answers when it is done and nothing moved: 204, no body. */
export function done(): Response {
	return new Response(null, { status: NO_CONTENT, headers: NO_STORE });
}

/** HTTP's status for a resource made. */
const CREATED = 201;

/** HTTP's status for done, with nothing to say. */
const NO_CONTENT = 204;
