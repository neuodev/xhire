"use server";

import { storage, type UserId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { protect } from "@/auth/session";
import { bucket } from "@/server/bucket";
import { findPhotoProblem, type PhotoProblem, photoExtension } from "@/users/photo";

/**
 * The signed-in user's photo, kept in our private bucket under a new key each time, so its
 * address can be cached for good (app/photos serves it); the one it replaces is deleted.
 */

/**
 * Saves the photo the form sends as `photo`; what is wrong with it otherwise:
 *   a 2 MB PNG → null, kept at photos/3f9a…/8c2e….png;  a WebP or a PDF → "type"
 */
export async function savePhoto(data: FormData): Promise<PhotoProblem | null> {
	const userId = (await protect()).user.id;
	const photo = z.instanceof(File).parse(data.get("photo"));
	const problem = findPhotoProblem(photo);
	if (problem !== null) return problem;
	const extension = photoExtension(photo.type);
	if (extension === null) return "type";

	const key = storage.photo(userId, `${crypto.randomUUID()}.${extension}`);
	await bucket().put(key, await photo.arrayBuffer(), {
		httpMetadata: { contentType: photo.type },
	});
	await replacePhoto(userId, key);
	return null;
}

/** Takes the user's photo off, leaving none; nothing can be wrong with that. */
export async function removePhoto(): Promise<null> {
	await replacePhoto((await protect()).user.id, null);
	return null;
}

/** Sets the user's photo to `key` (none for null), then deletes the one it replaces. */
async function replacePhoto(userId: UserId, key: string | null): Promise<void> {
	const previous = await models.users.readPhoto(userId);
	await models.users.setPhoto(userId, key);
	if (previous !== null) await bucket().delete(previous);
}
