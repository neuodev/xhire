import { ApplicationFailure } from "@temporalio/activity";
import { brief, NOW, profile, recommendation } from "@test/linkedin/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
	judgeLinkedin,
	scrapeLinkedinComments,
	scrapeLinkedinPosts,
	scrapeLinkedinProfile,
} from "@/activities/linkedin";

const PHOTO = "https://media.licdn.com/photo.jpg";

/** A request the activities sent: where, and its JSON body. */
type Sent = { url: string; body: unknown };

/**
 * Stands in for every service the activities call, by URL: Apify's actors answer with
 * `items[actor]`, Clef with `answers`, and the photo with `photo`. Returns what was sent.
 */
function serve({
	items = {},
	answers = {},
	photo = new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }),
}: {
	items?: Record<string, unknown[]>;
	answers?: Record<string, unknown>;
	photo?: Response;
}): Sent[] {
	const sent: Sent[] = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = String(input);
		const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
		sent.push({ url, body });
		if (url === PHOTO) return photo;
		if (url.includes("/ai/run/"))
			return Response.json({ success: true, result: { answers, usage: {} } });
		const actor = Object.keys(items).find((name) => url.includes(name.replace("/", "~")));
		if (actor === undefined) throw new Error(`Unexpected request to ${url}`);
		return Response.json(items[actor]);
	});
	return sent;
}

/** What the activities asked Clef: the slice of its request the tests read. */
const ClefRequestSchema = z.object({
	questions: z.record(z.string(), z.unknown()),
	images: z.array(z.string()),
});

/** The request sent to Clef. */
function asked(sent: readonly Sent[]) {
	return ClefRequestSchema.parse(sent.find(({ url }) => url.includes("/ai/run/"))?.body);
}

/** A choice answer, all on one option. */
function sure(option: string) {
	return { type: "choice", choice: option, probabilities: { [option]: 1 }, confidence: 1 };
}

beforeEach(() => {
	vi.stubEnv("APIFY_TOKEN", "apify-token");
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cloudflare-token");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("scrapeLinkedinProfile", () => {
	it("runs the profile actor on the candidate's profile and parses what it read", async () => {
		const sent = serve({
			items: {
				"harvestapi/linkedin-profile-scraper": [
					{ publicIdentifier: "sara-ahmed", headline: "Engineer" },
				],
			},
		});

		expect(await scrapeLinkedinProfile("sara-ahmed")).toMatchObject({
			username: "sara-ahmed",
			headline: "Engineer",
		});
		expect(sent.at(0)?.body).toEqual({
			profileScraperMode: "Profile details no email ($4 per 1k)",
			queries: ["https://www.linkedin.com/in/sara-ahmed"],
		});
	});

	it("gives null for a profile HarvestAPI could not read", async () => {
		serve({ items: { "harvestapi/linkedin-profile-scraper": [{ error: "Profile not found" }] } });

		expect(await scrapeLinkedinProfile("nobody")).toBeNull();
	});

	it("fails without retry on a profile in a shape we do not read", async () => {
		serve({
			items: {
				"harvestapi/linkedin-profile-scraper": [{ publicIdentifier: "sara-ahmed", skills: "Go" }],
			},
		});

		const error = await scrapeLinkedinProfile("sara-ahmed").catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "LinkedinPayloadChanged" });
	});
});

describe("scrapeLinkedinPosts and scrapeLinkedinComments", () => {
	it("read the last year's posts, their own and quoted, leaving out ones with no text", async () => {
		const sent = serve({
			items: {
				"harvestapi/linkedin-profile-posts": [
					{ content: "How we shard Postgres", postedAt: { timestamp: NOW } },
					{ content: "  ", postedAt: { timestamp: NOW } },
				],
			},
		});

		expect(await scrapeLinkedinPosts("sara-ahmed")).toEqual([
			{ text: "How we shard Postgres", postedAt: NOW },
		]);
		expect(sent.at(0)?.body).toEqual({
			targetUrls: ["https://www.linkedin.com/in/sara-ahmed"],
			maxPosts: 20,
			postedLimit: "year",
			includeReposts: false,
			includeQuotePosts: true,
		});
	});

	it("read the last year's comments with the posts they answer", async () => {
		const sent = serve({
			items: {
				"harvestapi/linkedin-profile-comments": [
					{
						commentary: "Agreed.",
						createdAt: "2026-09-09T05:17:11.004Z",
						post: { content: "Payments at scale" },
					},
				],
			},
		});

		expect(await scrapeLinkedinComments("sara-ahmed")).toEqual([
			{
				text: "Agreed.",
				postedAt: Date.parse("2026-09-09T05:17:11.004Z"),
				post: "Payments at scale",
			},
		]);
		expect(sent.at(0)?.body).toEqual({
			profiles: ["https://www.linkedin.com/in/sara-ahmed"],
			maxItems: 20,
			postedLimit: "year",
		});
	});
});

describe("judgeLinkedin", () => {
	it("asks Clef about the profile and its photo, and returns its answers with the text it read", async () => {
		const answers = {
			"experience-relevance": sure("same-role"),
			accomplishments: sure("duties"),
			"relationship-1": sure("teammate"),
			"quality-1": sure("relevant"),
			photo: sure("professional"),
		};
		const sent = serve({ answers });

		const judged = await judgeLinkedin({
			brief,
			profile: profile({ recommendations: [recommendation("Mona")] }),
			posts: [],
			comments: [],
		});

		expect(judged.answers).toEqual({
			"experience-relevance": { "same-role": 1 },
			accomplishments: { duties: 1 },
			"relationship-1": { teammate: 1 },
			"quality-1": { relevant: 1 },
			photo: { professional: 1 },
		});
		expect(judged.read).toContain("# Job");
		const clef = asked(sent);
		expect(clef.images).toEqual(["data:image/jpeg;base64,AQID"]);
		expect(Object.keys(clef.questions)).toEqual(Object.keys(answers));
	});

	it("leaves the photo unjudged when it cannot be fetched as an image", async () => {
		const sent = serve({
			answers: { "experience-relevance": sure("same-role"), accomplishments: sure("duties") },
			photo: new Response("<html>", { headers: { "content-type": "text/html" } }),
		});

		const judged = await judgeLinkedin({ brief, profile: profile(), posts: [], comments: [] });

		expect(judged.answers).not.toHaveProperty("photo");
		const clef = asked(sent);
		expect(clef.images).toEqual([]);
		expect(clef.questions).not.toHaveProperty("photo");
	});

	it("does not call Clef with nothing to ask", async () => {
		const sent = serve({});

		const judged = await judgeLinkedin({
			brief,
			profile: profile({ positions: [], photo: null }),
			posts: [],
			comments: [],
		});

		expect(judged.answers).toEqual({});
		expect(judged.read).toContain("Experience:\n(none)");
		expect(sent).toEqual([]);
	});
});
