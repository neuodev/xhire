/**
 * The images our admins upload for a post (its preview image, the pictures in its text), as the
 * editor checks them before sending and the upload action again on arrival: each type we take,
 * its size, and the key it is stored under in xhire-assets; how one is written into a post; and
 * how the library of every one uploaded is searched.
 */
import { type PostId, searchable, storage } from "@xhire/common";

/**
 * The image types a post takes, and each one's extension in its key. SVG is ours to trust: only
 * our admins upload.
 */
export const IMAGE_TYPES: Record<string, string> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
	"image/gif": "gif",
	"image/svg+xml": "svg",
};

/**
 * The largest image, in bytes: 5 MB, ample for a 1200×630 preview or a screenshot, and within
 * the 6 MB a server action takes (next.config.ts).
 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * What is wrong with an image:
 *   image-type  not one of IMAGE_TYPES (a PDF, a HEIC from a phone)
 *   image-size  over MAX_IMAGE_BYTES
 */
export type ImageProblem = "image-type" | "image-size";

/**
 * What is wrong with the image, or null when it can be uploaded.
 *   { type: "image/png", size: 200_000 }       → null
 *   { type: "application/pdf", size: 1000 }    → "image-type"
 *   { type: "image/png", size: 6 * 1024 ** 2 } → "image-size"
 */
export function imageProblem(file: { type: string; size: number }): ImageProblem | null {
	if (!Object.hasOwn(IMAGE_TYPES, file.type)) return "image-type";
	if (file.size > MAX_IMAGE_BYTES) return "image-size";
	return null;
}

/**
 * An image's alt text, from the name of the file it was uploaded as: without its extension, or
 * the brackets Markdown's alt text cannot hold.
 *   "team photo.png" → "team photo";  "[draft] v2.final.jpg" → "draft v2.final"
 */
export function altOf(name: string): string {
	return name.replace(/\.[^.]+$/, "").replace(/[[\]]/g, "");
}

/** Where the blog's images are in xhire-assets: a folder per post. */
export const BLOG_ASSETS = storage.blog.folder;

/**
 * A new image's key in xhire-assets: in the post's folder, under a random name, so it is never
 * overwritten and its address can be cached for good. Throws for a type imageProblem refuses.
 *   (post "3f9a…", "image/png") → "blog/3f9a…/8c2e4d6f-….png"
 */
export function imageKey({ postId, type }: { postId: PostId; type: string }): string {
	return imageKeyIn(postId, type);
}

/**
 * A new image's key in this folder of the blog's, which an image no post names yet goes in too.
 *   ("media", "image/png") → "blog/media/8c2e4d6f-….png"
 */
export function imageKeyIn(folder: string, type: string): string {
	const extension = IMAGE_TYPES[type];
	if (extension === undefined) throw new Error(`${type} is not an image type a post takes`);
	return storage.blog.image(folder, `${crypto.randomUUID()}.${extension}`);
}

/** An image in the library: its key in xhire-assets, its name, and when it was uploaded (ms). */
export type LibraryImage = { key: string; name: string; uploadedAt: number };

/**
 * The library's images whose name holds what is searched for, whatever its case or accents,
 * newest first as they come; every one for an empty search.
 *   ([team photo.png, Café menu.jpg], "cafe") → [Café menu.jpg]
 */
export function searchImages(images: LibraryImage[], query: string): LibraryImage[] {
	const wanted = searchable(query.trim());
	if (wanted === "") return images;
	return images.filter((image) => searchable(image.name).includes(wanted));
}
