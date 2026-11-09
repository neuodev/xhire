import { ApplicationFailure } from "@temporalio/activity";
import { localBucket } from "@test/bucket";
import { ClefRequestSchema, clefResponse, isClef, tokens } from "@test/clef";
import { document } from "@test/cv/fixtures";
import { application, memoryDb } from "@test/db";
import { brief, NOW, profile, recommendation } from "@test/linkedin/fixtures";
import { ApplicationIdSchema, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	judgeLinkedin,
	parseAndSaveLinkedin,
	scrapeLinkedinComments,
	scrapeLinkedinPosts,
	scrapeLinkedinProfile,
} from "@/activities/linkedin";
import type { Answers } from "@/clients/clef";

const PHOTO = "https://media.licdn.com/photo.jpg";

/** The CV the candidate applied with, which LinkedIn is compared with. */
const cv = document("Sara Ahmed\nSenior Backend Engineer at Paymob, 2022 to present");

/** The local bucket the text Clef reads is kept in. */
const { text, stubEnv } = await localBucket("xhire");

/** Where judgeLinkedin is told to keep its request, of an application's analysis. */
const FILES = storage.applications.analysis.prompts.linkedin.files(
	ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90"),
);

/** The key of the text Clef reads, in that request's folder. */
const PROMPT = FILES.prompt;

/** Where a request with nothing to ask would be kept, of an application asked nothing. */
const UNASKED = storage.applications.analysis.prompts.linkedin.files(
	ApplicationIdSchema.parse("1c7a3d9f-5e2b-4d4c-8b8f-3a6e9d2c7b51"),
);

/** A request the activities sent: where, and its JSON body. */
type Sent = { url: string; body: unknown };

/**
 * Stands in for every service the activities call, by URL: Apify's actors answer with
 * `items[actor]`, Clef with `answers` (test/clef.ts), and the photo with `photo`. Returns what
 * was sent.
 */
function serve({
	items = {},
	answers = {},
	photo = new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }),
}: {
	items?: Record<string, unknown[]>;
	answers?: Answers;
	photo?: Response;
}): Sent[] {
	const sent: Sent[] = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = String(input);
		const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
		sent.push({ url, body });
		if (url === PHOTO) return photo;
		if (isClef(url)) return clefResponse(body, answers).response;
		const actor = Object.keys(items).find((name) => url.includes(name.replace("/", "~")));
		if (actor === undefined) throw new Error(`Unexpected request to ${url}`);
		return Response.json(items[actor]);
	});
	return sent;
}

/** The request sent to Clef. */
function asked(sent: readonly Sent[]) {
	return ClefRequestSchema.parse(sent.find(({ url }) => isClef(url))?.body);
}

beforeEach(() => {
	vi.stubEnv("APIFY_TOKEN", "apify-token");
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cloudflare-token");
	stubEnv();
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("scrapeLinkedinProfile", () => {
	it("runs the profile actor on the candidate's profile and gives its item whole", async () => {
		const item = { publicIdentifier: "sara-ahmed", headline: "Engineer", followerCount: 812 };
		const sent = serve({ items: { "harvestapi/linkedin-profile-scraper": [item] } });

		expect(await scrapeLinkedinProfile("sara-ahmed")).toEqual(item);
		expect(sent.at(0)?.body).toEqual({
			profileScraperMode: "Profile details no email ($4 per 1k)",
			queries: ["https://www.linkedin.com/in/sara-ahmed"],
		});
	});

	it("gives null for a profile HarvestAPI could not read", async () => {
		serve({ items: { "harvestapi/linkedin-profile-scraper": [{ error: "Profile not found" }] } });

		expect(await scrapeLinkedinProfile("nobody")).toBeNull();
	});
});

describe("scrapeLinkedinPosts and scrapeLinkedinComments", () => {
	it("run the posts actor over the last year's posts, their own and quoted, giving the items whole", async () => {
		const items = [{ content: "How we shard Postgres", postedAt: { timestamp: NOW }, likes: 4 }];
		const sent = serve({ items: { "harvestapi/linkedin-profile-posts": items } });

		expect(await scrapeLinkedinPosts("sara-ahmed")).toEqual(items);
		expect(sent.at(0)?.body).toEqual({
			targetUrls: ["https://www.linkedin.com/in/sara-ahmed"],
			maxPosts: 20,
			postedLimit: "year",
			includeReposts: false,
			includeQuotePosts: true,
		});
	});

	it("run the comments actor over the last year's comments, giving the items whole", async () => {
		const items = [{ commentary: "Agreed.", createdAt: "2026-09-09T05:17:11.004Z" }];
		const sent = serve({ items: { "harvestapi/linkedin-profile-comments": items } });

		expect(await scrapeLinkedinComments("sara-ahmed")).toEqual(items);
		expect(sent.at(0)?.body).toEqual({
			profiles: ["https://www.linkedin.com/in/sara-ahmed"],
			maxItems: 20,
			postedLimit: "year",
		});
	});
});

describe("parseAndSaveLinkedin", () => {
	beforeAll(() => {
		memoryDb();
	});

	/** A profile item, with a field we do not read. */
	const PROFILE = { publicIdentifier: "sara-ahmed", headline: "Engineer", followerCount: 812 };

	it("gives what screening reads, leaving out posts and comments with no text", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed" });
		const comment = {
			commentary: "Agreed.",
			createdAt: "2026-09-09T05:17:11.004Z",
			post: { content: "Payments at scale" },
		};

		const read = await parseAndSaveLinkedin({
			applicationId,
			fetchedAt: 1,
			profile: PROFILE,
			posts: [
				{ content: "How we shard Postgres", postedAt: { timestamp: NOW } },
				{ content: "  ", postedAt: { timestamp: NOW } },
			],
			comments: [comment, { ...comment, commentary: null }],
		});

		expect(read.profile).toMatchObject({ username: "sara-ahmed", headline: "Engineer" });
		expect(read.posts).toEqual([{ text: "How we shard Postgres", postedAt: NOW }]);
		expect(read.comments).toEqual([
			{ text: "Agreed.", postedAt: Date.parse(comment.createdAt), post: "Payments at scale" },
		]);
	});

	it("keeps every item in D1, the ones with no text too, replacing an earlier keep", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed" });
		const post = { content: "Hello", postedAt: { timestamp: NOW }, likes: 4 };
		const blank = { content: null, postedAt: { timestamp: NOW } };

		await parseAndSaveLinkedin({
			applicationId,
			fetchedAt: 1,
			profile: PROFILE,
			posts: [],
			comments: [],
		});
		await parseAndSaveLinkedin({
			applicationId,
			fetchedAt: 2,
			profile: PROFILE,
			posts: [post, blank],
			comments: [],
		});

		const kept = await models.linkedin.ofApplication(applicationId);
		expect(kept).toMatchObject({ fetchedAt: 2, profile: { username: "sara-ahmed", raw: PROFILE } });
		expect(kept?.posts).toEqual([
			{ text: "Hello", postedAt: NOW, raw: post },
			{ text: "", postedAt: NOW, raw: blank },
		]);
	});

	it("fails without retry on items in a shape we do not read, keeping nothing", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed" });

		const error = await parseAndSaveLinkedin({
			applicationId,
			fetchedAt: 1,
			profile: { publicIdentifier: "sara-ahmed", skills: "Go" },
			posts: [],
			comments: [],
		}).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "LinkedinPayloadChanged" });
		expect(await models.linkedin.ofApplication(applicationId)).toBeNull();
	});
});

describe("judgeLinkedin", () => {
	it("asks Clef about the profile, its photo and how it compares with the CV, and returns its answers with the text it read", async () => {
		const answers = {
			"timeline-match": { consistent: 0.8, "minor-differences": 0.2 },
			"titles-match": { consistent: 1 },
			"relationship-1": { teammate: 1 },
			"quality-1": { relevant: 1 },
			photo: { professional: 1 },
		};
		const sent = serve({ answers });

		const judged = await judgeLinkedin({
			brief,
			profile: profile({ recommendations: [recommendation("Mona")] }),
			posts: [],
			comments: [],
			cv,
			files: FILES,
		});

		const read = text(PROMPT);
		expect(text(FILES.questions)).not.toBeNull();
		if (read === null) throw new Error("the text Clef read should be kept");
		expect(judged).toEqual({
			answers,
			prompt: PROMPT,
			request: expect.objectContaining({
				model: "clef",
				prompt: PROMPT,
				inputTokens: tokens(read),
			}),
		});
		expect(read).toContain("# Job");
		expect(read).toContain(cv.text);
		expect(asked(sent).state).toBe(read);
		const clef = asked(sent);
		expect(clef.images).toEqual(["data:image/jpeg;base64,AQID"]);
		expect(Object.keys(clef.questions)).toEqual(Object.keys(answers));
	});

	it("leaves the photo unasked when it cannot be fetched as an image", async () => {
		const sent = serve({
			photo: new Response("<html>", { headers: { "content-type": "text/html" } }),
		});

		const judged = await judgeLinkedin({
			brief,
			profile: profile(),
			posts: [],
			comments: [],
			cv,
			files: FILES,
		});

		expect(judged.answers).not.toHaveProperty("photo");
		const clef = asked(sent);
		expect(clef.images).toEqual([]);
		expect(clef.questions).not.toHaveProperty("photo");
	});

	it("does not call Clef, nor keep a text, with nothing to ask", async () => {
		const sent = serve({});

		const judged = await judgeLinkedin({
			brief,
			profile: profile({ photo: null }),
			posts: [],
			comments: [],
			cv: null,
			files: UNASKED,
		});

		expect(judged).toEqual({ answers: {}, prompt: null, request: null });
		expect(text(UNASKED.prompt)).toBeNull();
		expect(sent).toEqual([]);
	});
});
