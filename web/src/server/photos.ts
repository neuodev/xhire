"use server";

import { storage, type UserId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { protect } from "@/auth/session";
import { publicBucket } from "@/server/bucket";
import { storeImage } from "@/server/images";
import { findPhotoProblem, PHOTO_EXTENSIONS, type PhotoProblem } from "@/users/photo";

/**
 * The signed-in user's photo, kept in the public bucket under a new key each time, so its address
 * can be cached for good; the one it replaces is deleted.
 */

/**
 * Saves the photo the form sends as `photo`; what is wrong with it otherwise:
 *   a 2 MB PNG → null, kept at photos/3f9a…/8c2e….png;  a PDF → "type"
 */
export async function savePhoto(data: FormData): Promise<PhotoProblem | null> {
	const { userId } = await protect();
	const photo = z.instanceof(File).parse(data.get("photo"));
	const problem = findPhotoProblem(photo);
	if (problem !== null) return problem;

	const key = storage.photo(userId, `${crypto.randomUUID()}.${PHOTO_EXTENSIONS[photo.type]}`);
	await storeImage({ key, image: photo });
	await replacePhoto(userId, key);
	return null;
}

/** Takes the user's photo off, leaving none; nothing can be wrong with that. */
export async function removePhoto(): Promise<null> {
	const { userId } = await protect();
	await replacePhoto(userId, null);
	return null;
}

/** Sets the user's photo to `key` (none for null), then deletes the one it replaces. */
async function replacePhoto(userId: UserId, key: string | null): Promise<void> {
	const previous = await models.users.readPhoto(userId);
	await models.users.setPhoto(userId, key);
	if (previous !== null) await publicBucket().delete(previous);
}
