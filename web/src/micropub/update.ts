/**
 * A Micropub update (https://www.w3.org/TR/micropub/#update), read into the change it makes to a
 * language's text, and that change applied. An update replaces properties, adds categories, and
 * deletes properties whole or categories one by one:
 *
 *   { "replace": { "name": ["Hiring in a week"] },
 *     "add": { "category": ["ai"] },
 *     "delete": { "category": ["draft"] } }
 *
 * The slug, the status and the date are replaced, never added to or deleted: a post always has
 * them.
 */
import type { PostText } from "@xhire/db/schemas";
import { z } from "zod";

import { isRefusal, type Refusal, refused } from "@/micropub/answer";
import {
	type AssetBases,
	type Entry,
	entryOf,
	PropertiesSchema,
	withEntry,
} from "@/micropub/entry";

/** A text's field an update can empty, by deleting its property. */
export type ClearedField = "title" | "description" | "body" | "tags" | "image";

/**
 * What an update changes:
 *   replace { name: ["Hiring"] }, add { category: ["ai"] }, delete ["photo"]
 *   → { replace: { title: "Hiring" }, addTags: ["ai"], removeTags: [], cleared: ["image"] }
 */
export type Change = {
	/** What it replaces, as an entry; the slug, status and date among it. */
	replace: Entry;
	/** The categories it adds, after the post's. */
	addTags: string[];
	/** The categories it takes off. */
	removeTags: string[];
	/** The fields it empties. */
	cleared: ClearedField[];
};

/**
 * The update's three parts, as sent: each may be left out, which replaces, adds or deletes
 * nothing; `delete` is a list of names or of values.
 */
export const UpdatePartsSchema = z.strictObject({
	replace: PropertiesSchema.default({}),
	add: PropertiesSchema.default({}),
	delete: z.union([z.array(z.string()), PropertiesSchema]).default([]),
});

/** The update's parts, as read (UpdatePartsSchema): every part there, maybe empty. */
export type UpdateParts = z.infer<typeof UpdatePartsSchema>;

/** Categories, as text; none when the property is not sent. */
const TagsSchema = z.array(z.string()).default([]);

/** Each property an update can delete whole, with the field it empties. */
const CLEARED: Record<string, ClearedField> = {
	name: "title",
	summary: "description",
	content: "body",
	category: "tags",
	featured: "image",
	photo: "image",
};

/** The properties a post always has, which an update replaces but never deletes. */
const ALWAYS_KEPT = ["mp-slug", "post-status", "published"];

/**
 * The change the update makes, or what is wrong with it.
 *   { replace: { content: ["New body"] } }       → { replace: { body: "New body" }, … }
 *   { add: { name: ["Another"] } }                → invalid_request, only categories are added
 *   { delete: ["mp-slug"] }                       → invalid_request, the slug is replaced
 */
export function changeOf(parts: UpdateParts, bases: AssetBases): Change | Refusal {
	/** What it replaces, read as a create's properties are. */
	const replace = entryOf(parts.replace, bases);
	if (isRefusal(replace)) return replace;

	/** The categories added, and the deletions. */
	const addTags = addedTags(parts.add);
	if (isRefusal(addTags)) return addTags;
	const deletion = deletionOf(parts.delete);
	if (isRefusal(deletion)) return deletion;

	return { replace, addTags, ...deletion };
}

/**
 * The categories an update adds; anything else added is refused, as a post holds one of it.
 *   { category: ["ai", "hiring"] } → ["ai", "hiring"];  { name: ["x"] } → invalid_request
 */
function addedTags(add: Record<string, unknown[]>): string[] | Refusal {
	const { category, ...rest } = add;
	if (Object.keys(rest).length > 0)
		return refused("invalid_request", "Only categories can be added to; replace the rest.");
	const tags = TagsSchema.safeParse(category);
	if (!tags.success) return refused("invalid_request", "Send each category as text.");
	return tags.data;
}

/**
 * What an update deletes: properties whole, by name, or categories one by one.
 *   ["photo", "summary"]      → { cleared: ["image", "description"], removeTags: [] }
 *   { category: ["draft"] }   → { cleared: [], removeTags: ["draft"] }
 *   ["post-status"]           → invalid_request, replaced only
 */
function deletionOf(
	deleted: string[] | Record<string, unknown[]>,
): Pick<Change, "cleared" | "removeTags"> | Refusal {
	if (Array.isArray(deleted)) return clearedOf(deleted);

	/** Values deleted one by one, which only categories have: a post holds one of the rest. */
	const { category, ...rest } = deleted;
	if (Object.keys(rest).length > 0)
		return refused("invalid_request", "Only categories can be deleted one by one.");
	const tags = TagsSchema.safeParse(category);
	if (!tags.success) return refused("invalid_request", "Send each category as text.");
	return { cleared: [], removeTags: tags.data };
}

/**
 * The fields the properties deleted whole empty; a property we do not keep is ignored, and one a
 * post always has (its slug, status, date) refused.
 *   ["photo", "syndication"] → { cleared: ["image"], removeTags: [] }
 *   ["published"]            → invalid_request
 */
function clearedOf(names: string[]): Pick<Change, "cleared" | "removeTags"> | Refusal {
	const kept = names.find((name) => ALWAYS_KEPT.includes(name));
	if (kept !== undefined)
		return refused("invalid_request", `A post always has its ${kept}: replace it instead.`);
	const cleared = names.flatMap((name) => {
		const field = CLEARED[name];
		if (field === undefined) return [];
		return [field];
	});
	return { cleared: [...new Set(cleared)], removeTags: [] };
}

/**
 * The text, changed: replaced first, then emptied, then its categories added to and taken off,
 * each once.
 *   ({ title: "Hiring", tags: ["draft"], … }, { replace: { title: "Hiring in a week" },
 *     addTags: ["ai"], removeTags: ["draft"], cleared: [] })
 *   → { title: "Hiring in a week", tags: ["ai"], … }
 */
export function changedText(text: PostText, change: Change): PostText {
	/** Replaced, then each field cleared emptied: no title, no image. */
	const replaced = withEntry(text, change.replace);
	const cleared: PostText = {
		title: clearedOr(change, "title", replaced.title, ""),
		description: clearedOr(change, "description", replaced.description, ""),
		body: clearedOr(change, "body", replaced.body, ""),
		tags: clearedOr(change, "tags", replaced.tags, []),
		image: clearedOr(change, "image", replaced.image, null),
	};

	/** The categories: ["draft", "hiring"] + ["ai"] − ["draft"] → ["hiring", "ai"]. */
	const tags = [...new Set([...cleared.tags, ...change.addTags])].filter(
		(tag) => !change.removeTags.includes(tag),
	);
	return { ...cleared, tags };
}

/** A field's value, or its empty one when the change clears it. */
function clearedOr<T>(change: Change, field: ClearedField, value: T, empty: T): T {
	if (change.cleared.includes(field)) return empty;
	return value;
}
