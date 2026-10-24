import { describe, expect, it } from "vitest";

import { langOf, readPost, readQuery } from "@/micropub/request";

/** Micropub requests read into what they ask and the token they ask with (src/micropub/request.ts). */

/** Where xhire-assets serves files. */
const BASES = ["https://assets.xhire.net/"];

/** The endpoint's address, as requests reach it. */
const ENDPOINT = "https://xhire.net/micropub";

/** A token, as /admin/blog/tokens makes one. */
const TOKEN = "xb_Lr7Wq0aP";

/** A post's address. */
const URL_OF_POST = "https://xhire.net/blog/hiring";

/** A POST of the body, as JSON, with the token as a bearer unless told otherwise. */
function json(
	body: unknown,
	headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` },
) {
	return new Request(ENDPOINT, {
		method: "POST",
		headers: { "content-type": "application/json", ...headers },
		body: JSON.stringify(body),
	});
}

/** A POST of the fields, form-encoded, with the headers given. */
function form(fields: [string, string][], headers: Record<string, string> = {}) {
	return new Request(ENDPOINT, { method: "POST", headers, body: new URLSearchParams(fields) });
}

/** A GET of the query, with the token as a bearer. */
function query(search: string) {
	return new Request(`${ENDPOINT}?${search}`, { headers: { authorization: `Bearer ${TOKEN}` } });
}

describe("readPost, JSON", () => {
	it("reads a create, its language and its token", async () => {
		const read = await readPost(
			json({ type: ["h-entry"], lang: "en-GB", properties: { name: ["Hiring"] } }),
			BASES,
		);
		expect(read).toEqual({
			token: TOKEN,
			asked: { action: "create", lang: "en", entry: { title: "Hiring" } },
		});
	});

	it("reads an update", async () => {
		const read = await readPost(
			json({ action: "update", url: URL_OF_POST, lang: "ar", replace: { name: ["Hiring"] } }),
			BASES,
		);
		expect(read).toEqual({
			token: TOKEN,
			asked: {
				action: "update",
				url: URL_OF_POST,
				lang: "ar",
				change: { replace: { title: "Hiring" }, addTags: [], removeTags: [], cleared: [] },
			},
		});
	});

	it("reads a delete, with no token", async () => {
		const read = await readPost(json({ action: "delete", url: URL_OF_POST }, {}), BASES);
		expect(read).toEqual({ token: null, asked: { action: "delete", url: URL_OF_POST } });
	});

	it.each([
		[
			"an undelete",
			{ action: "undelete", url: URL_OF_POST },
			"A deleted post is gone for good: create it again.",
		],
		[
			"another language",
			{ type: ["h-entry"], lang: "fr", properties: {} },
			"Send lang as one of ar, en.",
		],
		["a wrong property", { type: ["h-entry"], properties: { name: [3] } }, "Send name as text."],
		[
			"an update in another language",
			{ action: "update", url: URL_OF_POST, lang: "fr" },
			"Send lang as one of ar, en.",
		],
		[
			"a wrong update",
			{ action: "update", url: URL_OF_POST, add: { name: ["x"] } },
			"Only categories can be added to; replace the rest.",
		],
		[
			"anything else",
			{ type: ["h-event"], properties: {} },
			'Send an h-entry ({ "type": ["h-entry"], "properties": … }), or an update or delete with its url.',
		],
	])("refuses %s", async (_, body, description) => {
		await expect(readPost(json(body), BASES)).resolves.toEqual({
			error: "invalid_request",
			description,
		});
	});

	it("refuses a body that is not JSON", async () => {
		const request = new Request(ENDPOINT, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{",
		});
		await expect(readPost(request, BASES)).resolves.toMatchObject({
			description: "Send a JSON object.",
		});
	});
});

/** Forms refused: what each is, its fields, its headers, and why. */
const FORM_REFUSALS: [string, [string, string][], Record<string, string>, string][] = [
	[
		"a token sent twice",
		[
			["h", "entry"],
			["access_token", TOKEN],
		],
		{ authorization: `Bearer ${TOKEN}` },
		"Send the token as a bearer or as access_token, not both.",
	],
	["an update", [["action", "update"]], {}, "Send an update as JSON, as Micropub has it."],
	["a delete with no url", [["action", "delete"]], {}, "Send the url to delete."],
	[
		"an undelete",
		[
			["action", "undelete"],
			["url", URL_OF_POST],
		],
		{},
		"A deleted post is gone for good: create it again.",
	],
	["another action", [["action", "like"]], {}, "We do not like posts."],
	["no h=entry", [["h", "event"]], {}, "Create an entry: send h=entry."],
];

describe("readPost, forms", () => {
	it("reads a create, its lists and its token field", async () => {
		const read = await readPost(
			form([
				["h", "entry"],
				["access_token", TOKEN],
				["name", "Hiring"],
				["category[]", "hiring"],
				["category[]", "ai"],
				["lang", "ar"],
			]),
			BASES,
		);
		expect(read).toEqual({
			token: TOKEN,
			asked: { action: "create", lang: "ar", entry: { title: "Hiring", tags: ["hiring", "ai"] } },
		});
	});

	it("reads a delete, with the token as a bearer", async () => {
		const read = await readPost(
			form(
				[
					["action", "delete"],
					["url", URL_OF_POST],
				],
				{ authorization: `Bearer ${TOKEN}` },
			),
			BASES,
		);
		expect(read).toEqual({ token: TOKEN, asked: { action: "delete", url: URL_OF_POST } });
	});

	it("reads a multipart form, with no token", async () => {
		const body = new FormData();
		body.append("h", "entry");
		body.append("name", "Hiring");
		const read = await readPost(new Request(ENDPOINT, { method: "POST", body }), BASES);
		expect(read).toEqual({
			token: null,
			asked: { action: "create", lang: null, entry: { title: "Hiring" } },
		});
	});

	it.each(FORM_REFUSALS)("refuses %s", async (_, fields, headers, description) => {
		await expect(readPost(form(fields, headers), BASES)).resolves.toEqual({
			error: "invalid_request",
			description,
		});
	});

	it("refuses a file, which goes to the media endpoint", async () => {
		const body = new FormData();
		body.append("h", "entry");
		body.append("photo", new Blob(["png"], { type: "image/png" }), "a.png");
		await expect(
			readPost(new Request(ENDPOINT, { method: "POST", body }), BASES),
		).resolves.toMatchObject({
			description: "Upload files to the media endpoint, and send their address.",
		});
	});

	it("refuses a broken form", async () => {
		const request = new Request(ENDPOINT, {
			method: "POST",
			headers: { "content-type": "multipart/form-data; boundary=x" },
			body: "not a form",
		});
		await expect(readPost(request, BASES)).resolves.toMatchObject({
			description: "Send a well-formed form.",
		});
	});

	it("refuses a body that is neither JSON nor a form", async () => {
		const request = new Request(ENDPOINT, {
			method: "POST",
			headers: { "content-type": "application/pdf" },
			body: "%PDF",
		});
		await expect(readPost(request, BASES)).resolves.toMatchObject({
			description: "Send the request as JSON or as a form.",
		});
		const untyped = new Request(ENDPOINT, { method: "POST", body: new Uint8Array([1]) });
		await expect(readPost(untyped, BASES)).resolves.toMatchObject({
			description: "Send the request as JSON or as a form.",
		});
	});
});

describe("readQuery", () => {
	it("reads config and syndicate-to", () => {
		expect(readQuery(query("q=config"))).toEqual({ token: TOKEN, asked: { q: "config" } });
		expect(readQuery(query("q=syndicate-to"))).toEqual({
			token: TOKEN,
			asked: { q: "syndicate-to" },
		});
	});

	it("reads a source query, with its properties, language and limit", () => {
		const read = readQuery(
			query(`q=source&url=${URL_OF_POST}&properties[]=name&properties=category&lang=ar&limit=5`),
		);
		expect(read).toEqual({
			token: TOKEN,
			asked: {
				q: "source",
				url: URL_OF_POST,
				lang: "ar",
				properties: ["name", "category"],
				limit: 5,
			},
		});
	});

	it("reads a list of every post, 20 at most unless asked", () => {
		expect(readQuery(new Request(`${ENDPOINT}?q=source`))).toEqual({
			token: null,
			asked: { q: "source", url: null, lang: null, properties: [], limit: 20 },
		});
	});

	it.each([
		["another query", "q=category", "Ask q=config, q=syndicate-to or q=source."],
		["no query", "", "Ask q=config, q=syndicate-to or q=source."],
		["another language", "q=source&lang=fr", "Send lang as one of ar, en."],
		["too many posts", "q=source&limit=500", "Ask for a limit of 1 to 100 posts."],
		["no number", "q=source&limit=all", "Ask for a limit of 1 to 100 posts."],
	])("refuses %s", (_, search, description) => {
		expect(readQuery(query(search))).toEqual({ error: "invalid_request", description });
	});

	it("takes no token but a bearer", () => {
		const request = new Request(`${ENDPOINT}?q=config`, {
			headers: { authorization: "Basic abc" },
		});
		expect(readQuery(request)).toEqual({ token: null, asked: { q: "config" } });
	});
});

describe("langOf", () => {
	it("reads a language, its region ignored", () => {
		expect(langOf("ar")).toBe("ar");
		expect(langOf("EN-us")).toBe("en");
		expect(langOf(null)).toBeNull();
		expect(langOf(undefined)).toBeNull();
		expect(langOf(3)).toMatchObject({ error: "invalid_request" });
	});
});
