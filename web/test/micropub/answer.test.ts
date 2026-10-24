import { describe, expect, it } from "vitest";

import {
	answered,
	created,
	done,
	type ErrorCode,
	isRefusal,
	refusal,
	refused,
	unpublishable,
} from "@/micropub/answer";

/** How the Micropub endpoint answers (src/micropub/answer.ts). */

/** Each error code, and the status it answers with. */
const STATUSES: [ErrorCode, number][] = [
	["invalid_request", 400],
	["unauthorized", 401],
	["forbidden", 403],
];

describe("refusal", () => {
	it.each(STATUSES)("answers %s with %i, as the spec names it, uncached", async (error, status) => {
		const response = refusal(refused(error, "Why."));
		expect(response.status).toBe(status);
		expect(response.headers.get("cache-control")).toBe("no-store");
		await expect(response.json()).resolves.toEqual({ error, error_description: "Why." });
	});
});

describe("isRefusal", () => {
	it("tells a refusal from anything else", () => {
		expect(isRefusal(refused("forbidden", "No."))).toBe(true);
		expect(isRefusal({ title: "Hiring" })).toBe(false);
		expect(isRefusal(null)).toBe(false);
		expect(isRefusal("error")).toBe(false);
	});
});

describe("unpublishable", () => {
	it("says what each language lacks, by property, and where its content is wrong", () => {
		const { description } = unpublishable({
			ar: { missing: [], mdx: [{ kind: "element", line: 3, column: 1, detail: "Chart" }] },
			en: { missing: ["title", "image", "body"], mdx: [] },
		});
		expect(description).toBe(
			"Not published. ar: content line 3: element Chart. en: send name; send featured; send content.",
		);
	});

	it("leaves out a language with nothing in the way", () => {
		const { description } = unpublishable({ en: { missing: ["image"], mdx: [] } });
		expect(description).toBe("Not published. en: send featured.");
	});
});

describe("answers", () => {
	it("answers a query as JSON", async () => {
		const response = answered({ "syndicate-to": [] });
		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ "syndicate-to": [] });
	});

	it("answers a create with 201 and the post's address", () => {
		const response = created("https://xhire.net/blog/hiring");
		expect(response.status).toBe(201);
		expect(response.headers.get("location")).toBe("https://xhire.net/blog/hiring");
	});

	it("answers done with 204 and no body", async () => {
		const response = done();
		expect(response.status).toBe(204);
		await expect(response.text()).resolves.toBe("");
	});
});
