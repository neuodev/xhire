import { newUserId } from "@test/fixtures";
import { type Locale, newPostId, type PostId, type RevisionId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { Posts } from "@/models/posts";
import { MAX_TITLE_LENGTH, type Post, type PostAuthor, type PostText } from "@/schemas/posts";

const posts = new Posts();

/** An author as a published byline names them. */
function author(name: string): PostAuthor {
	return { id: newUserId(), name };
}

/** A second, in milliseconds. */
const SECOND_MS = 1000;

/** A day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** A slug no other test uses: "post-3f9a1b2c". */
function newSlug(): string {
	return `post-${crypto.randomUUID().slice(0, 8)}`;
}

/** The preview image every test's drafts show, by its key in xhire-assets. */
const IMAGE = "blog/tests/cover.png";

/** A draft that can be published, titled `title`. */
function text(title: string): PostText {
	return {
		title,
		description: "How we hire.",
		tags: ["Hiring"],
		image: IMAGE,
		body: `# ${title}\n\nWe hire.`,
	};
}

/** Starts a post as a fresh admin, under a fresh slug unless given one; it must start. */
async function start({
	slug = newSlug(),
	locale = "en",
}: {
	slug?: string;
	locale?: Locale;
} = {}): Promise<Post> {
	const post = await posts.create({
		slug,
		locale,
		title: "",
		description: "",
		userId: newUserId(),
	});
	if (post === "taken") throw new Error("a fresh slug should be free");
	return post;
}

/** Starts a post with a draft in each language given, ready to publish. */
async function written(...locales: Locale[]): Promise<Post> {
	const post = await start({ locale: locales.at(0) });
	for (const locale of locales)
		await posts.saveDraft({ id: post.id, locale, text: text(`In ${locale}`), userId: newUserId() });
	return post;
}

/** The post's draft rows, as the table holds them. */
function draftsOf(postId: PostId) {
	return db.selectFrom("postDrafts").selectAll().where("postId", "=", postId).execute();
}

/** The version a post was published as; it must have been. */
function revisionOf(post: Post): RevisionId {
	if (post.revisionId === null) throw new Error("the post should have been published");
	return post.revisionId;
}

/** Publishes the post; it must be published. */
async function publish(id: PostId, publishAt: number | null = null): Promise<Post> {
	const published = await posts.publish({ id, userId: newUserId(), publishAt, authors: [] });
	if (typeof published === "string") throw new Error(`the post should publish: ${published}`);
	return published;
}

describe("Posts.create", () => {
	it("starts an unpublished post by its starter, with its title and description in the language given", async () => {
		const userId = newUserId();
		const slug = newSlug();

		const post = await posts.create({
			slug,
			locale: "ar",
			title: "Hiring in a week",
			description: "How a week goes.",
			userId,
		});

		expect(post).toMatchObject({
			slug,
			revisionId: null,
			publishAt: null,
			authors: [userId],
			createdBy: userId,
			updatedBy: userId,
			drafts: {
				ar: {
					title: "Hiring in a week",
					description: "How a week goes.",
					tags: [],
					image: null,
					body: "",
					updatedBy: userId,
				},
			},
		});
		if (typeof post === "string") throw new Error("the post should be created");
		expect(await posts.get(post.id)).toEqual(post);
	});

	it("refuses a slug another post has, and writes nothing", async () => {
		const { slug } = await start();
		const before = await posts.list();

		expect(
			await posts.create({ slug, locale: "en", title: "", description: "", userId: newUserId() }),
		).toBe("taken");
		expect(await posts.list()).toHaveLength(before.length);
	});

	it("rejects a slug that is not lower-case words joined by hyphens, or a title too long", async () => {
		const fields = { locale: "en" as const, description: "", userId: newUserId() };

		await expect(posts.create({ ...fields, slug: "Hiring_In_Egypt", title: "" })).rejects.toThrow();
		await expect(
			posts.create({ ...fields, slug: newSlug(), title: "x".repeat(MAX_TITLE_LENGTH + 1) }),
		).rejects.toThrow();
	});
});

describe("Posts.get", () => {
	it("finds no post for an unknown id", async () => {
		expect(await posts.get(newPostId())).toBeNull();
	});
});

describe("Posts.saveDraft", () => {
	it("saves a language's draft, as the admin who saved it", async () => {
		const post = await start();
		const userId = newUserId();

		const saved = await posts.saveDraft({
			id: post.id,
			locale: "en",
			text: { ...text("Hiring in Egypt"), tags: [" Hiring ", "Egypt"] },
			userId,
		});

		expect(saved?.drafts.en).toMatchObject({
			title: "Hiring in Egypt",
			tags: ["Hiring", "Egypt"],
			updatedBy: userId,
		});
		expect(saved?.updatedBy).toBe(userId);
	});

	it("adds a language the post was not written in", async () => {
		const post = await start({ locale: "en" });

		const saved = await posts.saveDraft({
			id: post.id,
			locale: "ar",
			text: text("In Arabic"),
			userId: newUserId(),
		});

		expect(Object.keys(saved?.drafts ?? {}).sort()).toEqual(["ar", "en"]);
	});

	it("saves nothing for an unknown post", async () => {
		const id = newPostId();

		expect(
			await posts.saveDraft({ id, locale: "en", text: text("Lost"), userId: newUserId() }),
		).toBeNull();
		expect(await draftsOf(id)).toEqual([]);
	});

	it("rejects tags given twice", async () => {
		const post = await start();

		await expect(
			posts.saveDraft({
				id: post.id,
				locale: "en",
				text: { ...text("Twice"), tags: ["Hiring", "Hiring"] },
				userId: newUserId(),
			}),
		).rejects.toThrow();
	});
});

describe("Posts.removeDraft", () => {
	it("drops a language, as the admin", async () => {
		const post = await written("ar", "en");
		const userId = newUserId();

		const removed = await posts.removeDraft({ id: post.id, locale: "ar", userId });

		expect(Object.keys(removed?.drafts ?? {})).toEqual(["en"]);
		expect(removed?.updatedBy).toBe(userId);
	});

	it("keeps the post's last language, and does not count it as a change", async () => {
		const post = await start({ locale: "en" });

		expect(await posts.removeDraft({ id: post.id, locale: "en", userId: newUserId() })).toBeNull();
		expect(await posts.get(post.id)).toEqual(post);
	});

	it("removes nothing for a language the post is not written in, or an unknown post", async () => {
		const post = await start({ locale: "en" });

		expect(await posts.removeDraft({ id: post.id, locale: "ar", userId: newUserId() })).toBeNull();
		expect(
			await posts.removeDraft({ id: newPostId(), locale: "en", userId: newUserId() }),
		).toBeNull();
		expect(await posts.get(post.id)).toEqual(post);
	});
});

describe("Posts.setAuthors", () => {
	it("assigns the authors in the order given, as the user", async () => {
		const post = await start();
		const [first, second, userId] = [newUserId(), newUserId(), newUserId()];

		const assigned = await posts.setAuthors({ id: post.id, authors: [second, first], userId });

		expect(assigned).toMatchObject({ authors: [second, first], updatedBy: userId });
		expect((await posts.get(post.id))?.authors).toEqual([second, first]);
	});

	it("takes no authors at all", async () => {
		const post = await start();

		expect(
			(await posts.setAuthors({ id: post.id, authors: [], userId: newUserId() }))?.authors,
		).toEqual([]);
	});

	it("rejects an author given twice", async () => {
		const post = await start();
		const twice = newUserId();

		await expect(
			posts.setAuthors({ id: post.id, authors: [twice, twice], userId: newUserId() }),
		).rejects.toThrow();
	});

	it("assigns no unknown post's authors", async () => {
		expect(
			await posts.setAuthors({ id: newPostId(), authors: [], userId: newUserId() }),
		).toBeNull();
	});
});

describe("Posts.rename", () => {
	it("moves the post to another slug, as the admin", async () => {
		const post = await start();
		const slug = newSlug();
		const userId = newUserId();

		expect(await posts.rename({ id: post.id, slug, userId })).toMatchObject({
			slug,
			updatedBy: userId,
		});
	});

	it("keeps its own slug", async () => {
		const post = await start();

		expect(await posts.rename({ id: post.id, slug: post.slug, userId: newUserId() })).toMatchObject(
			{ slug: post.slug },
		);
	});

	it("refuses another post's slug", async () => {
		const post = await start();
		const other = await start();

		expect(await posts.rename({ id: post.id, slug: other.slug, userId: newUserId() })).toBe(
			"taken",
		);
	});

	it("renames no unknown post", async () => {
		expect(await posts.rename({ id: newPostId(), slug: newSlug(), userId: newUserId() })).toBe(
			"missing",
		);
	});
});

describe("Posts.publish", () => {
	it("publishes every language's draft as a revision, public now", async () => {
		const post = await written("ar", "en");
		const userId = newUserId();
		const before = Date.now();

		const published = await posts.publish({ id: post.id, userId, publishAt: null, authors: [] });

		if (typeof published === "string") throw new Error(published);
		expect(published.revisionId).not.toBeNull();
		expect(published.publishAt).toBeGreaterThanOrEqual(before);
		expect(published.updatedBy).toBe(userId);
		expect(await posts.revisions(post.id)).toEqual([
			{
				id: published.revisionId,
				postId: post.id,
				locales: ["ar", "en"],
				createdBy: userId,
				createdAt: published.updatedAt,
			},
		]);
	});

	it("names the authors given in the revision's byline, in their order", async () => {
		const post = await written("en");
		const byline = [author("Omar Nabil"), author("Galal Adel")];

		await posts.publish({ id: post.id, userId: newUserId(), publishAt: null, authors: byline });

		expect((await posts.findPublished(post.slug))?.authors).toEqual(byline);
	});

	it("keeps the date it was first published at when published again", async () => {
		const post = await written("en");
		const first = await publish(post.id);

		const again = await publish(post.id);

		expect(again.publishAt).toBe(first.publishAt);
		expect(again.revisionId).not.toBe(first.revisionId);
		expect(await posts.revisions(post.id)).toHaveLength(2);
	});

	it("schedules the post for the time given", async () => {
		const post = await written("en");
		const monday = Date.now() + 3 * DAY_MS;

		expect((await publish(post.id, monday)).publishAt).toBe(monday);
	});

	it("refuses a draft with no body beyond spaces, or no preview image", async () => {
		for (const missing of [{ body: "  \n" }, { image: null }]) {
			const post = await written("ar", "en");
			await posts.saveDraft({
				id: post.id,
				locale: "ar",
				text: { ...text("In ar"), ...missing },
				userId: newUserId(),
			});

			expect(
				await posts.publish({ id: post.id, userId: newUserId(), publishAt: null, authors: [] }),
			).toBe("incomplete");
			expect(await posts.revisions(post.id)).toEqual([]);
		}
	});

	it("publishes no unknown post", async () => {
		expect(
			await posts.publish({
				id: newPostId(),
				userId: newUserId(),
				publishAt: null,
				authors: [],
			}),
		).toBe("missing");
	});
});

describe("Posts.unpublish", () => {
	it("takes the post off the blog, keeping its drafts and revisions", async () => {
		const post = await written("en");
		await publish(post.id);

		const unpublished = await posts.unpublish({ id: post.id, userId: newUserId() });

		expect(unpublished).toMatchObject({ revisionId: null, publishAt: null });
		expect(unpublished?.drafts.en?.title).toBe("In en");
		expect(await posts.revisions(post.id)).toHaveLength(1);
		expect(await posts.findPublished(post.slug)).toBeNull();
	});

	it("unpublishes no unknown post", async () => {
		expect(await posts.unpublish({ id: newPostId(), userId: newUserId() })).toBeNull();
	});
});

describe("Posts.remove", () => {
	it("deletes the post, its drafts and its revisions", async () => {
		const post = await written("en");
		await publish(post.id);

		expect(await posts.remove(post.id)).toBe(true);
		expect(await posts.get(post.id)).toBeNull();
		expect(await posts.revisions(post.id)).toEqual([]);
		expect(await draftsOf(post.id)).toEqual([]);
	});

	it("deletes no unknown post", async () => {
		expect(await posts.remove(newPostId())).toBe(false);
	});
});

describe("Posts.restore", () => {
	it("replaces the drafts with a revision's, dropping the languages it did not have", async () => {
		const post = await written("en");
		const first = await publish(post.id);
		await posts.saveDraft({
			id: post.id,
			locale: "en",
			text: text("Rewritten"),
			userId: newUserId(),
		});
		await posts.saveDraft({ id: post.id, locale: "ar", text: text("Added"), userId: newUserId() });
		const userId = newUserId();

		const restored = await posts.restore({
			id: post.id,
			revisionId: revisionOf(first),
			userId,
		});

		expect(Object.keys(restored?.drafts ?? {})).toEqual(["en"]);
		expect(restored?.drafts.en).toMatchObject({
			title: "In en",
			tags: ["Hiring"],
			updatedBy: userId,
		});
		// The public still reads what was live.
		expect(restored?.revisionId).toBe(first.revisionId);
	});

	it("assigns the authors the revision's byline named, in its order", async () => {
		const post = await written("en");
		const byline = [author("Omar Nabil"), author("Galal Adel")];
		const published = await posts.publish({
			id: post.id,
			userId: newUserId(),
			publishAt: null,
			authors: byline,
		});
		if (typeof published === "string") throw new Error(published);
		await posts.setAuthors({ id: post.id, authors: [newUserId()], userId: newUserId() });

		const restored = await posts.restore({
			id: post.id,
			revisionId: revisionOf(published),
			userId: newUserId(),
		});

		expect(restored?.authors).toEqual(byline.map(({ id }) => id));
	});

	it("restores no other post's revision, and leaves the drafts as they are", async () => {
		const post = await written("en");
		const other = await written("en");
		const theirs = await publish(other.id);
		const before = await posts.get(post.id);

		expect(
			await posts.restore({
				id: post.id,
				revisionId: revisionOf(theirs),
				userId: newUserId(),
			}),
		).toBeNull();
		expect(await posts.get(post.id)).toEqual(before);
	});
});

describe("Posts.tags", () => {
	it("lists every tag the drafts use, by language, each once, in order", async () => {
		const first = await written("en");
		const second = await written("ar", "en");
		const tagged = (title: string, tags: string[]) => ({ ...text(title), tags });
		const [zebra, apple] = [`Zebra ${newSlug()}`, `Apple ${newSlug()}`];
		await posts.saveDraft({
			id: first.id,
			locale: "en",
			text: tagged("One", [zebra, apple]),
			userId: newUserId(),
		});
		await posts.saveDraft({
			id: second.id,
			locale: "en",
			text: tagged("Two", [apple]),
			userId: newUserId(),
		});
		await posts.saveDraft({
			id: second.id,
			locale: "ar",
			text: tagged("Three", [zebra]),
			userId: newUserId(),
		});

		const tags = await posts.tags();

		expect(tags.en.filter((tag) => [zebra, apple].includes(tag))).toEqual([apple, zebra]);
		expect(tags.ar).toContain(zebra);
		expect(tags.ar).not.toContain(apple);
	});
});

describe("Posts.list", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("lists every post, the last changed first, with its titles and whether it changed", async () => {
		// A second between writes, so none shares a millisecond with the one before.
		vi.useFakeTimers({ toFake: ["Date"] });
		const start = Date.now();
		const draft = await written("ar", "en");
		vi.setSystemTime(start + SECOND_MS);
		const live = await written("en");
		vi.setSystemTime(start + 2 * SECOND_MS);
		await publish(live.id);
		vi.setSystemTime(start + 3 * SECOND_MS);
		await posts.saveDraft({ id: live.id, locale: "en", text: text("Edited"), userId: newUserId() });

		const listed = (await posts.list()).filter(({ id }) => [draft.id, live.id].includes(id));

		expect(listed.map(({ id }) => id)).toEqual([live.id, draft.id]);
		expect(listed.at(1)).toMatchObject({
			titles: { ar: "In ar", en: "In en" },
			revisionId: null,
			revisedAt: null,
		});
		const edited = listed.at(0);
		expect(edited?.titles).toEqual({ en: "Edited" });
		expect(edited?.draftedAt).toBeGreaterThan(edited?.revisedAt ?? Number.POSITIVE_INFINITY);
	});
});

describe("Posts.published", () => {
	it("lists the published posts, the latest to go public first, scheduled ones too", async () => {
		const older = await written("en");
		const newer = await written("ar", "en");
		const scheduled = await written("en");
		const unpublished = await written("en");
		const now = Date.now();
		await publish(older.id, now - DAY_MS);
		await publish(newer.id, now);
		await publish(scheduled.id, now + DAY_MS);
		const ours = [older, newer, scheduled, unpublished].map(({ id }) => id);

		const listed = (await posts.published()).filter(({ id }) => ours.includes(id));

		expect(listed.map(({ id }) => id)).toEqual([scheduled.id, newer.id, older.id]);
		expect(listed.at(1)?.texts).toEqual({
			ar: { title: "In ar", description: "How we hire.", tags: ["Hiring"], image: IMAGE },
			en: { title: "In en", description: "How we hire.", tags: ["Hiring"], image: IMAGE },
		});
	});

	it("shows the live revision, not the drafts saved since", async () => {
		const post = await written("en");
		await publish(post.id);
		await posts.saveDraft({
			id: post.id,
			locale: "en",
			text: text("Unpublished edit"),
			userId: newUserId(),
		});

		const listed = (await posts.published()).find(({ id }) => id === post.id);

		expect(listed?.texts.en?.title).toBe("In en");
	});
});

describe("Posts.findPublished", () => {
	it("finds the published post at the slug, with its bodies", async () => {
		const post = await written("en");
		const published = await publish(post.id);

		expect(await posts.findPublished(post.slug)).toEqual({
			id: post.id,
			slug: post.slug,
			publishAt: published.publishAt,
			revisedAt: published.updatedAt,
			authors: [],
			texts: { en: text("In en") },
		});
	});

	it("finds no unpublished post, nor an unknown slug", async () => {
		const post = await written("en");

		expect(await posts.findPublished(post.slug)).toBeNull();
		expect(await posts.findPublished(newSlug())).toBeNull();
	});
});
