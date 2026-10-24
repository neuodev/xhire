"use server";

import { LOCALES, type Locale, type UserId } from "@xhire/common";
import {
	type Post,
	type PostAuthor,
	PostAuthorSchema,
	type PostRevision,
	type PostText,
} from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { updateTag } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { bylineOf } from "@/blog/authors";
import {
	BLOG_ASSETS,
	type ImageProblem,
	imageKey,
	imageProblem,
	type LibraryImage,
} from "@/blog/images";
import { isReady, type PostProblems, postProblems } from "@/blog/publish";
import {
	type LivePost,
	liveOf,
	NewPostSchema,
	type PostForm,
	PostFormSchema,
	toPostForm,
} from "@/components/posts/schema";
import { BLOG_TAG } from "@/server/blog";
import { publicBucket } from "@/server/bucket";
import { readPeople } from "@/server/people";

/**
 * Management's actions on the blog's posts, from /admin/blog. Every export of a "use server" file
 * is a public endpoint the browser can call, so each checks the caller is in management, and
 * nothing else is exported from here. One that changes what the public reads expires the blog's
 * cache (BLOG_TAG), so the next visit reads it again; a draft's changes stay out of it until the
 * post is published.
 */

/**
 * Starts a post at the slug, with the first language's title and description, as the writer, and
 * gives its id: the new post page's first save, which savePost then completes. "taken" when
 * another post has the slug.
 *   { slug: "hiring-in-egypt", locale: "en", title: "Hiring in Egypt", description: "" }
 *   → { id: "3f9a…" }
 *   { slug: "hiring-in-egypt", … } while another post is at it → "taken"
 */
export async function createPost({ form }: { form: unknown }): Promise<{ id: string } | "taken"> {
	const userId = await requireManagement();

	/**
	 * The form as the browser sent it, checked again here: an endpoint takes anything.
	 *   { slug: "Hiring In Egypt", … } → throws (slug.invalid)
	 */
	const { slug, locale, title, description } = NewPostSchema.parse(form);

	/** The post, in its one language; "taken" passes on as it is, so the editor marks the slug. */
	const post = await models.posts.create({ slug, locale, title, description, userId });
	if (post === "taken") return "taken";
	return { id: post.id };
}

/**
 * Saves the post as its editor holds it, as the writer: its slug, its authors, each language's
 * draft, and the languages it no longer has, writing only what changed. The public reads none of
 * the drafts until the post is published; a published post's new slug moves it on the blog at
 * once, and its old address stops working. "taken" when another post has the slug, and nothing
 * else is saved. A post that does not exist is a 404.
 *   only the English title changed → one saveDraft, null
 *   { slug: "hiring" }, another post's slug → "taken", nothing written
 */
export async function savePost({
	id,
	form,
}: {
	id: string;
	form: unknown;
}): Promise<"taken" | null> {
	const userId = await requireManagement();

	/**
	 * The form, checked again here, and the post as it is stored, to compare it with; a 404 for a
	 * post that does not exist (deleted in another tab).
	 */
	const { slug, authors, texts } = PostFormSchema.parse(form);
	const post = await models.posts.get(z.uuid().parse(id));
	if (post === null) notFound();

	/**
	 * The slug first: when another post has it, nothing else is saved, so the editor can show the
	 * one problem and the writer pick another slug before saving the rest.
	 */
	if ((await renameIfChanged({ post, slug, userId })) === "taken") return "taken";

	/** Then the authors, each language's changed draft, and the languages dropped, in that order. */
	await setAuthorsIfChanged({ post, authors, userId });
	await saveChangedDrafts({ post, texts, userId });
	await removeDroppedDrafts({ post, texts, userId });
	return null;
}

/**
 * Moves the post to the form's slug when it is not the one it has. A published post moves on the
 * blog at once, so the blog's cache is expired; a draft's slug is nobody's business yet. "taken"
 * when another post has it; a post deleted in between is a 404.
 *   { slug: "hiring" } on "hiring"                   → nothing written, null
 *   { slug: "hiring-in-egypt" } on "hiring", live    → renamed, cache expired, null
 *   { slug: "hiring-in-egypt" } on "hiring", a draft → renamed, null
 */
async function renameIfChanged({
	post,
	slug,
	userId,
}: {
	post: Post;
	slug: string;
	userId: UserId;
}): Promise<"taken" | null> {
	if (slug === post.slug) return null;
	const renamed = await models.posts.rename({ id: post.id, slug, userId });
	if (renamed === "missing") notFound();
	if (renamed === "taken") return "taken";
	if (renamed.revisionId !== null) updateTag(BLOG_TAG);
	return null;
}

/**
 * Assigns the form's authors when they are not the post's, in order: the byline names them in
 * it, so the same people reordered are a change too. The public reads them once it is published
 * again, so the cache stays.
 *   ["user_2a…"] on ["user_2a…"]                → nothing written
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
 * Saves each language's text the form holds that is not what its draft holds already (a language
 * new to the post among them), one after another, as the drafts' saves touch the post's row.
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
 * Removes each language's draft the post has and the form no longer does, one after another.
 * What the post published in it stays public until it is published again.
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
	 * Every language the post has a draft in and the form has no text for.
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
function draftTexts(post: Post): Partial<Record<Locale, PostText>> {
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
const WhenSchema = z.union([z.enum(["keep", "now"]), z.number().int()]);

/**
 * Publishes the post as its drafts stand, as the writer, going public when asked (`when`, see
 * WhenSchema): the public reads every language of it at once, by its authors as they are named
 * now (byline), and the blog's cache is expired, so the next visit shows it, or hides it until
 * its time. What stops it instead (postProblems: a field a language lacks, a problem in its MDX)
 * is given back, and nothing is published. A post that does not exist is a 404.
 *   all ready, "keep"      → { published: true, live: { slug: "hiring-in-egypt", publishAt, … } }
 *   all ready, next Monday → { published: true, live: { …, publishAt: <next Monday> } }
 *   no image               → { published: false, problems: { en: { missing: ["image"], mdx: [] } } }
 */
export async function publishPost({
	id,
	when,
}: {
	id: string;
	when: "keep" | "now" | number;
}): Promise<{ published: true; live: LivePost } | { published: false; problems: PostProblems }> {
	const userId = await requireManagement();

	/** When to go public, checked, and the post as it is stored; a 404 for one that does not exist. */
	const at = WhenSchema.parse(when);
	const post = await models.posts.get(z.uuid().parse(id));
	if (post === null) notFound();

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
		publishAt: publishMoment(at),
		authors: await byline(post.authors),
	});
	if (published === "missing") notFound();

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
function publishMoment(when: z.infer<typeof WhenSchema>): number | null {
	if (when === "keep") return null;
	if (when === "now") return Date.now();
	return when;
}

/**
 * Takes the post off the blog, as the writer, keeping its drafts and every version it was
 * published as, and expires the blog's cache, so the next visit no longer finds it. A post that
 * does not exist is a 404.
 */
export async function unpublishPost({ id }: { id: string }): Promise<null> {
	const userId = await requireManagement();

	/** The post unpublished; null when there is no such post. */
	const unpublished = await models.posts.unpublish({ id: z.uuid().parse(id), userId });
	if (unpublished === null) notFound();

	/** The blog's cache expired, so the next visit no longer lists it. */
	updateTag(BLOG_TAG);
	return null;
}

/**
 * Deletes the post, its drafts and every version it was published as, for good, and expires the
 * blog's cache. Its images stay in xhire-assets, as another post may show them. A post that does
 * not exist is a 404. The caller goes back to the list itself: a redirect from here would leave
 * it waiting on an answer that never comes.
 */
export async function deletePost({ id }: { id: string }): Promise<null> {
	await requireManagement();

	/** The post removed; false when there was no such post. */
	if (!(await models.posts.remove(z.uuid().parse(id)))) notFound();

	/** The blog's cache expired, in case it was published. */
	updateTag(BLOG_TAG);
	return null;
}

/**
 * Every version the post was published as, the newest first, for its history: when, by whom, in
 * which languages. None for a post never published; a post that does not exist has none either.
 */
export async function listRevisions({ id }: { id: string }): Promise<PostRevision[]> {
	await requireManagement();
	return models.posts.revisions(z.uuid().parse(id));
}

/**
 * Puts a version the post was published as back into its drafts and authors, as the writer,
 * and gives the post as its editor now opens it. What was in the drafts goes; the public reads
 * what it read until the post is published again. A post that does not exist, or a version of
 * another post, is a 404.
 */
export async function restoreRevision({
	id,
	revisionId,
}: {
	id: string;
	revisionId: string;
}): Promise<PostForm> {
	const userId = await requireManagement();

	/** The version restored; null for an unknown post, or a version of another one. */
	const restored = await models.posts.restore({
		id: z.uuid().parse(id),
		revisionId: z.uuid().parse(revisionId),
		userId,
	});
	if (restored === null) notFound();
	return toPostForm(restored);
}

/**
 * The byline a post publishes with: its authors, in order, by the names Clerk has for them now.
 * One Clerk no longer knows, or who has no name there, is left out (bylineOf). No authors, no
 * call.
 *   ["user_2a…", "user_9f…"], the second deleted from Clerk → [{ id: "user_2a…", name: "Sara Ali" }]
 */
async function byline(authors: UserId[]): Promise<PostAuthor[]> {
	const people = await readPeople(authors);
	return bylineOf(authors, people).map((author) => PostAuthorSchema.parse(author));
}

/**
 * How long a browser or Cloudflare keeps an uploaded image, in seconds: a year, the most HTTP
 * caches honour. An image's key is new for every upload, so what is at an address never changes.
 *   365 × 24 × 60 × 60 = 31,536,000 s
 */
const IMAGE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/**
 * Uploads an image for a post (its preview image, or a picture in its text) to xhire-assets, as
 * the writer, and gives its key; what is wrong with it otherwise. A post that does not exist is a
 * 404. The form sends the post's id as `postId` and the file as `image`:
 *   a 200 KB PNG for post 3f9a… → { key: "blog/3f9a…/8c2e….png" }
 *   a PDF                       → "image-type"
 */
export async function uploadImage(data: FormData): Promise<{ key: string } | ImageProblem> {
	await requireManagement();

	/**
	 * The form's post id and file, checked, and what is wrong with the file, before the post is
	 * read: a 7 MB PNG is "image-size" whatever post it is for.
	 */
	const postId = z.uuid().parse(data.get("postId"));
	const image = z.instanceof(File).parse(data.get("image"));
	const problem = imageProblem(image);
	if (problem !== null) return problem;
	if ((await models.posts.get(postId)) === null) notFound();

	/** The image, under a new key in the post's folder. */
	const key = imageKey({ postId, type: image.type });
	await storeImage({ key, image });
	return { key };
}

/**
 * Puts the image in xhire-assets at `key`: served as its type, cached for good (its key is never
 * reused), and named as it was uploaded, for the library to find it by.
 *   { key: "blog/3f9a…/8c2e….png", image: team photo.png } → Content-Type image/png,
 *   Cache-Control "public, max-age=31536000, immutable", name "team%20photo.png"
 */
async function storeImage({ key, image }: { key: string; image: File }): Promise<void> {
	await publicBucket().put(key, await image.arrayBuffer(), {
		httpMetadata: {
			contentType: image.type,
			cacheControl: `public, max-age=${IMAGE_MAX_AGE_SECONDS}, immutable`,
		},
		/**
		 * Its name, percent-encoded, as R2 keeps metadata as headers, which take ASCII only (an
		 * Arabic file name); nameOf decodes it.
		 *   "team photo.png" → "team%20photo.png"
		 */
		customMetadata: { name: encodeURIComponent(image.name) },
	});
}

/** The most images the library lists at once: R2's most per listing, far more than we upload. */
const LIBRARY_LIMIT = 1000;

/**
 * Every image uploaded for the blog's posts, any post's, newest first, as the editor's image
 * library lists them to embed again: each by its key and the name it was uploaded under (its
 * key's file name for one uploaded before names were kept).
 *   → [{ key: "blog/3f9a…/8c2e….png", name: "team photo.png", uploadedAt: 1767225600000 }, …]
 */
export async function listImages(): Promise<LibraryImage[]> {
	await requireManagement();

	/** Every object under the blog's folder, with the name each was uploaded under. */
	const listed = await publicBucket().list({
		prefix: BLOG_ASSETS,
		include: ["customMetadata"],
		limit: LIBRARY_LIMIT,
	});

	/**
	 * Each as the library shows it, the latest upload first.
	 *   uploaded Jan 2nd, Jan 1st, Jan 3rd → Jan 3rd, Jan 2nd, Jan 1st
	 */
	return listed.objects.map(libraryImage).sort((a, b) => b.uploadedAt - a.uploadedAt);
}

/**
 * An object in xhire-assets, as the library lists it: its key, its name, and when it was
 * uploaded, in ms since the epoch.
 *   { key: "blog/3f9a…/8c2e….png", uploaded: 2026-01-01T00:00Z, … }
 *   → { key: "blog/3f9a…/8c2e….png", name: "team photo.png", uploadedAt: 1767225600000 }
 */
function libraryImage(object: R2Object): LibraryImage {
	return { key: object.key, name: nameOf(object), uploadedAt: object.uploaded.getTime() };
}

/**
 * The name an image was uploaded under, else its key's file name.
 *   { key: "blog/3f9a…/8c2e….png", customMetadata: { name: "team%20photo.png" } } → "team photo.png"
 *   { key: "blog/3f9a…/8c2e….png", customMetadata: {} }                          → "8c2e….png"
 */
function nameOf(object: R2Object): string {
	const name = object.customMetadata?.name;
	if (name !== undefined) return decodeURIComponent(name);

	/** What follows the key's last slash: "blog/3f9a…/8c2e….png" → "8c2e….png". */
	return object.key.slice(object.key.lastIndexOf("/") + 1);
}
