/**
 * A Micropub request (https://www.w3.org/TR/micropub/), read into what it asks and the token it
 * asks with, before anything is looked up. A POST creates, updates or deletes; a GET queries.
 *
 *   POST, form-encoded   h=entry&name=Hiring&content=…&category[]=ai&mp-slug=hiring
 *   POST, JSON           { "type": ["h-entry"], "lang": "en", "properties": { "name": ["Hiring"], … } }
 *                        { "action": "update", "url": "https://xhire.net/blog/hiring", "replace": … }
 *                        { "action": "delete", "url": "https://xhire.net/blog/hiring" }
 *   GET                  ?q=config  ?q=syndicate-to  ?q=source&url=…&properties[]=name
 *
 * The token comes as a bearer, or in a form's access_token, never both. Which language an entry
 * is in, as our posts hold one text per language, is the item's `lang` (as microformats parsers
 * give it), or a form's lang: "ar" or "en", a region after it ignored ("en-GB").
 */
import { LOCALES, type Locale, safeAsync } from "@xhire/common";
import { z } from "zod";

import { isRefusal, type Refusal, refused } from "@/micropub/answer";
import {
	type AssetBases,
	type Entry,
	entryOf,
	type Properties,
	PropertiesSchema,
} from "@/micropub/entry";
import { type Change, changeOf, UpdatePartsSchema } from "@/micropub/update";

/** What a POST asks: an entry to create, a change to a post, or a post to delete. */
export type Command =
	| { action: "create"; lang: Locale | null; entry: Entry }
	| { action: "update"; url: string; lang: Locale | null; change: Change }
	| { action: "delete"; url: string };

/** What a GET asks: the server's config, where it syndicates, or posts' source. */
export type Query =
	| { q: "config" }
	| { q: "syndicate-to" }
	| {
			q: "source";
			/** The post's address; null for the list of every post. */
			url: string | null;
			/** The language asked for; null for the post's own (each language, in a list). */
			lang: Locale | null;
			/** The properties asked for; none for every one. */
			properties: string[];
			/** How many posts a list holds at most. */
			limit: number;
	  };

/** A request, read: its token (null when it has none) and what it asks. */
export type Read<T> = { token: string | null; asked: T };

/** The most posts a source list holds, and how many when a client does not say: 20 of 100. */
export const MAX_SOURCE_LIMIT = 100;
export const SOURCE_LIMIT = 20;

/**
 * A POST, read; what is wrong with it otherwise.
 *   form h=entry&name=Hiring, "Bearer xb_…" → { token: "xb_…", asked: { action: "create", … } }
 *   a PDF's bytes                           → invalid_request, the type
 */
export async function readPost(
	request: Request,
	bases: AssetBases,
): Promise<Read<Command> | Refusal> {
	const header = bearerOf(request.headers);
	const kind = bodyKind(request.headers.get("content-type"));

	/** JSON, whose token can only be a bearer. */
	if (kind === "json") {
		const body = await safeAsync(() => request.json());
		if (body.errored()) return refused("invalid_request", "Send a JSON object.");
		const asked = jsonCommand(body.unwrap(), bases);
		if (isRefusal(asked)) return asked;
		return { token: header, asked };
	}

	/** A form, form-encoded or multipart, whose token can be a field too, but not as well. */
	if (kind === "form") {
		const form = await safeAsync(() => request.formData());
		if (form.errored()) return refused("invalid_request", "Send a well-formed form.");
		return formRead({ form: form.unwrap(), header, bases });
	}

	return refused("invalid_request", "Send the request as JSON or as a form.");
}

/**
 * What a body is, by its Content-Type: JSON, a form (form-encoded or multipart), or neither.
 *   "application/json; charset=utf-8"   → "json"
 *   "multipart/form-data; boundary=…"   → "form"
 *   "application/pdf", none             → null
 */
function bodyKind(type: string | null): "json" | "form" | null {
	if (type === null) return null;
	if (type.startsWith("application/json")) return "json";
	if (FORM_TYPES.some((form) => type.startsWith(form))) return "form";
	return null;
}

/** The Content-Types a form comes as. */
const FORM_TYPES = ["application/x-www-form-urlencoded", "multipart/form-data"];

/**
 * A GET's query, read; what is wrong with it otherwise.
 *   ?q=config                                 → { q: "config" }
 *   ?q=source&url=…&properties[]=name&lang=ar → { q: "source", url, lang: "ar", properties: ["name"], limit: 20 }
 *   ?q=category                               → invalid_request, a query we do not answer
 */
export function readQuery(request: Request): Read<Query> | Refusal {
	const token = bearerOf(request.headers);
	const search = new URL(request.url).searchParams;
	const q = search.get("q");
	if (q === "config" || q === "syndicate-to") return { token, asked: { q } };
	if (q !== "source")
		return refused("invalid_request", "Ask q=config, q=syndicate-to or q=source.");

	/** The language, the properties and the size of the list asked for. */
	const lang = langOf(search.get("lang"));
	if (isRefusal(lang)) return lang;
	const limit = limitOf(search.get("limit"));
	if (isRefusal(limit)) return limit;
	const properties = [...search.getAll("properties[]"), ...search.getAll("properties")];

	return { token, asked: { q, url: search.get("url"), lang, properties, limit } };
}

/**
 * A list's size, as asked: a whole number from 1 to MAX_SOURCE_LIMIT; SOURCE_LIMIT when not asked.
 *   "5" → 5;  null → 20;  "0", "500", "all" → invalid_request
 */
function limitOf(asked: string | null): number | Refusal {
	if (asked === null) return SOURCE_LIMIT;
	const limit = z.coerce.number().int().min(1).max(MAX_SOURCE_LIMIT).safeParse(asked);
	if (!limit.success)
		return refused("invalid_request", `Ask for a limit of 1 to ${MAX_SOURCE_LIMIT} posts.`);
	return limit.data;
}

/**
 * The bearer token in the Authorization header; null when there is none.
 *   "Bearer xb_3fA9…" → "xb_3fA9…";  "Basic …", none → null
 */
export function bearerOf(headers: Headers): string | null {
	const token = headers
		.get("authorization")
		?.match(/^Bearer\s+(\S+)$/u)
		?.at(1);
	if (token === undefined) return null;
	return token;
}

/**
 * A language, as an item's `lang` or a form's lang gives it; null when none is given.
 *   "ar" → "ar";  "en-GB" → "en";  null → null;  "fr" → invalid_request
 */
export function langOf(value: unknown): Locale | null | Refusal {
	if (value === null || value === undefined) return null;
	const primary = z
		.string()
		.transform((tag) => tag.split("-").at(0)?.toLowerCase())
		.pipe(z.enum(LOCALES))
		.safeParse(value);
	if (!primary.success)
		return refused("invalid_request", `Send lang as one of ${LOCALES.join(", ")}.`);
	return primary.data;
}

/** A JSON create: an h-entry, its language, and its properties. */
const JsonCreateSchema = z.strictObject({
	type: z.tuple([z.literal("h-entry")]),
	lang: z.string().optional(),
	properties: PropertiesSchema,
});

/** A JSON update: the post's address, its language, and the change. */
const JsonUpdateSchema = UpdatePartsSchema.extend({
	action: z.literal("update"),
	url: z.string(),
	lang: z.string().optional(),
});

/** A JSON delete, or an undelete, which we refuse: a deleted post is gone for good. */
const JsonDeleteSchema = z.strictObject({
	action: z.enum(["delete", "undelete"]),
	url: z.string(),
});

/**
 * A JSON body's command; what is wrong with it otherwise.
 *   { type: ["h-entry"], properties: { name: ["Hiring"] } } → { action: "create", lang: null, … }
 *   { action: "undelete", url: … }                          → invalid_request
 */
function jsonCommand(body: unknown, bases: AssetBases): Command | Refusal {
	/** An entry to create. */
	const create = JsonCreateSchema.safeParse(body);
	if (create.success)
		return createOf({ properties: create.data.properties, lang: create.data.lang, bases });

	/** A change to a post. */
	const update = JsonUpdateSchema.safeParse(body);
	if (update.success) {
		const lang = langOf(update.data.lang);
		if (isRefusal(lang)) return lang;
		const change = changeOf(update.data, bases);
		if (isRefusal(change)) return change;
		return { action: "update", url: update.data.url, lang, change };
	}

	/** A post to delete. */
	const deleted = JsonDeleteSchema.safeParse(body);
	if (deleted.success) return deleteOf(deleted.data);

	return refused(
		"invalid_request",
		'Send an h-entry ({ "type": ["h-entry"], "properties": … }), or an update or delete with its url.',
	);
}

/**
 * An entry to create, from its properties and language.
 *   { properties: { name: ["Hiring"] }, lang: "en" } → { action: "create", lang: "en", entry: { title: "Hiring" } }
 */
function createOf({
	properties,
	lang,
	bases,
}: {
	properties: Properties;
	lang: unknown;
	bases: AssetBases;
}): Command | Refusal {
	const locale = langOf(lang);
	if (isRefusal(locale)) return locale;
	const entry = entryOf(properties, bases);
	if (isRefusal(entry)) return entry;
	return { action: "create", lang: locale, entry };
}

/** A delete as a command; an undelete refused, as a deleted post is gone for good. */
function deleteOf({ action, url }: z.infer<typeof JsonDeleteSchema>): Command | Refusal {
	if (action === "undelete")
		return refused("invalid_request", "A deleted post is gone for good: create it again.");
	return { action: "delete", url };
}

/** The fields a form gives the request itself, never the entry's properties. */
const REQUEST_FIELDS = ["access_token", "h", "action", "url", "lang"];

/**
 * A form, read: its token, from the header or its access_token but never both, and its command,
 * a create (h=entry) or a delete (action=delete). An update is JSON only, as the spec has it.
 *   h=entry&name=Hiring&category[]=ai → { action: "create", entry: { title: "Hiring", tags: ["ai"] } }
 *   action=delete&url=…               → { action: "delete", url }
 */
function formRead({
	form,
	header,
	bases,
}: {
	form: FormData;
	header: string | null;
	bases: AssetBases;
}): Read<Command> | Refusal {
	/** The form's fields by name, a name's [] dropped: category[]=a&category[]=b → { category: [a, b] }. */
	const fields = fieldsOf(form);
	if (isRefusal(fields)) return fields;

	/** The token, from one place only. */
	const token = tokenOf({ field: fields.access_token?.at(0), header });
	if (isRefusal(token)) return token;

	/** What it asks. */
	const asked = formCommand(fields, bases);
	if (isRefusal(asked)) return asked;
	return { token, asked };
}

/**
 * A form's token: its access_token field, else the bearer; null with neither, refused with both.
 *   ("xb_1", null) → "xb_1";  (undefined, "xb_2") → "xb_2";  ("xb_1", "xb_2") → invalid_request
 */
export function tokenOf({
	field,
	header,
}: {
	field: string | undefined;
	header: string | null;
}): string | null | Refusal {
	if (field === undefined) return header;
	if (header !== null)
		return refused("invalid_request", "Send the token as a bearer or as access_token, not both.");
	return field;
}

/**
 * A form's command: a create, a delete, or what is wrong.
 *   { h: ["entry"], name: ["Hiring"] } → create;  { action: ["update"] } → invalid_request, JSON only
 */
function formCommand(fields: Record<string, string[]>, bases: AssetBases): Command | Refusal {
	const action = fields.action?.at(0);
	const url = fields.url?.at(0);
	if (action === "update")
		return refused("invalid_request", "Send an update as JSON, as Micropub has it.");
	if (action === "delete" || action === "undelete") {
		if (url === undefined) return refused("invalid_request", `Send the url to ${action}.`);
		return deleteOf({ action, url });
	}
	if (action !== undefined) return refused("invalid_request", `We do not ${action} posts.`);
	if (fields.h?.at(0) !== "entry")
		return refused("invalid_request", "Create an entry: send h=entry.");

	/** The entry's properties: every field the request itself does not use. */
	const properties = Object.fromEntries(
		Object.entries(fields).filter(([name]) => !REQUEST_FIELDS.includes(name)),
	);
	return createOf({ properties, lang: fields.lang?.at(0), bases });
}

/**
 * The form's fields, each name's values in order, a name's [] dropped; a file refused, as files
 * go to the media endpoint.
 *   category[]=a&category[]=b&name=Hiring → { category: ["a", "b"], name: ["Hiring"] }
 *   photo=<a file>                        → invalid_request
 */
function fieldsOf(form: FormData): Record<string, string[]> | Refusal {
	/** Each field as its name, without [], and its text; a file is none. */
	const texts = [...form.entries()].flatMap(([key, value]) => {
		if (typeof value !== "string") return [];
		return [{ name: key.replace(/\[\]$/u, ""), value }];
	});
	if (texts.length < [...form.keys()].length)
		return refused(
			"invalid_request",
			"Upload files to the media endpoint, and send their address.",
		);

	/** The values grouped by name, in order: [category a, name, category b] → { category: [a, b], name }. */
	const names = [...new Set(texts.map(({ name }) => name))];
	return Object.fromEntries(
		names.map((name) => [
			name,
			texts.filter((text) => text.name === name).map(({ value }) => value),
		]),
	);
}
