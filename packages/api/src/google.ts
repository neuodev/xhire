/**
 * Signing in with Google: OpenID Connect's authorization code flow, with PKCE
 * (developers.google.com/identity/openid-connect/openid-connect).
 */
import { z } from "zod";

import { send } from "@/http";

/** Google's sign-in page, where the browser is sent. */
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
/** Where the code Google sent back becomes a token. */
const TOKEN_URL = "https://oauth2.googleapis.com/token";
/** Who the token is: their id, email and what they share. */
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

/** The random bytes of a PKCE verifier: 32 bytes are 43 characters in base64url, PKCE's least. */
const VERIFIER_BYTES = 32;

/**
 * The side of the photo we ask Google for, in pixels: its address ends in its size, 96 unless
 * asked ("…=s96-c" → "…=s256-c").
 */
const PHOTO_PX = 256;

/** Google's token; z.object, as it carries more than we read. */
const TokenSchema = z.object({
	/** The token userinfo is asked with. */
	access_token: z.string(),
});

/** Who Google signed in; z.object, as it carries more than we read. */
const UserinfoSchema = z.object({
	/** Their id at Google, for life: "1047…". */
	sub: z.string(),
	/** Their email: "galal@xhire.net". */
	email: z.string(),
	/** Whether Google verified the email. */
	email_verified: z.boolean(),
	/** Their first name, when they share it: "Galal". */
	given_name: z.string().optional(),
	/** Their last name, when they share it: "Qassas". */
	family_name: z.string().optional(),
	/** Their photo's address, when they have one: "https://lh3.googleusercontent.com/a/…=s96-c". */
	picture: z.string().optional(),
});

/** Who a provider signed in: their id there, their email, and what they shared. */
export type OAuthProfile = {
	/** Their id at the provider: "1047…". */
	id: string;
	/** Their email, as the provider gives it: "galal@xhire.net". */
	email: string;
	/** Whether the provider verified the email; only a verified one signs in. */
	verified: boolean;
	/** Their first name; null when they share none. */
	firstName: string | null;
	/** Their last name; null when they share none. */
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
	/** The challenge: the verifier's SHA-256, in base64url, 43 characters ("S256"). */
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
	constructor(
		private readonly client: {
			/** The client's id, public: it rides in every sign-in page's address. */
			id: string;
			/** The client's secret, sent only with a code, server to Google. */
			secret: string;
			/** Our callback: "https://xhire.net/auth/google/callback". */
			redirect: string;
		},
	) {}

	/**
	 * Google's page that signs the browser in, letting someone with several accounts pick one, then
	 * sends it back with a code and `state`.
	 */
	authorizeUrl({
		state,
		challenge,
	}: {
		/** A random value Google sends back as it was, matched against the browser's own. */
		state: string;
		/** The PKCE challenge (newPkce). */
		challenge: string;
	}): string {
		/** The page's query: our client, the code flow with PKCE, OpenID's scopes, and the picker. */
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
	async readProfile({
		code,
		verifier,
	}: {
		/** The code Google sent the browser back with. */
		code: string;
		/** The PKCE verifier the trip kept, proving we asked for the code. */
		verifier: string;
	}): Promise<OAuthProfile> {
		/** The code and its verifier exchanged for a token, with our client's id and secret. */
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
		/** Who the token is, asked with it: "Bearer ya29.a0…". */
		const authorization = `Bearer ${TokenSchema.parse(JSON.parse(token.body)).access_token}`;
		const info = await send({
			service: "Google",
			url: USERINFO_URL,
			init: { headers: { authorization } },
		});
		const user = UserinfoSchema.parse(JSON.parse(info.body));

		/** What they share, in our words; the photo asked at PHOTO_PX: "…=s96-c" → "…=s256-c". */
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
