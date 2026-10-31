import "server-only";

import { once } from "@xhire/common";
import { z } from "zod";

/**
 * Web's settings, from its environment: .env.development.local in `next dev` (see .env.example),
 * the Worker's variables and secrets in production. Each group is parsed the first time it is
 * read, so a setting only one feature needs (LiveKit's, for calls) breaks only that feature when
 * it is missing, never every page.
 */
export const config = {
	/**
	 * LiveKit, where the candidate's calls with our agent are held (server/livekit.ts): its address,
	 * ws:// locally and wss:// in production, and the key and secret its tokens are signed with.
	 */
	livekit: once(() =>
		z
			.strictObject({
				url: z.url({ protocol: /^wss?$/ }),
				apiKey: z.string().min(1),
				apiSecret: z.string().min(1),
			})
			.parse({
				url: process.env.LIVEKIT_URL,
				apiKey: process.env.LIVEKIT_API_KEY,
				apiSecret: process.env.LIVEKIT_API_SECRET,
			}),
	),
};
