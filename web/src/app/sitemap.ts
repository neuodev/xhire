import { route } from "@xhire/common";
import type { MetadataRoute } from "next";

import { blogPosts } from "@/server/blog";
import { appOrigin } from "@/server/links";

/**
 * Read on each request, not at build: the posts are in D1, which the build cannot reach. What it
 * reads is cached (server/blog.ts).
 */
export const dynamic = "force-dynamic";

/**
 * Our public pages, for search engines: the landing page, the privacy policy, the contact form, the
 * blog, and each public post, as of its last update. The blog changes when its newest post does.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const origin = appOrigin();
	const posts = await blogPosts();
	const newest = posts.at(0);
	const blog: MetadataRoute.Sitemap[number] = { url: route("blog", {}, { origin }) };
	if (newest !== undefined) blog.lastModified = new Date(newest.revisedAt);

	return [
		{ url: route("home", {}, { origin }) },
		{ url: route("privacy", {}, { origin }) },
		{ url: route("contact", {}, { origin }) },
		blog,
		...posts.map((post) => ({
			url: route("blogPost", { slug: post.slug }, { origin }),
			lastModified: new Date(post.revisedAt),
		})),
	];
}
