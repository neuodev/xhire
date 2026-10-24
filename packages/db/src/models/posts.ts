import { LOCALES, type Locale, type UserId } from "@xhire/common";
import {
	type Compilable,
	type Expression,
	expressionBuilder,
	type Selectable,
	type SqlBool,
	sql,
} from "kysely";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { batch, db, type Tables } from "@/db";
import {
	isPublishable,
	type Post,
	PostDraftSchema,
	type PostRevision,
	PostRevisionSchema,
	PostSchema,
	PostSlugSchema,
	type PostSummary,
	PostSummarySchema,
	PostTagsSchema,
	type PostText,
	PostTextSchema,
	type PublishedPost,
	PublishedPostSchema,
	type PublishedSummary,
	PublishedSummarySchema,
} from "@/schemas/posts";

/**
 * Our blog (posts, post_drafts, post_revisions, post_revision_texts; see
 * migrations/0033_posts.sql). Our admins write each language's draft, saved as they type, and
 * publish them together as a revision, which the public then reads:
 *
 *   const post = await posts.create({ slug: "hiring-in-egypt", locale: "en",
 *     title: "Hiring in Egypt", description: "", userId });
 *   await posts.saveDraft({ id: post.id, locale: "en", text, userId });
 *   await posts.publish({ id: post.id, userId, publishAt: null });   // public now
 *   await posts.findPublished("hiring-in-egypt")   → its live revision, in English
 *
 * The public's reads give scheduled posts too, with the time they go public: a page caches what
 * it reads, past the moment a scheduled post goes public, so it hides them itself until then.
 */
export class Posts {
	/**
	 * Starts a post at the slug, with a draft in the language given holding its title and
	 * description (either may be empty) and nothing else yet, as the admin; "taken" when another
	 * post has the slug.
	 */
	async create({
		slug,
		locale,
		title,
		description,
		userId,
	}: {
		slug: string;
		locale: Locale;
		title: string;
		description: string;
		userId: UserId;
	}): Promise<Post | "taken"> {
		const id = crypto.randomUUID();
		const now = Date.now();
		const text = PostTextSchema.parse({ ...EMPTY_TEXT, title, description });
		const [created] = await batch([
			db
				.insertInto("posts")
				.values({
					id,
					slug: PostSlugSchema.parse(slug),
					revisionId: null,
					publishAt: null,
					createdBy: userId,
					createdAt: now,
					updatedBy: userId,
					updatedAt: now,
				})
				.onConflict((conflict) => conflict.column("slug").doNothing()),
			// Only when the post went in: it selects the post's row.
			writeDraft({ id, locale, text, userId, now }),
		]);
		if (created === undefined || created.changes === 0) return "taken";
		return this.found(id);
	}

	/** The post, with each language's draft; null for an unknown id. */
	async get(id: string): Promise<Post | null> {
		const row = await selectPost(z.uuid().parse(id)).executeTakeFirst();
		if (row === undefined) return null;
		return withDrafts(row);
	}

	/** Every post, as /admin/blog lists them: the last changed first. */
	async list(): Promise<PostSummary[]> {
		const rows = await db
			.selectFrom("posts")
			.leftJoin("postRevisions", "postRevisions.id", "posts.revisionId")
			.select([
				"posts.id",
				"posts.slug",
				"posts.revisionId",
				"posts.publishAt",
				"postRevisions.createdAt as revisedAt",
				sql<string>`(select json_group_object(locale, title) from post_drafts where post_id = posts.id)`.as(
					"titles",
				),
				sql<number>`(select max(updated_at) from post_drafts where post_id = posts.id)`.as(
					"draftedAt",
				),
				"posts.updatedBy",
				"posts.updatedAt",
			])
			.orderBy("posts.updatedAt", "desc")
			.orderBy("posts.slug")
			.execute();
		return z.array(SummaryRowSchema).parse(rows);
	}

	/**
	 * Saves a language's draft, as the admin, adding the language when the post had none in it,
	 * and gives it; null for an unknown post.
	 */
	async saveDraft({
		id,
		locale,
		text,
		userId,
	}: {
		id: string;
		locale: Locale;
		text: PostText;
		userId: UserId;
	}): Promise<Post | null> {
		const now = Date.now();
		const [saved] = await batch([
			writeDraft({ id, locale, text: PostTextSchema.parse(text), userId, now }),
			touch({ id, userId, now }),
		]);
		if (saved === undefined || saved.changes === 0) return null;
		return this.found(id);
	}

	/**
	 * Drops a language's draft, as the admin, and gives the post; null for an unknown post, a
	 * language it is not written in, or its last one: a post is always written in one at least.
	 * What it published in that language stays public until it is published again.
	 */
	async removeDraft({
		id,
		locale,
		userId,
	}: {
		id: string;
		locale: Locale;
		userId: UserId;
	}): Promise<Post | null> {
		const which = z.enum(LOCALES).parse(locale);
		const now = Date.now();
		// Checked before either write: the post has the language, and another one besides.
		const removable = (["=", "!="] as const).map((op) =>
			exists(
				db
					.selectFrom("postDrafts")
					.select("locale")
					.where("postId", "=", id)
					.where("locale", op, which),
			),
		);
		const [touched] = await batch([
			touch({ id, userId, now }).where((eb) => eb.and(removable)),
			db
				.deleteFrom("postDrafts")
				.where("postId", "=", id)
				.where("locale", "=", which)
				.where((eb) => eb.and(removable)),
		]);
		if (touched === undefined || touched.changes === 0) return null;
		return this.found(id);
	}

	/**
	 * Moves the post to another slug, as the admin; "missing" for an unknown post, "taken" when
	 * another post has the slug. Links to the old one stop working.
	 */
	async rename({
		id,
		slug,
		userId,
	}: {
		id: string;
		slug: string;
		userId: UserId;
	}): Promise<Post | "missing" | "taken"> {
		const to = PostSlugSchema.parse(slug);
		const other = await db
			.selectFrom("posts")
			.select("id")
			.where("slug", "=", to)
			.where("id", "!=", id)
			.executeTakeFirst();
		if (other !== undefined) return "taken";
		const renamed = await db
			.updateTable("posts")
			.set({ slug: to, updatedBy: userId, updatedAt: Date.now() })
			.where("id", "=", id)
			.returning("id")
			.executeTakeFirst();
		if (renamed === undefined) return "missing";
		return this.found(id);
	}

	/**
	 * Publishes every language's draft as a new revision, which the public reads from
	 * `publishAt` (ms since the epoch), as the admin. A later time schedules it; null keeps the
	 * time it was published at, or, the first time, makes it now:
	 *   unpublished,  publishAt null           → public now
	 *   published Jan 1st, publishAt null      → the new version, still dated Jan 1st
	 *   any,          publishAt next Monday    → scheduled for next Monday
	 * "missing" for an unknown post, "incomplete" when a draft has no title, preview image or body.
	 */
	async publish({
		id,
		userId,
		publishAt,
	}: {
		id: string;
		userId: UserId;
		publishAt: number | null;
	}): Promise<Post | "missing" | "incomplete"> {
		const post = await this.get(id);
		if (post === null) return "missing";
		const drafts = LOCALES.map((locale) => post.drafts[locale]).filter(
			(draft) => draft !== undefined,
		);
		if (!drafts.every(isPublishable)) return "incomplete";

		const revisionId = crypto.randomUUID();
		const now = Date.now();
		const at = z
			.number()
			.int()
			.parse(publishAt ?? post.publishAt ?? now);
		await batch([
			db
				.insertInto("postRevisions")
				.values({ id: revisionId, postId: id, createdBy: userId, createdAt: now }),
			db
				.insertInto("postRevisionTexts")
				.columns(["revisionId", "locale", "title", "description", "tags", "image", "body"])
				.expression((eb) =>
					eb
						.selectFrom("postDrafts")
						.select([
							eb.val(revisionId).as("revisionId"),
							"locale",
							"title",
							"description",
							"tags",
							// isPublishable checked every draft has one; NOT NULL refuses one that lost it since.
							"image",
							"body",
						])
						.where("postId", "=", id),
				),
			db
				.updateTable("posts")
				.set({ revisionId, publishAt: at, updatedBy: userId, updatedAt: now })
				.where("id", "=", id),
		]);
		return this.found(id);
	}

	/**
	 * Takes the post off the public blog, as the admin, keeping its drafts and revisions; null for
	 * an unknown post.
	 */
	async unpublish({ id, userId }: { id: string; userId: UserId }): Promise<Post | null> {
		const unpublished = await db
			.updateTable("posts")
			.set({ revisionId: null, publishAt: null, updatedBy: userId, updatedAt: Date.now() })
			.where("id", "=", id)
			.returning("id")
			.executeTakeFirst();
		if (unpublished === undefined) return null;
		return this.found(id);
	}

	/** Deletes the post, its drafts and its revisions; false for an unknown post. */
	async remove(id: string): Promise<boolean> {
		const removed = await db
			.deleteFrom("posts")
			.where("id", "=", id)
			.returning("id")
			.executeTakeFirst();
		return removed !== undefined;
	}

	/** Every version the post was published as, the newest first; none for an unknown post. */
	async revisions(id: string): Promise<PostRevision[]> {
		const rows = await db
			.selectFrom("postRevisions")
			.select([
				"id",
				"postId",
				sql<string>`(select json_group_array(locale) from (select locale from post_revision_texts where revision_id = post_revisions.id order by locale))`.as(
					"locales",
				),
				"createdBy",
				"createdAt",
			])
			.where("postId", "=", id)
			.orderBy("createdAt", "desc")
			.execute();
		return z.array(RevisionRowSchema).parse(rows);
	}

	/**
	 * Replaces every draft with the revision's copy, as the admin, and gives the post; the
	 * languages the revision did not have go. Null for an unknown post, or a revision of another.
	 * The public still reads what was live until it is published again.
	 */
	async restore({
		id,
		revisionId,
		userId,
	}: {
		id: string;
		revisionId: string;
		userId: UserId;
	}): Promise<Post | null> {
		const now = Date.now();
		const ofPost = exists(
			db
				.selectFrom("postRevisions")
				.select("id")
				.where("id", "=", revisionId)
				.where("postId", "=", id),
		);
		const [, , touched] = await batch([
			db.deleteFrom("postDrafts").where("postId", "=", id).where(ofPost),
			db
				.insertInto("postDrafts")
				.columns([...DRAFT_COLUMNS])
				.expression((eb) =>
					eb
						.selectFrom("postRevisionTexts")
						.innerJoin("postRevisions", "postRevisions.id", "postRevisionTexts.revisionId")
						.select([
							"postRevisions.postId",
							"postRevisionTexts.locale",
							"postRevisionTexts.title",
							"postRevisionTexts.description",
							"postRevisionTexts.tags",
							"postRevisionTexts.image",
							"postRevisionTexts.body",
							eb.val(userId).as("updatedBy"),
							eb.val(now).as("updatedAt"),
						])
						.where("postRevisions.id", "=", revisionId)
						.where("postRevisions.postId", "=", id),
				),
			touch({ id, userId, now }).where(ofPost),
		]);
		if (touched === undefined || touched.changes === 0) return null;
		return this.found(id);
	}

	/**
	 * Every tag a post's draft uses, by language, each once, in alphabetical order: what the
	 * editor suggests, so a topic is spelled one way across the blog.
	 *   → { ar: […], en: ["Hiring", "Interviews"] }
	 */
	async tags(): Promise<Record<Locale, string[]>> {
		const { rows } = await sql<{ locale: string; tag: string }>`
			select distinct post_drafts.locale as locale, tag.value as tag
			from post_drafts, json_each(post_drafts.tags) as tag
			order by tag.value`.execute(db);
		const parsed = z
			.array(z.strictObject({ locale: z.enum(LOCALES), tag: z.string() }))
			.parse(rows);
		const tagsIn = (locale: Locale) =>
			parsed.filter((row) => row.locale === locale).map(({ tag }) => tag);
		return { ar: tagsIn("ar"), en: tagsIn("en") };
	}

	/**
	 * Every published post, as the public list shows it, without bodies: the latest to go public
	 * first, scheduled ones included (see the class's note).
	 */
	async published(): Promise<PublishedSummary[]> {
		const rows = await selectPublished()
			.select(
				sql<string>`(select json_group_object(locale, json_object('title', title, 'description', description, 'tags', json(tags), 'image', image)) from post_revision_texts where revision_id = posts.revision_id)`.as(
					"texts",
				),
			)
			.orderBy("posts.publishAt", "desc")
			.orderBy("posts.slug")
			.execute();
		return z.array(PublishedSummaryRowSchema).parse(rows);
	}

	/**
	 * The published post at the slug, in every language it has; null for an unknown slug or an
	 * unpublished post. Scheduled ones included (see the class's note).
	 */
	async findPublished(slug: string): Promise<PublishedPost | null> {
		const row = await selectPublished()
			.select(
				sql<string>`(select json_group_object(locale, json_object('title', title, 'description', description, 'tags', json(tags), 'image', image, 'body', body)) from post_revision_texts where revision_id = posts.revision_id)`.as(
					"texts",
				),
			)
			.where("posts.slug", "=", slug)
			.executeTakeFirst();
		return row === undefined ? null : PublishedPostRowSchema.parse(row);
	}

	/** The post, which was just written; throws when it is gone, deleted in the meantime. */
	private async found(id: string): Promise<Post> {
		return withDrafts(await selectPost(id).executeTakeFirstOrThrow());
	}
}

/** A post's own row, by its id. */
function selectPost(id: string) {
	return db
		.selectFrom("posts")
		.select([
			"id",
			"slug",
			"revisionId",
			"publishAt",
			"createdBy",
			"createdAt",
			"updatedBy",
			"updatedAt",
		])
		.where("id", "=", id);
}

/** The post with each language's draft, by locale. */
async function withDrafts(row: Selectable<Tables["posts"]>): Promise<Post> {
	const drafts = await db
		.selectFrom("postDrafts")
		.select(["locale", "title", "description", "tags", "image", "body", "updatedBy", "updatedAt"])
		.where("postId", "=", row.id)
		.execute();
	const parsed = z.array(DraftRowSchema).parse(drafts);
	return PostSchema.parse({
		...row,
		drafts: Object.fromEntries(parsed.map(({ locale, ...draft }) => [locale, draft])),
	});
}

/** A new post's draft, before anything but its title and description is written in it. */
const EMPTY_TEXT: PostText = { title: "", description: "", tags: [], image: null, body: "" };

/** post_drafts' columns, in the order writeDraft and restore select them. */
const DRAFT_COLUMNS = [
	"postId",
	"locale",
	"title",
	"description",
	"tags",
	"image",
	"body",
	"updatedBy",
	"updatedAt",
] as const;

/** A post's tags, as post_drafts and post_revision_texts keep them: a JSON array. */
const TagsColumn = jsonColumn(PostTagsSchema);

/**
 * Writes a language's draft of the post, replacing the one there: only when the post exists, as
 * it is selected from the post's row, so nothing is written for an unknown one.
 */
function writeDraft({
	id,
	locale,
	text,
	userId,
	now,
}: {
	id: string;
	locale: Locale;
	text: PostText;
	userId: UserId;
	now: number;
}) {
	return db
		.insertInto("postDrafts")
		.columns([...DRAFT_COLUMNS])
		.expression((eb) =>
			eb
				.selectFrom("posts")
				.select([
					"id",
					eb.val(z.enum(LOCALES).parse(locale)).as("locale"),
					eb.val(text.title).as("title"),
					eb.val(text.description).as("description"),
					eb.val(TagsColumn.encode(text.tags)).as("tags"),
					eb.val(text.image).as("image"),
					eb.val(text.body).as("body"),
					eb.val(userId).as("updatedBy"),
					eb.val(now).as("updatedAt"),
				])
				.where("id", "=", id),
		)
		.onConflict((conflict) =>
			conflict.columns(["postId", "locale"]).doUpdateSet((eb) => ({
				title: eb.ref("excluded.title"),
				description: eb.ref("excluded.description"),
				tags: eb.ref("excluded.tags"),
				image: eb.ref("excluded.image"),
				body: eb.ref("excluded.body"),
				updatedBy: eb.ref("excluded.updatedBy"),
				updatedAt: eb.ref("excluded.updatedAt"),
			})),
		);
}

/** Marks the post as changed by the admin, now. */
function touch({ id, userId, now }: { id: string; userId: UserId; now: number }) {
	return db.updateTable("posts").set({ updatedBy: userId, updatedAt: now }).where("id", "=", id);
}

/** Whether the query finds a row, as a condition for a write in a batch. */
function exists(query: Compilable & Expression<unknown>): Expression<SqlBool> {
	return expressionBuilder<Tables, never>().exists(query);
}

/** The published posts, with what every public read gives besides their texts. */
function selectPublished() {
	return db
		.selectFrom("posts")
		.innerJoin("postRevisions", "postRevisions.id", "posts.revisionId")
		.select(["posts.id", "posts.slug", "posts.publishAt", "postRevisions.createdAt as revisedAt"]);
}

/** A post_drafts row, as get() selects it. */
const DraftRowSchema = PostDraftSchema.extend({ locale: z.enum(LOCALES), tags: TagsColumn });

/** A row of list(): its titles are a JSON object, by locale. */
const SummaryRowSchema = PostSummarySchema.extend({
	titles: jsonColumn(PostSummarySchema.shape.titles),
});

/** A row of revisions(): its languages are a JSON array. */
const RevisionRowSchema = PostRevisionSchema.extend({
	locales: jsonColumn(PostRevisionSchema.shape.locales),
});

/** A row of published(): its texts are a JSON object, by locale. */
const PublishedSummaryRowSchema = PublishedSummarySchema.extend({
	texts: jsonColumn(PublishedSummarySchema.shape.texts),
});

/** A row of findPublished(): its texts are a JSON object, by locale. */
const PublishedPostRowSchema = PublishedPostSchema.extend({
	texts: jsonColumn(PublishedPostSchema.shape.texts),
});
