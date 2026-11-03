"use server";

import { type PostId, PostIdSchema, RevisionIdSchema } from "@xhire/common";
import type { PostRevision } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import {
	BLOG_ASSETS,
	type ImageProblem,
	imageKey,
	imageProblem,
	type LibraryImage,
} from "@/blog/images";
import {
	NewPostSchema,
	type PostForm,
	PostFormSchema,
	toPostForm,
} from "@/components/posts/schema";
import { publicBucket } from "@/server/bucket";
import { storeImage } from "@/server/images";
import {
	deletePostAs,
	type Publishing,
	publishPostAs,
	savePostAs,
	unpublishPostAs,
	WhenSchema,
} from "@/server/writing";

/**
 * Management's actions on the blog's posts, from /admin/blog. Every export of a "use server" file
 * is a public endpoint the browser can call, so each checks the caller is in management, and
 * nothing else is exported from here. The writing itself is server/writing.ts's, which the
 * Micropub endpoint shares; here a post that does not exist is a 404. One that changes what the
 * public reads expires the blog's cache, so the next visit reads it again; a draft's changes stay
 * out of it until the post is published.
 */

/**
 * Starts a post at the slug, with the first language's title and description, as the writer, and
 * gives its id: the new post page's first save, which savePost then completes. "taken" when
 * another post has the slug.
 *   { slug: "hiring-in-egypt", locale: "en", title: "Hiring in Egypt", description: "" }
 *   → { id: "3f9a…" }
 *   { slug: "hiring-in-egypt", … } while another post is at it → "taken"
 */
export async function createPost({ form }: { form: unknown }): Promise<{ id: PostId } | "taken"> {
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
 * Saves the post as its editor holds it, as the writer (savePostAs): its slug, its authors, each
 * language's draft, and the languages it no longer has, writing only what changed. "taken" when
 * another post has the slug, and nothing else is saved. A post that does not exist is a 404.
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
	const checked = PostFormSchema.parse(form);
	const post = await models.posts.get(PostIdSchema.parse(id));
	if (post === null) notFound();

	const saved = await savePostAs({ post, form: checked, userId });
	if (saved === "missing") notFound();
	return saved;
}

/**
 * Publishes the post as its drafts stand, as the writer, going public when asked (`when`, see
 * WhenSchema; publishPostAs): what stops it is given back instead, and nothing is published. A
 * post that does not exist is a 404.
 *   all ready, "keep" → { published: true, live: { slug: "hiring-in-egypt", publishAt, … } }
 *   no image          → { published: false, problems: { en: { missing: ["image"], mdx: [] } } }
 */
export async function publishPost({
	id,
	when,
}: {
	id: string;
	when: "keep" | "now" | number;
}): Promise<Publishing> {
	const userId = await requireManagement();

	/** When to go public, checked, and the post as it is stored; a 404 for one that does not exist. */
	const at = WhenSchema.parse(when);
	const post = await models.posts.get(PostIdSchema.parse(id));
	if (post === null) notFound();

	const published = await publishPostAs({ post, when: at, userId });
	if (published === "missing") notFound();
	return published;
}

/**
 * Takes the post off the blog, as the writer, keeping its drafts and every version it was
 * published as (unpublishPostAs). A post that does not exist is a 404.
 */
export async function unpublishPost({ id }: { id: string }): Promise<null> {
	const userId = await requireManagement();
	const unpublished = await unpublishPostAs({ id: PostIdSchema.parse(id), userId });
	if (unpublished === "missing") notFound();
	return null;
}

/**
 * Deletes the post, its drafts and every version it was published as, for good (deletePostAs). A
 * post that does not exist is a 404. The caller goes back to the list itself: a redirect from here
 * would leave it waiting on an answer that never comes.
 */
export async function deletePost({ id }: { id: string }): Promise<null> {
	await requireManagement();
	const deleted = await deletePostAs(PostIdSchema.parse(id));
	if (deleted === "missing") notFound();
	return null;
}

/**
 * Every version the post was published as, the newest first, for its history: when, by whom, in
 * which languages. None for a post never published; a post that does not exist has none either.
 */
export async function listRevisions({ id }: { id: string }): Promise<PostRevision[]> {
	await requireManagement();
	return models.posts.revisions(PostIdSchema.parse(id));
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
		id: PostIdSchema.parse(id),
		revisionId: RevisionIdSchema.parse(revisionId),
		userId,
	});
	if (restored === null) notFound();
	return toPostForm(restored);
}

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
	const postId = PostIdSchema.parse(data.get("postId"));
	const image = z.instanceof(File).parse(data.get("image"));
	const problem = imageProblem(image);
	if (problem !== null) return problem;
	if ((await models.posts.get(postId)) === null) notFound();

	/** The image, under a new key in the post's folder. */
	const key = imageKey({ postId, type: image.type });
	await storeImage({ key, image });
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
