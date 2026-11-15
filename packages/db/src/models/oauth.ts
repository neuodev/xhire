import { CODE_LIFETIME_MS } from "@xhire/common";

import { hashToken, newToken } from "@/cipher";
import { batch, db } from "@/db";
import { type OAuthSignup, OAuthSignupSchema } from "@/schemas/auth";

/** A pending sign-up's token prefix: "xo_Lr7Wq0aP…". */
const TOKEN_PREFIX = "xo_";

/**
 * Who a provider signed in from sign-in with an email that has no account yet (oauth_signups),
 * kept while they pick the account's type, each found by its token, a cookie's value, for as long
 * as an email code lasts. Only the token's hash is kept.
 *
 *   const token = await signups.start({ provider: "google", providerId: "1047…", … }) → "xo_Lr7W…"
 *   await signups.read(token)   → { provider: "google", email: "galal@xhire.net", … }
 *   await signups.end(token)    → read(token) is null from now on, as after 10 minutes
 */
export class OAuthSignups {
	/** Keeps the sign-up and gives its token, shown only now; every expired one goes in the same batch. */
	async start(signup: OAuthSignup): Promise<string> {
		const { token } = newToken(TOKEN_PREFIX);
		const now = Date.now();
		await batch([
			db.deleteFrom("oauthSignups").where("expiresAt", "<=", now),
			db.insertInto("oauthSignups").values({
				...OAuthSignupSchema.parse(signup),
				tokenHash: await hashToken(token),
				expiresAt: now + CODE_LIFETIME_MS,
				createdAt: now,
			}),
		]);
		return token;
	}

	/** The live sign-up the token opens; null for an unknown, ended or expired one. */
	async read(token: string): Promise<OAuthSignup | null> {
		const row = await db
			.selectFrom("oauthSignups")
			.select(OAuthSignupSchema.keyof().options)
			.where("tokenHash", "=", await hashToken(token))
			.where("expiresAt", ">", Date.now())
			.executeTakeFirst();
		if (row === undefined) return null;
		return OAuthSignupSchema.parse(row);
	}

	/** Deletes the sign-up, once its account is made. */
	async end(token: string): Promise<void> {
		await db
			.deleteFrom("oauthSignups")
			.where("tokenHash", "=", await hashToken(token))
			.execute();
	}
}
