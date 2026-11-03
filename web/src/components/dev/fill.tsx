"use client";

import { LOCALES, type Locale, type PostId, type UserId } from "@xhire/common";
import type { PostText } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { assetUrl } from "@/blog/posts";
import { SAMPLE_ARTICLES, type SampleArticle, type SampleFigure } from "@/components/dev/articles";
import { useCommand } from "@/components/dev/commands";
import { withFonts } from "@/components/dev/fonts";
import type { PostForm } from "@/components/posts/schema";
import { createPost, savePost, uploadImage } from "@/server/posts";

/** A post the palette filled: its id, a new one's on the new post page, and what it now holds. */
export type Filled = {
	/** The post's id: the page's own, or the one just made on the new post page. */
	id: PostId;
	/** What the post now holds: its slug, its authors, and its text in each language. */
	form: PostForm;
};

/** The post being edited, as filling it needs it. */
type Editing = {
	/** The post's id; null on the new post page until a save made one. */
	postId: PostId | null;
	/** Its address as the editor holds it, kept when another language already has text. */
	slug: string;
	/** Who the filled article is by: the post's authors as the editor holds them. */
	authors: UserId[];
	/** Each language's text as the editor holds it, kept beside the article where it has some. */
	texts: PostForm["texts"];
	/** The post was filled: the editor opens on it. */
	onFilled(filled: Filled): void;
};

/**
 * The palette's commands filling the post editor with a sample article (components/dev/
 * articles.ts), one each, English then Arabic: "Fill with the post “Every job now gets a flood of
 * applications”". Nothing to see on the page; each registers its command while the editor is
 * there. Development only, as the palette is.
 */
export function SampleCommands(editing: Editing) {
	return SAMPLE_ARTICLES.map((article) => (
		<FillCommand key={article.slug} article={article} {...editing} />
	));
}

/**
 * One article's command. Filling makes the post when the page has none yet, uploads the article's
 * cover and pictures to it, saves the article as the post's text in its language, by the post's
 * authors, then hands the post to the editor (onFilled), which opens on it. Another language that
 * already has text stays, so filling the English article, then the Arabic one, makes a post in
 * both; one with nothing written in it goes.
 */
function FillCommand({ article, ...editing }: Editing & { article: SampleArticle }) {
	const t = useTranslations("commands");
	useCommand({
		id: `fill-post-${article.slug}`,
		section: "fill",
		label: t("fillPost", { title: article.title }),
		run: async () => editing.onFilled(await fillPost({ ...editing, article })),
	});
	return null;
}

/**
 * Writes the article into the post, making the post first when there is none. The post keeps
 * its address when another language has text; otherwise it moves to the article's slug or,
 * should another post have that (filled before), the slug with a random end.
 *   "ai-hiring-rules" free → "ai-hiring-rules";  taken → "ai-hiring-rules-3f9a"
 */
async function fillPost({
	postId,
	slug,
	authors,
	texts,
	article,
}: Omit<Editing, "onFilled"> & { article: SampleArticle }): Promise<Filled> {
	/** The post the article goes into: the page's, or one made for it now. */
	const id = await postFor({ postId, article });

	/**
	 * The article's pictures uploaded to the post all at once, their keys in the order sent: the
	 * cover's first, the figures' after it.
	 *   a cover and 1 figure → ["blog/3f9a…/8c2e….svg", "blog/3f9a…/1b7d….svg"]
	 */
	const [image, ...keys] = await Promise.all(
		[article.cover, ...article.figures].map((figure) => upload(id, figure)),
	);
	if (image === undefined) throw new Error("The cover did not upload");

	/** The article in its language, the cover as its preview image, its body placing each figure. */
	const text: PostText = {
		title: article.title,
		description: article.description,
		tags: article.tags,
		image,
		body: article.body(sourcesOf({ article, keys })),
	};

	/**
	 * The post's other languages that hold something, which stay beside the article, and the
	 * addresses to try: the post's own while it keeps one, else the article's, then a suffixed one.
	 *   filling Arabic beside an English text → { en: … } kept, at the post's slug
	 *   filling English on an empty new post → nothing kept, at "ai-application-flood"
	 */
	const kept = keptTexts(texts, article.locale);
	const slugs = Object.keys(kept).length > 0 ? [slug] : [article.slug, suffixed(article.slug)];

	/**
	 * The post saved at the first of those addresses no other post has; failing all, filling
	 * gives up.
	 */
	for (const each of slugs) {
		const form: PostForm = { slug: each, authors, texts: { ...kept, [article.locale]: text } };
		if ((await savePost({ id, form })) !== "taken") return { id, form };
	}
	throw new Error(`No free slug for ${article.slug}`);
}

/**
 * The texts in languages other than `locale` that hold something (a title or a body), which
 * filling keeps; an empty one, as the new post page opens with, goes.
 *   ({ ar: empty, en: "Hiring…" }, "ar") → { en: "Hiring…" };  ({ ar: empty }, "en") → {}
 */
function keptTexts(texts: PostForm["texts"], locale: Locale): Partial<Record<Locale, PostText>> {
	return Object.fromEntries(
		LOCALES.flatMap((each): [Locale, PostText][] => {
			const text = texts[each];
			if (each === locale || text === undefined) return [];
			if (text.title.trim() === "" && text.body.trim() === "") return [];
			return [[each, text]];
		}),
	);
}

/**
 * Where a figure's picture is, from its id, as the article's body asks for one: the address of
 * its key in `keys`, which hold the figures' uploads in their order. Throws for an id the article
 * has no figure for.
 *   "per-minute" → "https://assets.xhire.net/blog/3f9a…/1b7d….svg";  "missing" → throws
 */
function sourcesOf({
	article,
	keys,
}: {
	article: SampleArticle;
	keys: string[];
}): (figureId: string) => string {
	/** Each figure's key by its id: "per-minute" → "blog/3f9a…/1b7d….svg". */
	const placed = new Map(article.figures.map((figure, index) => [figure.id, keys.at(index)]));

	return (figureId) => {
		const key = placed.get(figureId);
		if (key === undefined) throw new Error(`${article.slug} has no figure ${figureId}`);
		return assetUrl(key);
	};
}

/**
 * The post to fill: the page's, or a new one in the article's language at its slug (suffixed if
 * it is taken).
 */
async function postFor({
	postId,
	article,
}: {
	postId: PostId | null;
	article: SampleArticle;
}): Promise<PostId> {
	if (postId !== null) return postId;

	/**
	 * A new post at the article's slug or, should another post have that, at the slug with a
	 * random end; failing both, filling gives up.
	 *   "ai-hiring-rules" taken → made at "ai-hiring-rules-3f9a"
	 */
	for (const slug of [article.slug, suffixed(article.slug)]) {
		const created = await createPost({
			form: {
				slug,
				locale: article.locale,
				title: article.title,
				description: article.description,
			},
		});
		if (created !== "taken") return created.id;
	}
	throw new Error(`No free slug for ${article.slug}`);
}

/**
 * The slug with four random characters on its end.
 *   "ai-hiring-rules" → "ai-hiring-rules-3f9a"
 */
function suffixed(slug: string): string {
	return `${slug}-${crypto.randomUUID().slice(0, "3f9a".length)}`;
}

/**
 * Uploads a picture to the post as the writer would a file, with the site's fonts inside it
 * (withFonts), and gives its key.
 */
async function upload(postId: PostId, figure: SampleFigure): Promise<string> {
	/**
	 * The form a file input sends: the post's id, and the SVG, fonts and all, as a file of its
	 * name.
	 */
	const data = new FormData();
	data.set("postId", postId);
	data.set(
		"image",
		new File([await withFonts(figure.svg)], figure.name, { type: "image/svg+xml" }),
	);

	const uploaded = await uploadImage(data);
	if (typeof uploaded === "string") throw new Error(`${figure.name} did not upload: ${uploaded}`);
	return uploaded.key;
}
