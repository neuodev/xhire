/**
 * What a user's photo may be, checked in the browser before it is sent and again by the server
 * (server/photos.ts): a JPG, PNG or WebP of up to 10 MB.
 */

/** Each image type a photo may be, by its file's extension in the public bucket. */
export const PHOTO_EXTENSIONS: Record<string, string> = {
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
};

/** A photo's largest size: 10 MB, 10 × 1024 × 1024 = 10,485,760 bytes. */
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/** What can be wrong with a photo, as the key of its message (profile.photo.errors.*). */
export type PhotoProblem = "type" | "size";

/**
 * What is wrong with a picked file, or null when it can be a photo:
 *   a 12 MB JPG → "size";  a PDF of any size → "type";  a 2 MB PNG → null
 */
export function findPhotoProblem(file: File): PhotoProblem | null {
	if (!(file.type in PHOTO_EXTENSIONS)) return "type";
	if (file.size > PHOTO_MAX_BYTES) return "size";
	return null;
}
