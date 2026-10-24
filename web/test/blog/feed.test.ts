import { describe, expect, it } from "vitest";

import { rss } from "@/blog/feed";

/** January 1st, 2026, midnight UTC, in ms since the epoch. */
const NEW_YEAR = Date.UTC(2026, 0, 1);

const FEED = {
	url: "https://xhire.net/blog",
	self: "https://xhire.net/blog/feed.xml",
	title: "Xhire blog",
	description: "Notes on hiring.",
	language: "en" as const,
	items: [
		{
			url: "https://xhire.net/blog/hiring",
			title: 'Hiring & "you"',
			description: "<Why> it's slow",
			publishedAt: NEW_YEAR,
		},
	],
};

describe("rss", () => {
	it("describes the blog's channel, pointing at itself", () => {
		const xml = rss(FEED);

		expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"')).toBe(true);
		expect(xml).toContain("<title>Xhire blog</title><link>https://xhire.net/blog</link>");
		expect(xml).toContain("<language>en</language>");
		expect(xml).toContain('<atom:link href="https://xhire.net/blog/feed.xml" rel="self"');
	});

	it("lists each post, escaped, with its link as its id and its date in RFC 822", () => {
		expect(rss(FEED)).toContain(
			"<item><title>Hiring &amp; &quot;you&quot;</title>" +
				"<link>https://xhire.net/blog/hiring</link>" +
				'<guid isPermaLink="true">https://xhire.net/blog/hiring</guid>' +
				"<pubDate>Thu, 01 Jan 2026 00:00:00 GMT</pubDate>" +
				"<description>&lt;Why&gt; it&apos;s slow</description></item>",
		);
	});

	it("has no items for a blog with no posts", () => {
		expect(rss({ ...FEED, items: [] })).not.toContain("<item>");
	});
});
