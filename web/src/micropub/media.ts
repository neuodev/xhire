/**
 * An upload to the Micropub media endpoint (https://www.w3.org/TR/micropub/#media-endpoint), read:
 * a multipart form holding one file, named `file`, and the token, as a bearer or the form's
 * access_token. The file is an image a post takes, as the editor's are (blog/images.ts); it is
 * stored under MEDIA_FOLDER, as it belongs to no post until one names it.
 *
 *   curl -H "Authorization: Bearer xb_…" -F file=@team.png https://xhire.net/micropub/media
 *   → 201, Location: https://assets.xhire.net/blog/media/8c2e4d6f-….png
 */
import { safeAsync, storage } from "@xhire/common";
import { z } from "zod";

import { IMAGE_TYPES, type ImageProblem, imageProblem, MAX_IMAGE_BYTES } from "@/blog/images";
import { isRefusal, type Refusal, refused } from "@/micropub/answer";
import { bearerOf, type Read, tokenOf } from "@/micropub/request";

/** The folder of blog/ the media endpoint's images go in: blog/media/<random>.png. */
export const MEDIA_FOLDER = storage.blog.media;

/** One megabyte, in bytes. */
const MEGABYTE = 1024 * 1024;

/** What each problem with an image tells the client to do. */
const PROBLEMS: Record<ImageProblem, string> = {
	"image-type": `Upload one of ${Object.keys(IMAGE_TYPES).join(", ")}.`,
	"image-size": `Upload an image of up to ${MAX_IMAGE_BYTES / MEGABYTE} MB.`,
};

/**
 * An upload, read: its token and its file; what is wrong with it otherwise.
 *   multipart file=team.png, "Bearer xb_…" → { token: "xb_…", asked: team.png }
 *   a PDF                                 → invalid_request, the types taken
 *   JSON, or no file                      → invalid_request
 */
export async function readUpload(request: Request): Promise<Read<File> | Refusal> {
	/** A multipart form, as the spec has an upload. */
	const type = request.headers.get("content-type");
	if (type === null || !type.startsWith("multipart/form-data"))
		return refused("invalid_request", "Upload the file as multipart/form-data, named file.");
	const form = await safeAsync(() => request.formData());
	if (form.errored()) return refused("invalid_request", "Send a well-formed form.");

	/** Its token, from the header or the form, not both. */
	const field = z.string().optional().safeParse(form.unwrap().getAll("access_token").at(0));
	if (!field.success) return refused("invalid_request", "Send access_token as text.");
	const token = tokenOf({ field: field.data, header: bearerOf(request.headers) });
	if (isRefusal(token)) return token;

	/** Its file, an image a post takes. */
	const file = z.instanceof(File).safeParse(form.unwrap().get("file"));
	if (!file.success) return refused("invalid_request", "Upload the file in a part named file.");
	const problem = imageProblem(file.data);
	if (problem !== null) return refused("invalid_request", PROBLEMS[problem]);
	return { token, asked: file.data };
}
