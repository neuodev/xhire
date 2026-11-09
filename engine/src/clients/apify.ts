import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * NOTE: the engine is the only workspace calling Apify, so its client lives here. Move it to a
 * shared package once another workspace needs to.
 */

/**
 * Apify runs an actor (a hosted scraper) and returns what it collected. One request runs the
 * actor and waits for its items: Apify holds it open for up to 300 seconds, longer than a
 * profile, 10 posts or 10 comments take.
 *
 * Actors are named "publisher/name", as on apify.com; the API wants "publisher~name".
 */

const RUN_LIMIT_MS = 330_000;

/**
 * Runs the actor with this input and returns its items, unparsed: each caller parses them
 * against the shape it reads.
 */
export async function runActor(actor: string, input: object): Promise<unknown[]> {
	const { token } = config.apify();
	const response = await fetch(
		`https://api.apify.com/v2/acts/${actor.replace("/", "~")}/run-sync-get-dataset-items`,
		{
			method: "POST",
			headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
			body: JSON.stringify(input),
			signal: AbortSignal.timeout(RUN_LIMIT_MS),
		},
	);
	if (!response.ok)
		throw failure({
			service: `Apify (${actor})`,
			type: "ApifyRequestRejected",
			status: response.status,
			detail: await response.text(),
		});
	return z.array(z.unknown()).parse(await response.json());
}
