/**
 * The blog as an RSS 2.0 feed (/blog/feed.xml), for feed readers: the channel, and an item per
 * public post, newest first, each in the language it was chosen in.
 *
 *   rss({ url: "https://xhire.net/blog", self: "https://xhire.net/blog/feed.xml",
 *     title: "Xhire blog", description: "…", language: "en",
 *     items: [{ url: "https://xhire.net/blog/hiring", title: "Hiring & you", description: "…",
 *       publishedAt: 1767225600000 }] })
 *   → <?xml …?><rss version="2.0" …><channel><title>Xhire blog</title>…
 *       <item><title>Hiring &amp; you</title>…<pubDate>Thu, 01 Jan 2026 00:00:00 GMT</pubDate>…
 */
import type { Locale } from "@xhire/common";

/** A post in the feed. */
export type FeedItem = {
	url: string;
	title: string;
	description: string;
	/** When it went public, in ms since the epoch. */
	publishedAt: number;
};

/** The feed's channel, and its posts. */
export type Feed = {
	/** The blog's page. */
	url: string;
	/** The feed's own address. */
	self: string;
	title: string;
	description: string;
	language: Locale;
	items: FeedItem[];
};

/** The feed, as RSS 2.0's XML. */
export function rss(feed: Feed): string {
	const items = feed.items.map(item).join("");
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
		"<channel>",
		`<title>${xml(feed.title)}</title>`,
		`<link>${xml(feed.url)}</link>`,
		`<description>${xml(feed.description)}</description>`,
		`<language>${feed.language}</language>`,
		`<atom:link href="${xml(feed.self)}" rel="self" type="application/rss+xml"/>`,
		items,
		"</channel>",
		"</rss>",
	].join("");
}

/** A post's item. Its link is its id, the one address it keeps. */
function item({ url, title, description, publishedAt }: FeedItem): string {
	return [
		"<item>",
		`<title>${xml(title)}</title>`,
		`<link>${xml(url)}</link>`,
		`<guid isPermaLink="true">${xml(url)}</guid>`,
		`<pubDate>${new Date(publishedAt).toUTCString()}</pubDate>`,
		`<description>${xml(description)}</description>`,
		"</item>",
	].join("");
}

/** A text with XML's special characters escaped: `Hiring & "you"` → `Hiring &amp; &quot;you&quot;`. */
function xml(text: string): string {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;");
}
