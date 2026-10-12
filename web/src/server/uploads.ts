import "server-only";

import { safeAsync, type UserId } from "@xhire/common";
import type { Cv } from "@xhire/db/schemas";

import { cvError, type ProfileError } from "@/components/candidates/schema";
import { bucket } from "@/server/bucket";

/**
 * Checking and storing a candidate's CV files, for the server actions that take one: onboarding,
 * the profile page's list, and the apply form.
 */

/** What is wrong with the CV: not a PDF (by its type and its first bytes), or over 5 MB. */
export async function checkCv(cv: File): Promise<ProfileError | null> {
	const problem = cvError(cv);
	if (problem !== null) return problem;
	const head = new TextDecoder().decode(await cv.slice(0, 5).arrayBuffer());
	if (head !== "%PDF-") return "cvType";
	return null;
}

export type StoredCv = { key: string; name: string; size: number; sha256: string };

/**
 * Stores the CV in the bucket under cvs/<user id>/, hashed, then saves its row with `save`. The
 * stored copy goes again when no CV uses it, so no file is left that nothing points to:
 *   - saving fails: the error is thrown on;
 *   - `save` returns null (the candidate has the file already);
 *   - `save` returns a CV holding another key (a removed CV they uploaded again, which comes
 *     back with the file it was first stored under; see Cvs.add).
 * Each upload gets its own key, never the hash: deleting a duplicate's copy must not touch the
 * file it duplicates.
 */
export async function storeCv(
	userId: UserId,
	cv: File,
	save: (stored: StoredCv) => Promise<Cv | null>,
): Promise<Cv | null> {
	const bytes = await cv.arrayBuffer();
	const key = `cvs/${userId}/${crypto.randomUUID()}.pdf`;
	await bucket().put(key, bytes, { httpMetadata: { contentType: "application/pdf" } });

	const saved = await safeAsync(async () =>
		save({ key, name: cv.name, size: cv.size, sha256: await sha256(bytes) }),
	);
	if (saved.errored()) {
		await bucket().delete(key);
		throw saved.error();
	}
	const added = saved.unwrap();
	if (added === null || added.key !== key) await bucket().delete(key);
	return added;
}

/** A file's SHA-256, in lower-case hex. */
async function sha256(bytes: ArrayBuffer): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
	return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
