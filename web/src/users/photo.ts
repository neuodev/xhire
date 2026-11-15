/**
 * What a user's photo may be, checked in the browser before it is sent and again by the server
 * (server/photos.ts): a JPG or PNG of up to 10 MB (PHOTO_TYPE_BY_EXTENSION). And where the
 * browser reads one: our bucket is private, so the app serves each photo at its key (app/photos).
 */
import { PHOTO_TYPE_BY_EXTENSION } from "@xhire/common";

/** A photo's largest size: 10 MB, 10 × 1024 × 1024 = 10,485,760 bytes. */
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/** What can be wrong with a photo, as the key of its message (profile.photo.errors.*). */
export type PhotoProblem = "type" | "size";

/** The types the file picker offers: "image/jpeg,image/png". */
export const PHOTO_ACCEPT = Object.values(PHOTO_TYPE_BY_EXTENSION).join(",");

/**
 * The extension a photo of this type is kept under; null for a type a photo can't be:
 *   "image/png" → "png";  "image/webp" → null
 */
export function photoExtension(type: string): string | null {
	const found = Object.entries(PHOTO_TYPE_BY_EXTENSION).find(([, photoType]) => photoType === type);
	if (found === undefined) return null;
	const [extension] = found;
	return extension;
}

/**
 * What is wrong with a picked file, or null when it can be a photo:
 *   a 12 MB JPG → "size";  a WebP or a PDF of any size → "type";  a 2 MB PNG → null
 */
export function findPhotoProblem(file: File): PhotoProblem | null {
	if (photoExtension(file.type) === null) return "type";
	if (file.size > PHOTO_MAX_BYTES) return "size";
	return null;
}

/**
 * The call participant's attribute their photo's address rides in (server/livekit.ts), for their
 * own tile to show while their camera is off (call/camera.tsx).
 */
export const PHOTO_ATTRIBUTE = "photo";

/**
 * Where the browser reads a photo: its key, as a path of ours.
 *   "photos/3f9a…/8c2e….jpg" → "/photos/3f9a…/8c2e….jpg"
 */
export function photoUrl(key: string): string {
	return `/${key}`;
}
