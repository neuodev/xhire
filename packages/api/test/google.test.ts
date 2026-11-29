import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { GoogleSignIn, newPkce } from "@/google";

/** Answers each request in turn, as JSON with its status, and returns the mock to inspect it. */
function respond(...answers: { status: number; body: unknown }[]) {
	/** The responses, in the order the requests take them. */
	const responses = answers.map(
		(answer) => new Response(JSON.stringify(answer.body), { status: answer.status }),
	);
	return vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
		const next = responses.shift();
		if (next === undefined) throw new Error("No answer left for this request");
		return next;
	});
}

afterEach(() => {
	vi.restoreAllMocks();
});

const google = new GoogleSignIn({
	id: "client-id",
	secret: "client-secret",
	redirect: "https://xhire.net/auth/google/callback",
});

/** Google's token, then who it is, as userinfo answers for a verified email. */
const TOKEN = {
	status: 200,
	body: { access_token: "access", token_type: "Bearer", id_token: "x" },
};
const USERINFO = {
	sub: "1047",
	email: "galal@xhire.net",
	email_verified: true,
	name: "Galal Qassas",
	given_name: "Galal",
	family_name: "Qassas",
	picture: "https://lh3.googleusercontent.com/a/photo=s96-c",
};

describe("newPkce", () => {
	it("pairs a 43-character verifier with its SHA-256 in base64url", async () => {
		const pkce = await newPkce();

		expect(pkce.verifier).toMatch(/^[\w-]{43}$/);
		const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pkce.verifier));
		expect(pkce.challenge).toBe(Buffer.from(digest).toString("base64url"));
	});
});

describe("GoogleSignIn.authorizeUrl", () => {
	it("asks for the code, the email and profile, with the state and challenge", () => {
		const url = new URL(google.authorizeUrl({ state: "state", challenge: "challenge" }));

		expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
		expect(Object.fromEntries(url.searchParams)).toEqual({
			client_id: "client-id",
			redirect_uri: "https://xhire.net/auth/google/callback",
			response_type: "code",
			scope: "openid email profile",
			state: "state",
			code_challenge: "challenge",
			code_challenge_method: "S256",
			prompt: "select_account",
		});
	});
});

describe("GoogleSignIn.readProfile", () => {
	it("turns the code into a token, then reads who it is, the photo at 256 px", async () => {
		const fetch = respond(TOKEN, { status: 200, body: USERINFO });

		const profile = await google.readProfile({ code: "code", verifier: "verifier" });

		expect(profile).toEqual({
			id: "1047",
			email: "galal@xhire.net",
			verified: true,
			firstName: "Galal",
			lastName: "Qassas",
			photo: "https://lh3.googleusercontent.com/a/photo=s256-c",
		});
		const [tokenUrl, tokenInit] = fetch.mock.calls.at(0) ?? [];
		expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
		expect(tokenInit?.method).toBe("POST");
		expect(Object.fromEntries(new URLSearchParams(String(tokenInit?.body)))).toEqual({
			code: "code",
			code_verifier: "verifier",
			client_id: "client-id",
			client_secret: "client-secret",
			redirect_uri: "https://xhire.net/auth/google/callback",
			grant_type: "authorization_code",
		});
		const [infoUrl, infoInit] = fetch.mock.calls.at(1) ?? [];
		expect(infoUrl).toBe("https://openidconnect.googleapis.com/v1/userinfo");
		expect(infoInit?.headers).toEqual({ authorization: "Bearer access" });
	});

	it("reads no name or photo as null", async () => {
		respond(TOKEN, {
			status: 200,
			body: { sub: "1047", email: "galal@xhire.net", email_verified: true },
		});

		const profile = await google.readProfile({ code: "code", verifier: "verifier" });

		expect(profile).toEqual({
			id: "1047",
			email: "galal@xhire.net",
			verified: true,
			firstName: null,
			lastName: null,
			photo: null,
		});
	});

	it("says when Google has not verified the email", async () => {
		respond(TOKEN, { status: 200, body: { ...USERINFO, email_verified: false } });

		const profile = await google.readProfile({ code: "code", verifier: "verifier" });

		expect(profile.verified).toBe(false);
	});

	it("refuses an answer that is not who Google signed in", async () => {
		respond(TOKEN, { status: 200, body: { email: "galal@xhire.net" } });

		const error = await google.readProfile({ code: "code", verifier: "verifier" }).catch((e) => e);

		expect(error).toBeInstanceOf(ZodError);
	});

	it("throws Google's status and body when it refuses the code", async () => {
		respond({ status: 400, body: { error: "invalid_grant" } });

		const error = await google.readProfile({ code: "used", verifier: "verifier" }).catch((e) => e);

		expect(error).toMatchObject({ name: "HttpError", service: "Google", status: 400 });
	});
});
