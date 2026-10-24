"use server";

import { LOCALES, type Locale, type UserId } from "@xhire/common";
import { type PostAuthor, PostAuthorSchema, type PostText } from "@xhire/db/schemas";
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
import { NewPostSchema, PostFormSchema } from "@/components/posts/schema";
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
 */
export async function createPost({ form }: { form: unknown }): Promise<{ id: string } | "taken"> {
	const userId = await requireManagement();
	const { slug, locale, title, description } = NewPostSchema.parse(form);
	const post = await models.posts.create({ slug, locale, title, description, userId });
	if (post === "taken") return "taken";
	return { id: post.id };
}

/**
 * Saves the post as its editor holds it, as the writer: its slug, its authors, each language's
 * draft, and the languages it no longer has, writing only what changed. The public reads none of the drafts
 * until the post is published; a published post's new slug moves it on the blog at once, and
 * its old address stops working. "taken" when another post has the slug, and nothing else is
 * saved. A post that does not exist is a 404.
 */
export async function savePost({
	id,
	form,
}: {
	id: string;
	form: unknown;
}): Promise<"taken" | null> {
	const userId = await requireManagement();
	const { slug, authors, texts } = PostFormSchema.parse(form);
	const post = await models.posts.get(z.uuid().parse(id));
	if (post === null) notFound();

	if (slug !== post.slug) {
		const renamed = await models.posts.rename({ id: post.id, slug, userId });
		if (renamed === "missing") notFound();
		if (renamed === "taken") return "taken";
		if (renamed.revisionId !== null) updateTag(BLOG_TAG);
	}
	if (JSON.stringify(authors) !== JSON.stringify(post.authors))
		await models.posts.setAuthors({ id: post.id, authors, userId });
	for (const locale of LOCALES) {
		const text = texts[locale];
		const draft = post.drafts[locale];
		if (text !== undefined && !sameText(text, draft))
			await models.posts.saveDraft({ id: post.id, locale, text, userId });
	}
	for (const locale of LOCALES) {
		if (texts[locale] === undefined && post.drafts[locale] !== undefined)
			await models.posts.removeDraft({ id: post.id, locale, userId });
	}
	return null;
}

/** Whether a language's text is what its draft holds already; never for a language it lacks. */
function sameText(text: PostText, draft: PostText | undefined): boolean {
	if (draft === undefined) return false;
	return JSON.stringify(text) === JSON.stringify(textOf(draft));
}

/** A draft's text, without who saved it when. */
function textOf({ title, description, tags, image, body }: PostText): PostText {
	return { title, description, tags, image, body };
}

/**
 * Publishes the post as its drafts stand, as the writer: the public reads every language of it
 * at once, at the date it was first published (or now, the first time), by its authors as they
 * are named now (byline), and the blog's cache is expired, so the next visit shows it. What
 * stops it instead (postProblems: a field a language lacks, a problem in its MDX) is given back,
 * and nothing is published. A post that does not exist is a 404.
 *   all ready → { published: true, slug: "hiring-in-egypt" }
 *   no image  → { published: false, problems: { en: { missing: ["image"], mdx: [] } } }
 */
export async function publishPost({
	id,
}: {
	id: string;
}): Promise<{ published: true; slug: string } | { published: false; problems: PostProblems }> {
	const userId = await requireManagement();
	const post = await models.posts.get(z.uuid().parse(id));
	if (post === null) notFound();
	const texts: Partial<Record<Locale, PostText>> = {};
	for (const locale of LOCALES) {
		const draft = post.drafts[locale];
		if (draft !== undefined) texts[locale] = textOf(draft);
	}
	const problems = postProblems(texts);
	if (!isReady(problems)) return { published: false, problems };

	const published = await models.posts.publish({
		id: post.id,
		userId,
		publishAt: null,
		authors: await byline(post.authors),
	});
	if (published === "missing") notFound();
	// postProblems checked what publish checks, and more: only a draft emptied in between, by
	// another writer, gets here, and publishing again shows what it lacks.
	if (published === "incomplete") throw new Error("A draft changed while the post was published");
	updateTag(BLOG_TAG);
	return { published: true, slug: published.slug };
}

/**
 * The byline a post publishes with: its authors, in order, by the names Clerk has for them now.
 * One Clerk no longer knows, or who has no name there, is left out (bylineOf). No authors, no
 * call.
 */
async function byline(authors: UserId[]): Promise<PostAuthor[]> {
	const people = await readPeople(authors);
	return bylineOf(authors, people).map((author) => PostAuthorSchema.parse(author));
}

/**
 * How long a browser or Cloudflare keeps an uploaded image, in seconds: a year, the most HTTP
 * caches honour. An image's key is new for every upload, so what is at an address never changes.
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
	const postId = z.uuid().parse(data.get("postId"));
	const image = z.instanceof(File).parse(data.get("image"));
	const problem = imageProblem(image);
	if (problem !== null) return problem;
	if ((await models.posts.get(postId)) === null) notFound();

	const key = imageKey({ postId, type: image.type });
	await publicBucket().put(key, await image.arrayBuffer(), {
		httpMetadata: {
			contentType: image.type,
			cacheControl: `public, max-age=${IMAGE_MAX_AGE_SECONDS}, immutable`,
		},
		// Its name, for the library to find it by: percent-encoded, as R2 keeps metadata as
		// headers, which take ASCII only (an Arabic file name).
		customMetadata: { name: encodeURIComponent(image.name) },
	});
	return { key };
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
	const listed = await publicBucket().list({
		prefix: BLOG_ASSETS,
		include: ["customMetadata"],
		limit: LIBRARY_LIMIT,
	});
	return listed.objects
		.map((object) => ({
			key: object.key,
			name: nameOf(object),
			uploadedAt: object.uploaded.getTime(),
		}))
		.sort((a, b) => b.uploadedAt - a.uploadedAt);
}

/** The name an image was uploaded under, else its key's file name. */
function nameOf(object: R2Object): string {
	const name = object.customMetadata?.name;
	if (name !== undefined) return decodeURIComponent(name);
	return object.key.slice(object.key.lastIndexOf("/") + 1);
}
