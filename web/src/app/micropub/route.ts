import { isRefusal, refusal } from "@/micropub/answer";
import { readPost, readQuery } from "@/micropub/request";
import { addresses, publisherOf, runCommand, runQuery } from "@/server/micropub";

/**
 * The blog's Micropub endpoint (https://www.w3.org/TR/micropub/), at /micropub: where another
 * app, xsocial or any Micropub client, writes and publishes posts with a publishing token made in
 * /admin/blog/tokens, as the member who made it. Each request is read first (src/micropub/), then
 * its token checked, then run (server/micropub.ts); a refusal at any step answers at once.
 *
 *   curl -H "Authorization: Bearer xb_Lr7Wq0aP…" https://xhire.net/micropub \
 *     -d h=entry -d name="Hiring in a week" -d content="We hire in a week." \
 *     -d mp-slug=hiring-in-a-week -d post-status=draft
 *   → 201, Location: https://xhire.net/blog/hiring-in-a-week
 */

/** A create, an update or a delete. */
export async function POST(request: Request): Promise<Response> {
	const read = await readPost(request, addresses().bases);
	if (isRefusal(read)) return refusal(read);
	const publisher = await publisherOf(read.token);
	if (isRefusal(publisher)) return refusal(publisher);
	return runCommand({ command: read.asked, userId: publisher.userId });
}

/** A query: q=config, q=syndicate-to or q=source. */
export async function GET(request: Request): Promise<Response> {
	const read = readQuery(request);
	if (isRefusal(read)) return refusal(read);
	const publisher = await publisherOf(read.token);
	if (isRefusal(publisher)) return refusal(publisher);
	return runQuery(read.asked);
}
