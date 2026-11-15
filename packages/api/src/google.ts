import { z } from "zod";

import { send } from "@/http";

/**
 * Signing in with Google: OpenID Connect's authorization code flow, with PKCE
 * (developers.google.com/identity/openid-connect/openid-connect).
 */

/** Google's endpoints: its sign-in page, where a code becomes a token, and who the token is. */
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

/** The random bytes of a PKCE verifier: 32 bytes are 43 characters in base64url, PKCE's least. */
const VERIFIER_BYTES = 32;

/**
 * The side of the photo we ask Google for, in pixels: its address ends in its size, 96 unless
 * asked ("…=s96-c" → "…=s256-c").
 */
const PHOTO_PX = 256;

/** Google's token; z.object, as it carries more than we read. */
const TokenSchema = z.object({ access_token: z.string() });

/** Who Google signed in. */
const UserinfoSchema = z.object({
	sub: z.string(),
	email: z.string(),
	email_verified: z.boolean(),
	given_name: z.string().optional(),
	family_name: z.string().optional(),
	picture: z.string().optional(),
});

/** Who a provider signed in: their id there, their email, and what they shared. */
export type OAuthProfile = {
	id: string;
	email: string;
	/** Whether the provider verified the email; only a verified one signs in. */
	verified: boolean;
	firstName: string | null;
	lastName: string | null;
	/** Their photo's address, null for none. */
	photo: string | null;
};

/** The bytes in base64url, unpadded: [0xfb, 0xff] → "-_8". */
function toBase64Url(bytes: Uint8Array): string {
	const base64 = btoa(String.fromCharCode(...bytes));
	return base64.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/**
 * A PKCE pair: the verifier we keep, and its SHA-256, the challenge Google is sent ahead, so only
 * whoever holds the verifier can turn the code it gives into a token.
 */
export async function newPkce(): Promise<{ verifier: string; challenge: string }> {
	const verifier = toBase64Url(crypto.getRandomValues(new Uint8Array(VERIFIER_BYTES)));
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
	return { verifier, challenge: toBase64Url(new Uint8Array(digest)) };
}

/**
 * Our Google client: its id and secret, from Google Cloud's console, and the address Google sends
 * the browser back to, registered there.
 *
 * @example
 * const google = new GoogleSignIn({ id, secret, redirect: "https://xhire.net/auth/google/callback" });
 * redirect(google.authorizeUrl({ state, challenge }));
 * const profile = await google.readProfile({ code, verifier });
 */
export class GoogleSignIn {
	constructor(private readonly client: { id: string; secret: string; redirect: string }) {}

	/**
	 * Google's page that signs the browser in, letting someone with several accounts pick one, then
	 * sends it back with a code and `state`.
	 */
	authorizeUrl({ state, challenge }: { state: string; challenge: string }): string {
		const query = new URLSearchParams({
			client_id: this.client.id,
			redirect_uri: this.client.redirect,
			response_type: "code",
			scope: "openid email profile",
			state,
			code_challenge: challenge,
			code_challenge_method: "S256",
			prompt: "select_account",
		});
		return `${AUTHORIZE_URL}?${query}`;
	}

	/**
	 * Who Google signed in, from the code it sent back. Fails as `send` in http.ts does, or when
	 * Google's answer is not what we read.
	 */
	async readProfile({ code, verifier }: { code: string; verifier: string }): Promise<OAuthProfile> {
		const token = await send({
			service: "Google",
			url: TOKEN_URL,
			init: {
				method: "POST",
				body: new URLSearchParams({
					code,
					code_verifier: verifier,
					client_id: this.client.id,
					client_secret: this.client.secret,
					redirect_uri: this.client.redirect,
					grant_type: "authorization_code",
				}),
			},
		});
		const authorization = `Bearer ${TokenSchema.parse(JSON.parse(token.body)).access_token}`;
		const info = await send({
			service: "Google",
			url: USERINFO_URL,
			init: { headers: { authorization } },
		});
		const user = UserinfoSchema.parse(JSON.parse(info.body));
		return {
			id: user.sub,
			email: user.email,
			verified: user.email_verified,
			firstName: user.given_name ?? null,
			lastName: user.family_name ?? null,
			photo: user.picture?.replace(/=s\d+-c$/, `=s${PHOTO_PX}-c`) ?? null,
		};
	}
}
