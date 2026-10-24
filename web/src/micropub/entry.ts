/**
 * An h-entry, as a Micropub client sends one (https://www.w3.org/TR/micropub/), read into what a
 * post of ours holds, and changes to one applied to a language's text. Every property is a list
 * in microformats; the ones we read hold one value each but `category`:
 *
 *   h-entry property          a post's
 *   name                      title
 *   summary                   description
 *   content                   body, as Markdown text (MDX); HTML is refused
 *   category                  tags
 *   featured, else photo      preview image: an address in xhire-assets
 *   mp-slug                   slug
 *   post-status               draft or published (the post-status extension)
 *   published                 when it goes public: later than now schedules it
 *
 * Other properties are ignored, as the spec has a server do with what it does not support.
 */
import type { Locale } from "@xhire/common";
import {
	MAX_DESCRIPTION_LENGTH,
	MAX_TAG_LENGTH,
	MAX_TAGS,
	MAX_TITLE_LENGTH,
	PostAssetSchema,
	PostSlugSchema,
	type PostText,
	PostTextSchema,
} from "@xhire/db/schemas";
import { z } from "zod";

import { slugOf } from "@/blog/slug";
import { isRefusal, type Refusal, refused } from "@/micropub/answer";

/** An h-entry's properties as sent: each a list of values, of any shape until read. */
export type Properties = Record<string, unknown[]>;

/** The properties' shape, for a parser: every property a list. */
export const PropertiesSchema = z.record(z.string(), z.array(z.unknown()));

/** Whether an entry is a draft or goes public. */
export type EntryStatus = "draft" | "published";

/**
 * What an entry says of a post, each field only when it is sent:
 *   { name: ["Hiring in a week"], category: ["hiring"], "post-status": ["draft"] }
 *   → { title: "Hiring in a week", tags: ["hiring"], status: "draft" }
 */
export type Entry = {
	/** Its title. */
	title?: string;
	/** Its description. */
	description?: string;
	/** Its body, as MDX. */
	body?: string;
	/** Its tags, each once, as sent. */
	tags?: string[];
	/** Its preview image's key in xhire-assets. */
	image?: string;
	/** Its address on the blog. */
	slug?: string;
	/** Whether it is a draft or goes public. */
	status?: EntryStatus;
	/** When it goes public, in ms since the epoch. */
	published?: number;
};

/**
 * Where xhire-assets' files are served from, each followed by a file's key: the bucket's own
 * address, and the app's copy under `next dev`.
 *   ["https://assets.xhire.net/", "http://localhost:3000/dev/assets/"]
 */
export type AssetBases = string[];

/**
 * The entry the properties make, or what is wrong with them.
 *   { name: ["Hiring"], content: ["We hire in a week."] } → { title: "Hiring", body: "We hire in a week." }
 *   { content: [{ html: "<p>Hi</p>" }] }                  → invalid_request, HTML
 *   { published: ["next week"] }                          → invalid_request, a date
 */
export function entryOf(properties: Properties, bases: AssetBases): Entry | Refusal {
	/** Each property read; the first one that is wrong refuses the whole entry. */
	const fields = [
		titleField(properties),
		descriptionField(properties),
		bodyField(properties),
		tagsField(properties),
		imageField(properties, bases),
		slugField(properties),
		statusField(properties),
		publishedField(properties),
	];
	const wrong = fields.find(isRefusal);
	if (wrong !== undefined) return wrong;

	/** What they say, together: { title: "Hiring" } and { tags: ["hiring"] } → { title, tags }. */
	return fields.filter(isField).reduce<Entry>((entry, field) => Object.assign(entry, field), {});
}

/** Whether a property read is a field of the entry, not a refusal. */
function isField(field: Partial<Entry> | Refusal): field is Partial<Entry> {
	return !isRefusal(field);
}

/**
 * The name, as the title.
 *   { name: ["Hiring"] } → { title: "Hiring" };  { name: [3] } → invalid_request
 */
function titleField(properties: Properties): Partial<Entry> | Refusal {
	const title = firstText(properties, "name");
	if (title === null || isRefusal(title)) return orNothing(title);
	return { title };
}

/**
 * The summary, as the description.
 *   { summary: ["How we hire."] } → { description: "How we hire." }
 */
function descriptionField(properties: Properties): Partial<Entry> | Refusal {
	const description = firstText(properties, "summary");
	if (description === null || isRefusal(description)) return orNothing(description);
	return { description };
}

/**
 * A property's one text; null when it is not sent.
 *   ({ name: ["Hiring"] }, "name") → "Hiring";  ({}, "name") → null;  ({ name: [3] }, "name") → invalid_request
 */
function firstText(properties: Properties, property: string): string | null | Refusal {
	const values = properties[property];
	if (values === undefined) return null;
	const text = z.string().safeParse(values.at(0));
	if (!text.success) return refused("invalid_request", `Send ${property} as text.`);
	return text.data;
}

/** A property not sent as nothing to add, a refusal as it is: null → {}. */
function orNothing(value: null | Refusal): Partial<Entry> | Refusal {
	if (value === null) return {};
	return value;
}

/**
 * The content, as the body: Markdown text, a string, or an object holding it as its `value`.
 * HTML is refused, as a post is MDX and we do not turn one into the other.
 *   { content: ["We hire in a week."] }                → { body: "We hire in a week." }
 *   { content: [{ value: "We hire in a week." }] }     → { body: "We hire in a week." }
 *   { content: [{ html: "<p>We hire…</p>" }] }         → invalid_request
 */
function bodyField(properties: Properties): Partial<Entry> | Refusal {
	const values = properties.content;
	if (values === undefined) return {};
	const content = ContentSchema.safeParse(values.at(0));
	if (!content.success)
		return refused("invalid_request", "Send content as Markdown text, not HTML.");
	return { body: content.data };
}

/** Content as Markdown text: a string, or an object holding it as its `value`, and nothing else. */
const ContentSchema = z.union([
	z.string(),
	z.strictObject({ value: z.string() }).transform(({ value }) => value),
]);

/**
 * The categories, as the tags, each once, in order.
 *   { category: ["hiring", "ai", "hiring"] } → { tags: ["hiring", "ai"] }
 *   { category: [{ type: ["h-card"] }] }     → invalid_request (a person tagged)
 */
function tagsField(properties: Properties): Partial<Entry> | Refusal {
	const values = properties.category;
	if (values === undefined) return {};
	const tags = z.array(z.string()).safeParse(values);
	if (!tags.success) return refused("invalid_request", "Send each category as text.");
	return { tags: [...new Set(tags.data)] };
}

/**
 * The preview image: the featured image, else the first photo, each an address in xhire-assets,
 * as the media endpoint gives one, alone or as an object's `value` (with its `alt`).
 *   { featured: ["https://assets.xhire.net/blog/media/8c2e….png"] } → { image: "blog/media/8c2e….png" }
 *   { photo: [{ value: "https://assets.xhire.net/blog/…", alt: "…" }] } → { image: "blog/…" }
 *   { photo: ["https://example.com/a.png"] }                           → invalid_request
 */
function imageField(properties: Properties, bases: AssetBases): Partial<Entry> | Refusal {
	const value = (properties.featured ?? properties.photo)?.at(0);
	if (value === undefined) return {};
	const url = ImageUrlSchema.safeParse(value);
	const key = url.success ? assetKeyOf(url.data, bases) : null;
	if (key === null)
		return refused(
			"invalid_request",
			"Upload the image to the media endpoint first, and send the address it gives.",
		);
	return { image: key };
}

/** An image's address, alone or as an object's `value`, beside its alt text. */
const ImageUrlSchema = z.union([
	z.string(),
	z.strictObject({ value: z.string(), alt: z.string().optional() }).transform(({ value }) => value),
]);

/**
 * A file's key in xhire-assets, from its address there; null for an address anywhere else, or
 * for a file that is not a post's image.
 *   ("https://assets.xhire.net/blog/3f9a…/8c2e….png", bases) → "blog/3f9a…/8c2e….png"
 *   ("https://assets.xhire.net/brand/logo.svg", bases)      → null
 *   ("https://example.com/blog/a/b.png", bases)             → null
 */
export function assetKeyOf(url: string, bases: AssetBases): string | null {
	const base = bases.find((each) => url.startsWith(each));
	if (base === undefined) return null;
	const key = PostAssetSchema.safeParse(url.slice(base.length));
	if (!key.success) return null;
	return key.data;
}

/**
 * The slug, as mp-slug sends it.
 *   { "mp-slug": ["hiring-in-a-week"] } → { slug: "hiring-in-a-week" }
 *   { "mp-slug": ["Hiring In A Week"] } → invalid_request
 */
function slugField(properties: Properties): Partial<Entry> | Refusal {
	const values = properties["mp-slug"];
	if (values === undefined) return {};
	const slug = PostSlugSchema.safeParse(values.at(0));
	if (!slug.success)
		return refused(
			"invalid_request",
			"Send mp-slug in lower case letters, digits and single hyphens: hiring-in-a-week.",
		);
	return { slug: slug.data };
}

/**
 * Whether it is a draft or goes public, as the post-status extension says.
 *   { "post-status": ["draft"] } → { status: "draft" }
 *   { "post-status": ["private"] } → invalid_request
 */
function statusField(properties: Properties): Partial<Entry> | Refusal {
	const values = properties["post-status"];
	if (values === undefined) return {};
	const status = z.enum(["draft", "published"]).safeParse(values.at(0));
	if (!status.success) return refused("invalid_request", "Send post-status as draft or published.");
	return { status: status.data };
}

/**
 * When it goes public: an ISO 8601 date and time with its offset (Z for UTC), so the moment never
 * depends on where the server runs.
 *   { published: ["2026-11-02T09:00:00+02:00"] } → { published: 1793602800000 } (07:00 UTC)
 *   { published: ["2026-11-02T09:00:00"] }       → invalid_request, no offset
 *   { published: ["next week"] }                 → invalid_request
 */
function publishedField(properties: Properties): Partial<Entry> | Refusal {
	const values = properties.published;
	if (values === undefined) return {};
	const moment = z.iso
		.datetime({ offset: true })
		.transform((date) => Date.parse(date))
		.safeParse(values.at(0));
	if (!moment.success)
		return refused(
			"invalid_request",
			"Send published as an ISO 8601 date and time with its offset: 2026-11-02T09:00:00+02:00.",
		);
	return { published: moment.data };
}

/**
 * A language's text, with what the entry says of it; what it does not say stays.
 *   ({ title: "Hiring", tags: ["ai"], … }, { title: "Hiring in a week" })
 *   → { title: "Hiring in a week", tags: ["ai"], … }
 */
export function withEntry(text: PostText, entry: Entry): PostText {
	return {
		title: entry.title ?? text.title,
		description: entry.description ?? text.description,
		tags: entry.tags ?? text.tags,
		image: entry.image ?? text.image,
		body: entry.body ?? text.body,
	};
}

/**
 * The language an entry is written in, when the request does not say: Arabic when its name or
 * content holds Arabic letters, else English.
 *   { title: "Hiring in a week" } → "en";  an Arabic title → "ar";  {} → "en"
 */
export function languageOf(entry: Entry): Locale {
	const texts = [entry.title, entry.body].filter((text) => text !== undefined);
	if (texts.some((text) => ARABIC.test(text))) return "ar";
	return "en";
}

/** A letter of the Arabic script. */
const ARABIC = /\p{Script=Arabic}/u;

/**
 * The slug a new post takes: its mp-slug, else one made from its name (slugOf); null when there
 * is neither, or the name has no Latin letters or digits to make one of (an Arabic name).
 *   { slug: "hiring" }               → "hiring"
 *   { title: "Hiring in a week" }    → "hiring-in-a-week"
 *   an Arabic title, or no title     → null
 */
export function slugFor(entry: Entry): string | null {
	if (entry.slug !== undefined) return entry.slug;
	if (entry.title === undefined) return null;
	const slug = slugOf(entry.title);
	if (slug === "") return null;
	return slug;
}

/**
 * Whether an entry is a draft or goes public: a create with no post-status goes public, as
 * Micropub has it.
 *   { status: "draft" } → "draft";  {} → "published"
 */
export function statusOf(entry: Entry): EntryStatus {
	if (entry.status === undefined) return "published";
	return entry.status;
}

/**
 * When a post goes public, as publishing takes it: the entry's published date, else when it
 * first went public (or now, the first time).
 *   { published: 1793602800000 } → 1793602800000;  {} → "keep"
 */
export function whenOf(entry: Entry): number | "keep" {
	if (entry.published === undefined) return "keep";
	return entry.published;
}

/**
 * What is wrong with a text for a post to hold it, in the words the client sees: a title, a
 * description, the tags or the body past what a post takes; null when it fits.
 *   { title: "x".repeat(201), … } → invalid_request, the title is too long
 *   { tags: six tags, … }         → invalid_request, at most 5 categories
 */
export function textProblem(text: PostText): Refusal | null {
	if (PostTextSchema.safeParse(text).success) return null;
	return refused(
		"invalid_request",
		`A post takes a name of up to ${MAX_TITLE_LENGTH} characters, a summary of up to ${MAX_DESCRIPTION_LENGTH}, and up to ${MAX_TAGS} categories of up to ${MAX_TAG_LENGTH} each.`,
	);
}
