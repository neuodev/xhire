import { QUESTION_SOURCES, questionFile } from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { library } from "@/server/bucket";
import { notFound } from "@/server/cvs";

const ParamsSchema = z.strictObject({
	source: z.enum(QUESTION_SOURCES),
	slug: z.string().regex(/^[a-z0-9-]+$/),
	file: z.string().regex(/^[0-9a-f]+\.[a-z]+$/),
});

/** How long a browser keeps an image: a year, as a file is never replaced under its name. */
const CACHE_SECONDS = 60 * 60 * 24 * 365;

// An image one of our questions shows, from its folder in R2, for a recruiter. It runs nothing,
// an SVG included.
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ source: string; slug: string; file: string }> },
) {
	await requireRecruiter();
	const parsed = ParamsSchema.safeParse(await params);
	if (!parsed.success) return notFound();
	const { source, slug, file } = parsed.data;
	const image = await library().get(questionFile(source, slug, file));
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
