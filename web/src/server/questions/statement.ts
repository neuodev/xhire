import { route } from "@xhire/common";
import { z } from "zod";

/**
 * The images in our questions' statements, which link them at the recruiters' route
 * (rQuestionImage), as the candidate reads them: at their own route (cQuestionImage), by the
 * file's name alone, so the link names neither the question nor where it comes from.
 */

/** A link to an image of one of our questions, as statements hold them (rQuestionImage). */
const IMAGE_LINK =
	/\/r\/questions\/(?<source>[a-z0-9-]+)\/(?<slug>[a-z0-9-]+)\/(?<file>[0-9a-f]+\.[a-z]+)/g;

/** An image a statement links: its question's source and slug, and its file. */
const ImageSchema = z.strictObject({ source: z.string(), slug: z.string(), file: z.string() });

/** See ImageSchema. */
export type StatementImage = z.infer<typeof ImageSchema>;

/**
 * The statement as the candidate of application `id` reads it, each image at their own route:
 *   "![](/r/questions/leetcode/two-sum/1a.png)" → "![](/c/applications/<id>/question/1a.png)"
 */
export function candidateStatement(statement: string, id: string): string {
	return statement.replace(IMAGE_LINK, (_link, _source, _slug, file: string) =>
		route("cQuestionImage", { id, file }),
	);
}

/**
 * The links of the statement's images as the candidate of application `id` reads them
 * (candidateStatement), each once, which the technical interview fetches as it gets ready, so its
 * question shows whole; none for a statement with no image:
 *   "![](/r/questions/leetcode/two-sum/1a.png) ![](/r/questions/leetcode/two-sum/1a.png)"
 *     → ["/c/applications/<id>/question/1a.png"]
 */
export function candidateImages(statement: string, id: string): string[] {
	const links = Array.from(statement.matchAll(IMAGE_LINK), (link) =>
		route("cQuestionImage", { id, file: ImageSchema.parse(link.groups).file }),
	);
	return [...new Set(links)];
}

/**
 * The image the statement links under this file's name; null for none, so a candidate reads only
 * their own question's images:
 *   "![](/r/questions/leetcode/two-sum/1a.png)", "1a.png"
 *     → { source: "leetcode", slug: "two-sum", file: "1a.png" }
 *   "![](/r/questions/leetcode/two-sum/1a.png)", "2b.png" → null
 */
export function statementImage(statement: string, file: string): StatementImage | null {
	const images = Array.from(statement.matchAll(IMAGE_LINK), (link) =>
		ImageSchema.parse(link.groups),
	);
	return images.find((image) => image.file === file) ?? null;
}
