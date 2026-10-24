import "server-only";

import { LOCALES, type Locale, route, type UserId } from "@xhire/common";
import type { BlogPublisher, Post, PostText } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";

import { inManagement } from "@/auth/management";
import { imageKey } from "@/blog/images";
import { assetUrl } from "@/blog/posts";
import { isReady, postProblems } from "@/blog/publish";
import { EMPTY_TEXT, type PostForm, toPostForm } from "@/components/posts/schema";
import { assetBases, postUrl, slugAt } from "@/micropub/address";
import {
	answered,
	created,
	done,
	isRefusal,
	type Refusal,
	refusal,
	refused,
	unpublishable,
} from "@/micropub/answer";
import {
	type AssetBases,
	type Entry,
	languageOf,
	slugFor,
	statusOf,
	textProblem,
	whenOf,
	withEntry,
} from "@/micropub/entry";
import { MEDIA_FOLDER } from "@/micropub/media";
import type { Command, Query } from "@/micropub/request";
import { sourceOf } from "@/micropub/source";
import { type Change, changedText } from "@/micropub/update";
import { storeImage } from "@/server/images";
import { appOrigin } from "@/server/links";
import {
	deletePostAs,
	draftTexts,
	publishPostAs,
	savePostAs,
	unpublishPostAs,
	type When,
} from "@/server/writing";

/**
 * The blog's Micropub endpoint at work (app/micropub/route.ts): whom a token acts as, and each
 * command and query run as them against the posts, through the editor's own writing
 * (server/writing.ts), so a post written here is one like any other. A create writes one
 * language of a post; another language under the same slug is its translation. Every refusal
 * comes before anything is written.
 *
 *   create  h-entry, post-status published  → the post, published; 201, Location: its address
 *   update  { replace: { name: […] } }       → its draft changed, published again if it was live
 *   delete  { url }                          → the post, every language, gone; 204
 *   media   an image (app/micropub/media)    → in xhire-assets; 201, Location: its address
 */

/** Where this app is, and where xhire-assets is, as the requests name them. */
export function addresses(): { origin: string; bases: AssetBases } {
	const origin = appOrigin();
	return { origin, bases: assetBases(origin) };
}

/**
 * Whom the token acts as: the member of management who made it; refused for no token, an unknown
 * or revoked one, or one whose maker has left management.
 *   "xb_Lr7Wq0aP…" → { tokenId: "9b1e…", userId: "user_2Z8s…" }
 *   null, "xb_nope" → unauthorized;  its maker left → forbidden
 */
export async function publisherOf(token: string | null): Promise<BlogPublisher | Refusal> {
	if (token === null)
		return refused("unauthorized", "Send a publishing token, made in /admin/blog/tokens.");
	const publisher = await models.blog.publisher(token);
	if (publisher === null) return refused("unauthorized", "This token is unknown or revoked.");
	if (!(await inManagement(publisher.userId)))
		return refused("forbidden", "Whoever made this token is no longer in management.");
	return publisher;
}

/** A command, run as the member, as its answer. */
export async function runCommand({
	command,
	userId,
}: {
	command: Command;
	userId: UserId;
}): Promise<Response> {
	if (command.action === "create")
		return answerOf(await create({ entry: command.entry, lang: command.lang, userId }));
	if (command.action === "update") return answerOf(await update({ ...command, userId }));
	return answerOf(await remove(command.url));
}

/** What a command did, as its response: its refusal, or the post's address when it moved, or done. */
function answerOf(outcome: { url: string } | "done" | Refusal): Response {
	if (outcome === "done") return done();
	if (isRefusal(outcome)) return refusal(outcome);
	return created(outcome.url);
}

/**
 * Creates a language of a post from the entry, as the member, in the request's language or the
 * one its text is in, at its slug: a new post there, or a translation of the post already there.
 * Published unless it says draft, at its published date when it gives one; what stops it is
 * refused before anything is written.
 *   an English entry at a new slug             → a post, published; { url }
 *   an Arabic entry at that slug                → its Arabic text, the post published again
 *   an English entry at that slug               → invalid_request, update it instead
 *   no featured image, published                → invalid_request, send featured
 */
async function create({
	entry,
	lang,
	userId,
}: {
	entry: Entry;
	lang: Locale | null;
	userId: UserId;
}): Promise<{ url: string } | Refusal> {
	const { origin } = addresses();

	/** Its language, slug and text, each checked: an Arabic name with no mp-slug is refused. */
	const locale = lang ?? languageOf(entry);
	const slug = slugFor(entry);
	if (slug === null)
		return refused(
			"invalid_request",
			"Send mp-slug: the name has no Latin letters to make one of.",
		);
	const text = withEntry(EMPTY_TEXT, entry);
	const wrong = textProblem(text);
	if (wrong !== null) return wrong;

	/** The post already at the slug, which the text translates, unless it has this language. */
	const existing = await postAt(slug);
	if (existing?.drafts[locale] !== undefined)
		return refused(
			"invalid_request",
			`${postUrl(origin, slug)} is written in ${locale} already: update it instead.`,
		);

	/** Whether it goes public, and what would stop it: every language it would publish, checked. */
	const publish = createPublishes(entry);
	const texts = { ...textsOf(existing), [locale]: text };
	const problems = postProblems(texts);
	if (publish === true && !isReady(problems)) return unpublishable(problems);

	/** The post, new or translated, then published when it goes public. */
	const post = await postFor({ existing, slug, locale, text, userId });
	if (isRefusal(post)) return post;
	const form: PostForm = { slug, authors: authorsWith(post.authors, userId), texts };
	const written = await write({ post, form, publish, when: whenOf(entry), userId });
	if (isRefusal(written)) return written;
	return { url: postUrl(origin, slug) };
}

/**
 * Whether a create publishes the post (true), or leaves it as it is (null): a draft translation
 * of a post already public adds its draft, and never takes the post off the blog.
 *   {} → true;  { status: "published" } → true;  { status: "draft" } → null
 */
function createPublishes(entry: Entry): true | null {
	if (statusOf(entry) === "published") return true;
	return null;
}

/**
 * The post a create writes into: the one at the slug, or a new one there, in its language with
 * its title and description (the rest saves after).
 *   existing post → it;  none → a new post;  another create took the slug meanwhile → invalid_request
 */
async function postFor({
	existing,
	slug,
	locale,
	text,
	userId,
}: {
	existing: Post | null;
	slug: string;
	locale: Locale;
	text: PostText;
	userId: UserId;
}): Promise<Post | Refusal> {
	if (existing !== null) return existing;
	const made = await models.posts.create({
		slug,
		locale,
		title: text.title,
		description: text.description,
		userId,
	});
	if (made === "taken") return refused("invalid_request", "Another post took this slug just now.");
	return made;
}

/**
 * The authors, with the member who wrote this after them when they are not among them already:
 * a translation names its translator too.
 *   (["user_2a…"], "user_9f…") → ["user_2a…", "user_9f…"];  (["user_2a…"], "user_2a…") → ["user_2a…"]
 */
function authorsWith(authors: UserId[], userId: UserId): UserId[] {
	if (authors.includes(userId)) return authors;
	return [...authors, userId];
}

/**
 * Changes one language of the post at the address, as the member: its draft, its slug, and
 * whether it is public. A post already public is published again with the change, unless the
 * change makes it a draft; a draft stays one unless it says published. Refused when the post or
 * its language is not there, or the change would leave it unpublishable while it goes public.
 *   { replace: { name: ["New title"] } } on a published post → its title, published again; "done"
 *   { replace: { "mp-slug": ["new-slug"] } }                  → { url: …/blog/new-slug }
 *   { replace: { "post-status": ["draft"] } }                 → taken off the blog; "done"
 *   a post in ar and en, no lang                              → invalid_request, send lang
 */
async function update({
	url,
	lang,
	change,
	userId,
}: {
	url: string;
	lang: Locale | null;
	change: Change;
	userId: UserId;
}): Promise<{ url: string } | "done" | Refusal> {
	const { origin } = addresses();

	/** The post, and the language changed: the one asked for, or the post's only one. */
	const post = await postAtUrl(url);
	if (isRefusal(post)) return post;
	const locale = languageIn(post, lang);
	if (isRefusal(locale)) return locale;

	/** The language's text, changed, and checked. */
	const texts = textsOf(post);
	const draft = texts[locale];
	if (draft === undefined)
		return refused("invalid_request", `${url} is not written in ${locale}: create it instead.`);
	const text = changedText(draft, change);
	const wrong = textProblem(text);
	if (wrong !== null) return wrong;

	/** Whether it goes public after, and what would stop it. */
	const publish = publishesAfter(post, change);
	const changed = { ...texts, [locale]: text };
	const problems = postProblems(changed);
	if (publish === true && !isReady(problems)) return unpublishable(problems);

	/** The change written, then the post published or taken off. */
	const slug = change.replace.slug ?? post.slug;
	const form: PostForm = { ...toPostForm(post), slug, texts: changed };
	const written = await write({
		post,
		form,
		publish,
		when: whenOf(change.replace),
		userId,
	});
	if (isRefusal(written)) return written;
	if (slug !== post.slug) return { url: postUrl(origin, slug) };
	return "done";
}

/**
 * Whether a post goes public after a change: as the change says (published, or a draft, which
 * takes a public post off), else as it is (published again while it is public, a draft left one).
 *   post-status published → true;  post-status draft → false;  none, live → true;  none, draft → null
 */
function publishesAfter(post: Post, change: Change): boolean | null {
	if (change.replace.status === "published") return true;
	if (change.replace.status === "draft") return false;
	if (post.revisionId !== null) return true;
	return null;
}

/**
 * Writes the post as the form holds it, then publishes it (true), takes it off the blog (false),
 * or leaves it as it is (null).
 *   another post has the form's slug → invalid_request, nothing written
 */
async function write({
	post,
	form,
	publish,
	when,
	userId,
}: {
	post: Post;
	form: PostForm;
	publish: boolean | null;
	when: When;
	userId: UserId;
}): Promise<"done" | Refusal> {
	/** Saved first: "taken" when another post is at the slug, "missing" when it was deleted meanwhile. */
	const saved = await savePostAs({ post, form, userId });
	if (saved === "taken")
		return refused(
			"invalid_request",
			`Another post is at /blog/${form.slug}: send another mp-slug.`,
		);
	if (saved === "missing") return refused("invalid_request", "The post was deleted meanwhile.");

	/** Taken off, or left as it is. */
	if (publish === false && post.revisionId !== null) await unpublishPostAs({ id: post.id, userId });
	if (publish !== true) return "done";

	/** Published, as saved: its drafts read again, as the model publishes what it stores. */
	const stored = await models.posts.get(post.id);
	if (stored === null) return refused("invalid_request", "The post was deleted meanwhile.");
	const published = await publishPostAs({ post: stored, when, userId });
	if (published === "missing") return refused("invalid_request", "The post was deleted meanwhile.");
	if (!published.published) return unpublishable(published.problems);
	return "done";
}

/** Deletes the post at the address, every language of it, for good. */
async function remove(url: string): Promise<"done" | Refusal> {
	const post = await postAtUrl(url);
	if (isRefusal(post)) return post;
	if ((await deletePostAs(post.id)) === "missing")
		return refused("invalid_request", `There is no post at ${url}.`);
	return "done";
}

/** A query, as its answer. */
export async function runQuery(query: Query): Promise<Response> {
	if (query.q === "config") return answered(configOf(addresses().origin));
	if (query.q === "syndicate-to") return answered({ "syndicate-to": [] });
	if (query.url === null) return answered({ items: await sources(query) });

	/** One post's source, in the language asked, else its first. */
	const post = await postAtUrl(query.url);
	if (isRefusal(post)) return refusal(post);
	const locale = sourceLanguage(post, query.lang);
	const text = textsOf(post)[locale];
	if (text === undefined)
		return refusal(refused("invalid_request", `${query.url} is not written in ${locale}.`));
	return answered(sourceFor({ post, locale, text, asked: query.properties }));
}

/**
 * The language a post's source is given in: the one asked for, else the first it is written in,
 * in LOCALES' order (a post is always written in one).
 *   (post in ar and en, "en") → "en";  (post in ar and en, null) → "ar";  (post in en, null) → "en"
 */
function sourceLanguage(post: Post, lang: Locale | null): Locale {
	if (lang !== null) return lang;
	const first = LOCALES.find((locale) => post.drafts[locale] !== undefined);
	if (first === undefined) throw new Error(`Post ${post.id} is written in no language`);
	return first;
}

/**
 * What q=config says the endpoint does: where its media endpoint is, nothing syndicated, articles
 * only, and the queries it answers.
 *   → { "media-endpoint": "https://xhire.net/micropub/media", "syndicate-to": [], … }
 */
function configOf(origin: string) {
	return {
		"media-endpoint": route("micropubMedia", {}, { origin }),
		"syndicate-to": [],
		"post-types": [{ type: "article", name: "Article" }],
		q: ["config", "syndicate-to", "source"],
	};
}

/**
 * Stores an image uploaded to the media endpoint, already checked (readUpload), and gives its
 * full address, which a create or update then sends as its featured image or photo.
 *   team.png → "https://assets.xhire.net/blog/media/8c2e4d6f-….png"
 */
export async function storeUpload(image: File): Promise<string> {
	const key = imageKey({ postId: MEDIA_FOLDER, type: image.type });
	await storeImage({ key, image });
	return assetAddress(key);
}

/**
 * A file's full address in xhire-assets, from its key; under `next dev`, its local copy's on this
 * app.
 *   "blog/media/8c2e….png" → "https://assets.xhire.net/blog/media/8c2e….png"
 *                             "http://localhost:3000/dev/assets/blog/media/8c2e….png" (next dev)
 */
function assetAddress(key: string): string {
	return new URL(assetUrl(key), addresses().origin).toString();
}

/**
 * Every post's source, the last changed first, each language of it its own item (only the one
 * asked for, when one is), as the post list extension of q=source has it; the first `limit`
 * posts.
 *   limit 20, two posts in ar and en → four items
 */
async function sources(query: Extract<Query, { q: "source" }>): Promise<unknown[]> {
	const listed = (await models.posts.list()).slice(0, query.limit);
	const posts = await Promise.all(listed.map(({ id }) => models.posts.get(id)));
	return posts.flatMap((post) => {
		if (post === null) return [];
		const texts = textsOf(post);
		return LOCALES.flatMap((locale) => {
			const text = texts[locale];
			if (text === undefined || (query.lang !== null && query.lang !== locale)) return [];
			return [sourceFor({ post, locale, text, asked: query.properties })];
		});
	});
}

/** One language of a post as its source, at its full addresses. */
function sourceFor({
	post,
	locale,
	text,
	asked,
}: {
	post: Post;
	locale: Locale;
	text: PostText;
	asked: string[];
}): ReturnType<typeof sourceOf> {
	const { origin } = addresses();
	return sourceOf(
		{
			post,
			locale,
			text,
			url: postUrl(origin, post.slug),
			assetUrl: assetAddress,
		},
		asked,
	);
}

/**
 * The language of a post a request changes: the one asked for, else the post's only one.
 *   (post in en, null) → "en";  (post in ar and en, "ar") → "ar";  (post in ar and en, null) → invalid_request
 */
function languageIn(post: Post, lang: Locale | null): Locale | Refusal {
	if (lang !== null) return lang;
	const written = LOCALES.filter((locale) => post.drafts[locale] !== undefined);
	const [only, ...others] = written;
	if (only === undefined || others.length > 0)
		return refused(
			"invalid_request",
			`The post is written in ${written.join(" and ")}: send lang.`,
		);
	return only;
}

/** Each language's text of a post, or none for no post: draftTexts, when there is one. */
function textsOf(post: Post | null): Partial<Record<Locale, PostText>> {
	if (post === null) return {};
	return draftTexts(post);
}

/** The post at an address on the blog; refused when the address is no post's. */
async function postAtUrl(url: string): Promise<Post | Refusal> {
	const missing = refused("invalid_request", `There is no post at ${url}.`);
	const slug = slugAt(url, addresses().origin);
	if (slug === null) return missing;
	const post = await postAt(slug);
	if (post === null) return missing;
	return post;
}

/** The post at a slug, drafts too; null when there is none. */
async function postAt(slug: string): Promise<Post | null> {
	const listed = (await models.posts.list()).find((post) => post.slug === slug);
	if (listed === undefined) return null;
	return models.posts.get(listed.id);
}
