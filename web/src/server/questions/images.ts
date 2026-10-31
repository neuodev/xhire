import "server-only";

import type { RouteParams } from "@xhire/common";
import { QUESTION_SOURCES, questionFile } from "@xhire/db/worker";
import { z } from "zod";

import { bucket } from "@/server/bucket";
import { notFound } from "@/server/cvs";

/** Where an image of one of our questions is: its source, the question's slug and the file. */
const ParamsSchema = z.strictObject({
	source: z.enum(QUESTION_SOURCES),
	slug: z.string().regex(/^[a-z0-9-]+$/),
	file: z.string().regex(/^[0-9a-f]+\.[a-z]+$/),
});

/** How long a browser keeps an image: a year, as a file is never replaced under its name. */
const CACHE_SECONDS = 60 * 60 * 24 * 365;

/**
 * An image one of our questions shows, from its folder in R2, for whoever its route lets read it;
 * a 404 for one it doesn't hold. It runs nothing, an SVG included.
 */
export async function questionImage(params: RouteParams<"rQuestionImage">): Promise<Response> {
	const parsed = ParamsSchema.safeParse(params);
	if (!parsed.success) return notFound();
	const { source, slug, file } = parsed.data;
	const image = await bucket().get(questionFile(source, slug, file));
	const type = image?.httpMetadata?.contentType;
	if (image === null || type === undefined) return notFound();

	return new Response(image.body, {
		headers: {
			"Content-Type": type,
			"Content-Length": String(image.size),
			"Cache-Control": `private, max-age=${CACHE_SECONDS}, immutable`,
			"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
