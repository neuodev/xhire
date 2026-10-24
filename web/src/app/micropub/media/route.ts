import { created, isRefusal, refusal } from "@/micropub/answer";
import { readUpload } from "@/micropub/media";
import { publisherOf, storeUpload } from "@/server/micropub";

/**
 * The blog's Micropub media endpoint (https://www.w3.org/TR/micropub/#media-endpoint), at
 * /micropub/media, which q=config names: where a client uploads an image, with its publishing
 * token, before a post names it as its featured image or photo. The upload is read and checked
 * first (src/micropub/media.ts), then its token, then it is stored in xhire-assets.
 *
 *   curl -H "Authorization: Bearer xb_…" -F file=@team.png https://xhire.net/micropub/media
 *   → 201, Location: https://assets.xhire.net/blog/media/8c2e4d6f-….png
 */
export async function POST(request: Request): Promise<Response> {
	const read = await readUpload(request);
	if (isRefusal(read)) return refusal(read);
	const publisher = await publisherOf(read.token);
	if (isRefusal(publisher)) return refusal(publisher);
	return created(await storeUpload(read.asked));
}
