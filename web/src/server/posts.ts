"use server";

import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireAdmin } from "@/auth/admin";
import { type ImageProblem, imageKey, imageProblem } from "@/blog/images";
import { publicBucket } from "@/server/bucket";

/**
 * Our admins' actions on the blog's posts, from /admin/blog. Every export of a "use server" file
 * is a public endpoint the browser can call, so each checks the admin, and nothing else is
 * exported from here.
 */

/**
 * How long a browser or Cloudflare keeps an uploaded image, in seconds: a year, the most HTTP
 * caches honour. An image's key is new for every upload, so what is at an address never changes.
 */
const IMAGE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/**
 * Uploads an image for a post (its preview image, or a picture in its text) to xhire-assets, as
 * the admin, and gives its key; what is wrong with it otherwise. A post that does not exist is a
 * 404. The form sends the post's id as `postId` and the file as `image`:
 *   a 200 KB PNG for post 3f9a… → { key: "blog/3f9a…/8c2e….png" }
 *   a PDF                       → "image-type"
 */
export async function uploadImage(data: FormData): Promise<{ key: string } | ImageProblem> {
	await requireAdmin();
	const postId = z.uuid().parse(data.get("postId"));
	const image = z.instanceof(File).parse(data.get("image"));
	const problem = imageProblem(image);
	if (problem !== null) return problem;
	if ((await models.posts.get(postId)) === null) notFound();

	const key = imageKey({ postId, type: image.type });
	await publicBucket().put(key, await image.arrayBuffer(), {
		httpMetadata: {
			contentType: image.type,
			cacheControl: `public, max-age=${IMAGE_MAX_AGE_SECONDS}, immutable`,
		},
	});
	return { key };
}
