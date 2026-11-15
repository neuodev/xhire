import { storage, type UserId, UserIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { readViewer } from "@/auth/session";
import { bucket } from "@/server/bucket";
import { notFound } from "@/server/cvs";

/**
 * A user's photo, from our private bucket at the key this path mirrors (storage.photo), for those
 * who may see it (maySee); a 404 for anyone else, and for a photo since replaced or removed.
 *   GET /photos/3f9a…/8c2e….jpg → photos/3f9a…/8c2e….jpg, as uploaded
 */

/** Whose photo, and which: a file name as savePhoto writes one, "8c2e4d6f-….jpg". */
const ParamsSchema = z.strictObject({
	userId: UserIdSchema,
	file: z.string().regex(/^[0-9a-f-]+\.[a-z]+$/u),
});

/**
 * How long a browser keeps a photo, in seconds: a day. A key is never reused (a new photo gets a
 * new one), so a kept copy is never wrong, but it outlives a removed photo or a recruiter's lost
 * access until it expires; a day keeps that short. 24 × 60 × 60 = 86,400 s
 */
const CACHE_SECONDS = 24 * 60 * 60;

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ userId: string; file: string }> },
): Promise<Response> {
	const parsed = ParamsSchema.safeParse(await params);
	if (!parsed.success) return notFound();
	const allowed = await maySee(parsed.data.userId);
	if (!allowed) return notFound();

	const photo = await bucket().get(storage.photo(parsed.data.userId, parsed.data.file));
	const type = photo?.httpMetadata?.contentType;
	if (photo === null || type === undefined) return notFound();
	return new Response(photo.body, {
		headers: {
			"Content-Type": type,
			"Content-Length": String(photo.size),
			"Cache-Control": `private, max-age=${CACHE_SECONDS}, immutable`,
			"Content-Security-Policy": "default-src 'none'",
			"X-Content-Type-Options": "nosniff",
		},
	});
}

/**
 * Whether whoever is signed in may see the user's photo: the user themselves, our staff, and the
 * recruiters of a company the user applied to.
 *   the candidate, or staff                      → true
 *   a recruiter at a company they applied to     → true
 *   signed out, or any other company or user     → false
 */
async function maySee(userId: UserId): Promise<boolean> {
	const viewer = await readViewer();
	if (viewer === null) return false;
	if (viewer.user.id === userId || viewer.user.type === "staff") return true;
	if (viewer.member === null) return false;
	return models.applications.hasApplied({ orgId: viewer.member.orgId, userId });
}
