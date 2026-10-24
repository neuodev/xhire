// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { isPublishable, PostSlugSchema, PostTagsSchema } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { parse } from "@/blog/parse";
import { SAMPLE_ARTICLES, type SampleArticle } from "@/components/dev/articles";
import { contentExtensions, mdxOf } from "@/components/posts/content";

/** A sample's body, each picture at an address such as an upload gives. */
function bodyOf(article: SampleArticle): string {
	return article.body((id) => `https://assets.xhire.net/blog/sample/${id}.svg`);
}

/** The MDX the post editor writes back after opening `markdown`. */
function roundTrip(markdown: string): string {
	const editor = new Editor({
		extensions: contentExtensions({ placeholder: "" }),
		content: markdown,
		contentType: "markdown",
	});
	const written = mdxOf(editor);
	editor.destroy();
	return written;
}

describe.each(SAMPLE_ARTICLES)("$slug", (article) => {
	it("is a post that publishes: a valid slug and tags, and a title, preview image and body", () => {
		expect(PostSlugSchema.safeParse(article.slug).success).toBe(true);
		expect(PostTagsSchema.safeParse(article.tags).success).toBe(true);
		expect(
			isPublishable({ title: article.title, image: "blog/a/b.svg", body: bodyOf(article) }),
		).toBe(true);
	});

	it("is MDX a post can hold, with sections for its table of contents", () => {
		const { post, problems } = parse(bodyOf(article));

		expect(problems).toEqual([]);
		expect(post?.headings.length).toBeGreaterThan(2);
	});

	it("places every picture it has, and only those", () => {
		const placed: string[] = [];
		article.body((id) => {
			placed.push(id);
			return `https://assets.xhire.net/blog/sample/${id}.svg`;
		});

		expect(placed.sort()).toEqual(article.figures.map(({ id }) => id).sort());
	});

	it("comes out of the editor as MDX a post can still hold, with every section", () => {
		const { post, problems } = parse(roundTrip(bodyOf(article)));

		expect(problems).toEqual([]);
		expect(post?.headings).toEqual(parse(bodyOf(article)).post?.headings);
	});

	it("draws its pictures as SVG", () => {
		for (const figure of [article.cover, ...article.figures])
			expect(figure.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg".*<\/svg>$/s);
	});
});
