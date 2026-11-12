import type { Locale } from "@xhire/common";
import type { PostAuthor } from "@xhire/db/schemas";
import { getFormatter, getTranslations } from "next-intl/server";

import { namesOf } from "@/blog/authors";

/**
 * A post's details, in the language the post is read in (`locale`), as they sit within its text,
 * whatever the page's language, and in Western digits.
 */

/** When a post went public: "January 1, 2026", "1 يناير 2026". */
export async function PostDate({ publishAt, locale }: { publishAt: number; locale: Locale }) {
	const format = await getFormatter({ locale });
	return (
		<time dateTime={new Date(publishAt).toISOString()}>
			{format.dateTime(publishAt, { dateStyle: "long", numberingSystem: "latn" })}
		</time>
	);
}

/** How long a post takes to read: "5 min read", "قراءة في 5 دقائق". */
export async function ReadingTime({ minutes, locale }: { minutes: number; locale: Locale }) {
	const t = await getTranslations({ locale, namespace: "blog" });
	const format = await getFormatter({ locale });
	const shown = format.number(minutes, { numberingSystem: "latn" });
	return <span>{t("minutes", { count: minutes, shown })}</span>;
}

/**
 * Who wrote a post, before its date: their names in the post's language (namesOf), in ink, then
 * the dot before the date. Nothing for a post with no authors (one published before they were
 * kept).
 *   [Galal, Omar] → "Galal Adel and Omar Nabil ·"
 */
export function Byline({ authors, locale }: { authors: PostAuthor[]; locale: Locale }) {
	if (authors.length === 0) return null;
	const names = namesOf(
		authors.map((author) => author.name),
		locale,
	);
	return (
		<>
			<span className="text-ink">{names}</span>
			<span aria-hidden>·</span>
		</>
	);
}

/** A post's topics, as DESIGN.md's mono eyebrow: "HIRING · EGYPT". */
export function Tags({ tags }: { tags: string[] }) {
	if (tags.length === 0) return null;
	return <p className="text-mono-eyebrow text-mute uppercase">{tags.join(" · ")}</p>;
}
