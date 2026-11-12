import "server-only";

import { LOCALES, type Locale, type PostId, type UserId } from "@xhire/common";
import { type Post, type PostAuthor, PostAuthorSchema, type PostText } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { updateTag } from "next/cache";
import { z } from "zod";

import { bylineOf } from "@/blog/authors";
import { isReady, type PostProblems, postProblems } from "@/blog/publish";
import { type LivePost, liveOf, type PostForm } from "@/components/posts/schema";
import { BLOG_TAG } from "@/server/blog";
import { readPeople } from "@/server/people";

/**
 * Writing the blog's posts, as a member of management: saving what an editor holds, publishing,
 * unpublishing and deleting, each expiring the blog's cache (BLOG_TAG) when the public reads
 * something new. Shared by the editor's actions (server/posts.ts), which check the member's
 * session first, and the Micropub endpoint (server/micropub.ts), which checks their token: so
 * nothing here checks who is asking, and none of it is a server action. A post that does not exist
 * is "missing", for each caller to answer its own way (a 404 page, a Micropub error).
 */

/**
 * Saves the post as an editor holds it, as the member: its slug, its authors, each language's
 * draft, and the languages it no longer has, writing only what changed. The public reads none of
 * the drafts until the post is published; a published post's new slug moves it on the blog at
 * once. "taken" when another post has the slug, and nothing else is saved; "missing" when the post
 * was deleted in between.
 *   only the English title changed → one saveDraft, null
 *   { slug: "hiring" }, another post's slug → "taken", nothing written
 */
export async function savePostAs({
	post,
	form,
	userId,
}: {
	post: Post;
	form: PostForm;
	userId: UserId;
}): Promise<"taken" | "missing" | null> {
	/**
	 * The slug first: when another post has it, nothing else is saved, so the editor can show the
	 * one problem and the writer pick another slug before saving the rest.
	 */
	const renamed = await renameIfChanged({ post, slug: form.slug, userId });
	if (renamed !== null) return renamed;

	/** Then the authors, each language's changed draft, and the languages dropped, in that order. */
	await setAuthorsIfChanged({ post, authors: form.authors, userId });
	await saveChangedDrafts({ post, texts: form.texts, userId });
	await removeDroppedDrafts({ post, texts: form.texts, userId });
	return null;
}

/**
 * Moves the post to the slug when it is not the one it has. A published post moves on the blog at
 * once, so the blog's cache is expired; a draft's slug is nobody's business yet.
 *   { slug: "hiring" } on "hiring"                   → nothing written, null
 *   { slug: "hiring-in-egypt" } on "hiring", live    → renamed, cache expired, null
 *   { slug: "hiring-in-egypt" } on "hiring", a draft → renamed, null
 *   another post's slug                              → "taken"
 */
async function renameIfChanged({
	post,
	slug,
	userId,
}: {
	post: Post;
	slug: string;
	userId: UserId;
}): Promise<"taken" | "missing" | null> {
	if (slug === post.slug) return null;
	const renamed = await models.posts.rename({ id: post.id, slug, userId });
	if (renamed === "missing" || renamed === "taken") return renamed;
	if (renamed.revisionId !== null) updateTag(BLOG_TAG);
	return null;
}

/**
 * Assigns the authors when they are not the post's, in order: the byline names them in it, so the
 * same people reordered are a change too. The public reads them once it is published again, so
 * the cache stays.
 *   ["user_2a…"] on ["user_2a…"]                          → nothing written
 *   ["user_9f…", "user_2a…"] on ["user_2a…", "user_9f…"] → assigned
 */
async function setAuthorsIfChanged({
	post,
	authors,
	userId,
}: {
	post: Post;
	authors: UserId[];
	userId: UserId;
}): Promise<void> {
	if (JSON.stringify(authors) === JSON.stringify(post.authors)) return;
	await models.posts.setAuthors({ id: post.id, authors, userId });
}

/**
 * Saves each language's text that is not what its draft holds already (a language new to the post
 * among them), one after another, as the drafts' saves touch the post's row.
 *   texts { en: <edited>, ar: <as saved> } → saveDraft for en only
 *   texts { en: …, ar: <new> } on a post in en → saveDraft for ar, adding it
 */
async function saveChangedDrafts({
	post,
	texts,
	userId,
}: {
	post: Post;
	texts: PostForm["texts"];
	userId: UserId;
}): Promise<void> {
	/**
	 * Every language whose text changed, with its text, in LOCALES' order.
	 *   { en: <edited>, ar: <as saved> } → [{ locale: "en", text: <edited> }]
	 */
	const changed = LOCALES.flatMap((locale) => {
		const text = texts[locale];
		if (text === undefined || sameText(text, post.drafts[locale])) return [];
		return [{ locale, text }];
	});

	for (const { locale, text } of changed)
		await models.posts.saveDraft({ id: post.id, locale, text, userId });
}

/**
 * Removes each language's draft the post has and the texts no longer do, one after another. What
 * the post published in it stays public until it is published again.
 *   texts { en: … } on a post in en and ar → removeDraft for ar
 */
async function removeDroppedDrafts({
	post,
	texts,
	userId,
}: {
	post: Post;
	texts: PostForm["texts"];
	userId: UserId;
}): Promise<void> {
	/**
	 * Every language the post has a draft in and the texts have none for.
	 *   texts { en: … }, drafts { en: …, ar: … } → ["ar"]
	 */
	const dropped = LOCALES.filter(
		(locale) => texts[locale] === undefined && post.drafts[locale] !== undefined,
	);

	for (const locale of dropped) await models.posts.removeDraft({ id: post.id, locale, userId });
}

/**
 * Whether a language's text is what its draft holds already; never for a language it lacks.
 *   ({ title: "Hiring", … }, { title: "Hiring", …, updatedAt: … }) → true
 *   ({ title: "Hiring in Egypt", … }, { title: "Hiring", … })      → false
 *   ({ title: "Hiring", … }, undefined)                             → false
 */
function sameText(text: PostText, draft: PostText | undefined): boolean {
	if (draft === undefined) return false;
	return JSON.stringify(text) === JSON.stringify(textOf(draft));
}

/**
 * A draft's text, without who saved it when, its fields in PostText's order, so two texts compare
 * as JSON.
 *   { title, description, tags, image, body, updatedBy, updatedAt } → { title, description, tags, image, body }
 */
function textOf({ title, description, tags, image, body }: PostText): PostText {
	return { title, description, tags, image, body };
}

/**
 * Each language's draft text, by locale, without who saved it when; none for a language the post
 * is not written in.
 *   drafts { en: { title: "Hiring", …, updatedAt: … } } → { en: { title: "Hiring", … } }
 */
export function draftTexts(post: Post): Partial<Record<Locale, PostText>> {
	return Object.fromEntries(
		LOCALES.flatMap((locale): [Locale, PostText][] => {
			const draft = post.drafts[locale];
			if (draft === undefined) return [];
			return [[locale, textOf(draft)]];
		}),
	);
}

/**
 * When a post goes public, as Publish asks:
 *   keep    at the date it was first published, or now the first time (Publish, Publish changes)
 *   now     now, a scheduled post too (Publish now)
 *   a time  at that moment, ms since the epoch: later than now schedules it (Schedule…)
 */
export const WhenSchema = z.union([z.enum(["keep", "now"]), z.number().int()]);

/** When a post goes public (WhenSchema). */
export type When = z.infer<typeof WhenSchema>;

/** What publishing gives: the post as the public now reads it, or what stopped it. */
export type Publishing =
	| { published: true; live: LivePost }
	| { published: false; problems: PostProblems };

/**
 * Publishes the post as its drafts stand, as the member, going public when asked (`when`): the
 * public reads every language of it at once, by its authors as they are named now (byline), and
 * the blog's cache is expired, so the next visit shows it, or hides it until its time. What stops
 * it instead (postProblems: a field a language lacks, a problem in its MDX) is given back, and
 * nothing is published. "missing" when the post was deleted in between.
 *   all ready, "keep"      → { published: true, live: { slug: "hiring-in-egypt", publishAt, … } }
 *   all ready, next Monday → { published: true, live: { …, publishAt: <next Monday> } }
 *   no image               → { published: false, problems: { en: { missing: ["image"], mdx: [] } } }
 */
export async function publishPostAs({
	post,
	when,
	userId,
}: {
	post: Post;
	when: When;
	userId: UserId;
}): Promise<Publishing | "missing"> {
	/**
	 * What stops each language from being published, given back before anything is written.
	 *   en with no preview image → { en: { missing: ["image"], mdx: [] } }, not published
	 */
	const problems = postProblems(draftTexts(post));
	if (!isReady(problems)) return { published: false, problems };

	/** The new revision, dated as asked, under the byline the authors have now. */
	const published = await models.posts.publish({
		id: post.id,
		userId,
		publishAt: publishMoment(when),
		authors: await byline(post.authors),
	});
	if (published === "missing") return "missing";

	/**
	 * postProblems checked what publish checks, and more: only a draft emptied in between, by
	 * another writer, gets here, and publishing again shows what it lacks.
	 */
	if (published === "incomplete") throw new Error("A draft changed while the post was published");

	/** The blog's cache expired, so its next visit reads the new version, and the editor's view of it. */
	updateTag(BLOG_TAG);
	const live = liveOf(published);
	if (live === null) throw new Error("A post just published has no live revision");
	return { published: true, live };
}

/**
 * The moment the model publishes at for `when`: null keeps the post's date (see Posts.publish).
 *   "keep"        → null
 *   "now"         → Date.now(), e.g. 1767225600000
 *   1767830400000 → 1767830400000
 */
function publishMoment(when: When): number | null {
	if (when === "keep") return null;
	if (when === "now") return Date.now();
	return when;
}

/**
 * The byline a post publishes with: its authors, in order, by the names Clerk has for them now.
 * One Clerk no longer knows, or who has no name there, is left out (bylineOf). No authors, no
 * call.
 *   ["user_2a…", "user_9f…"], the second deleted from Clerk → [{ id: "user_2a…", name: "Galal Ali" }]
 */
async function byline(authors: UserId[]): Promise<PostAuthor[]> {
	const people = await readPeople(authors);
	return bylineOf(authors, people).map((author) => PostAuthorSchema.parse(author));
}

/**
 * Takes the post off the blog, as the member, keeping its drafts and every version it was
 * published as, and expires the blog's cache, so the next visit no longer finds it. "missing"
 * when there is no such post.
 */
export async function unpublishPostAs({
	id,
	userId,
}: {
	id: PostId;
	userId: UserId;
}): Promise<"missing" | null> {
	const unpublished = await models.posts.unpublish({ id, userId });
	if (unpublished === null) return "missing";
	updateTag(BLOG_TAG);
	return null;
}

/**
 * Deletes the post, its drafts and every version it was published as, for good, and expires the
 * blog's cache. Its images stay in xhire-assets, as another post may show them. "missing" when
 * there was no such post.
 */
export async function deletePostAs(id: PostId): Promise<"missing" | null> {
	const removed = await models.posts.remove(id);
	if (!removed) return "missing";
	updateTag(BLOG_TAG);
	return null;
}
