import "server-only";

import { hosts, once } from "@xhire/common";
import { z } from "zod";

/**
 * Web's settings, from its environment: .env.development.local in `next dev` (see .env.example),
 * the Worker's variables and secrets in production. Only secrets are settings: where a service is
 * comes with the environment (@xhire/common, hosts.ts). Each group is parsed the first time it is
 * read, so a setting only one feature needs (LiveKit's, for calls) breaks only that feature when
 * it is missing, never every page.
 */
export const config = {
	/**
	 * LiveKit, where the candidate's calls with our agent are held (server/livekit.ts): its address
	 * by the environment (ws://localhost:7880, or wss://livekit.xhire.net in production), and the
	 * key and secret its tokens are signed with.
	 */
	livekit: once(() => ({
		url: hosts().livekit,
		...z.strictObject({ apiKey: z.string().min(1), apiSecret: z.string().min(1) }).parse({
			apiKey: process.env.LIVEKIT_API_KEY,
			apiSecret: process.env.LIVEKIT_API_SECRET,
		}),
	})),
	/** Our Google client (auth/google.ts), from Google Cloud's console: its id and secret. */
	google: once(() =>
		z
			.strictObject({ id: z.string().min(1), secret: z.string().min(1) })
			.parse({ id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET }),
	),
};
