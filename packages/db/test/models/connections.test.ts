import { newUser } from "@test/fixtures";
import { msOf, OAuthClientIdSchema, type UserId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { Connections } from "@/models/connections";
import type { ConnectionTokens, Consent } from "@/schemas/auth";

/**
 * The apps users connect to our MCP server (src/models/connections.ts): an authorization code
 * issued on consent, exchanged once for tokens, the access token read, and both refreshed.
 */

const connections = new Connections();

/** ChatGPT, as its Client ID Metadata Document's address names it. */
const CHATGPT = OAuthClientIdSchema.parse("https://chatgpt.com/oauth/client.json");

/** Claude, another app. */
const CLAUDE = OAuthClientIdSchema.parse("https://claude.ai/oauth/claude-code-client-metadata");

/** Where ChatGPT sends the user back. */
const REDIRECT_URI = "https://chatgpt.com/connector_platform_oauth_redirect";

/** RFC 7636's example code verifier, and the S256 code challenge it makes. */
const CODE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

afterEach(() => {
	vi.useRealTimers();
});

/** What a user allows ChatGPT on the consent page. */
function consentOf(userId: UserId): Consent {
	return {
		userId,
		clientId: CHATGPT,
		clientName: "ChatGPT",
		redirectUri: REDIRECT_URI,
		codeChallenge: CODE_CHALLENGE,
	};
}

/** ChatGPT's exchange of the code, as the token endpoint passes it. */
function exchangeOf(code: string) {
	return { code, clientId: CHATGPT, redirectUri: REDIRECT_URI, codeVerifier: CODE_VERIFIER };
}

/** ChatGPT connected for the user, through consent and the exchange: its tokens. */
async function connectChatGpt(userId: UserId): Promise<ConnectionTokens> {
	const code = await connections.issueCode(consentOf(userId));
	const tokens = await connections.exchangeCode(exchangeOf(code));
	if (tokens === null) throw new Error("The exchange should give tokens");
	return tokens;
}

/** Claude connected for the user, as ChatGPT is. */
async function connectClaude(userId: UserId): Promise<void> {
	const code = await connections.issueCode({
		...consentOf(userId),
		clientId: CLAUDE,
		clientName: "Claude",
	});
	await connections.exchangeCode({ ...exchangeOf(code), clientId: CLAUDE });
}

describe("Connections.issueCode", () => {
	it("gives a code once and keeps only its hash", async () => {
		const userId = await newUser();
		const code = await connections.issueCode(consentOf(userId));

		/** "xc_" and 43 base64url characters. */
		expect(code).toMatch(/^xc_[A-Za-z0-9_-]{43}$/);
		const row = await db
			.selectFrom("authorizationCodes")
			.select("hash")
			.where("userId", "=", userId)
			.executeTakeFirstOrThrow();
		expect(row.hash).not.toContain(code.slice(3));
	});

	it("refuses a code challenge S256 did not make", async () => {
		const consent = { ...consentOf(await newUser()), codeChallenge: "plain-verifier" };
		await expect(connections.issueCode(consent)).rejects.toThrow();
	});

	it("deletes every expired code, whoever's it is", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		await connections.issueCode(consentOf(galal));
		vi.setSystemTime(Date.now() + msOf("1m"));
		await connections.issueCode(consentOf(omar));

		const rows = await db
			.selectFrom("authorizationCodes")
			.select("userId")
			.where("userId", "in", [galal, omar])
			.execute();
		expect(rows).toEqual([{ userId: omar }]);
	});
});

describe("Connections.exchangeCode", () => {
	it("exchanges a code once for an access token and a refresh token", async () => {
		const code = await connections.issueCode(consentOf(await newUser()));

		const tokens = await connections.exchangeCode(exchangeOf(code));
		expect(tokens).toEqual({
			access: expect.stringMatching(/^xa_[A-Za-z0-9_-]{43}$/),
			refresh: expect.stringMatching(/^xr_[A-Za-z0-9_-]{43}$/),
		});
		expect(await connections.exchangeCode(exchangeOf(code))).toBeNull();
	});

	it.each([
		["another app", { clientId: CLAUDE }],
		["another redirect URI", { redirectUri: "https://chatgpt.com/connector/oauth/abc" }],
		["another code verifier", { codeVerifier: "a".repeat(43) }],
	])("refuses an exchange with %s, and uses the code up", async (_, change) => {
		const code = await connections.issueCode(consentOf(await newUser()));

		expect(await connections.exchangeCode({ ...exchangeOf(code), ...change })).toBeNull();
		expect(await connections.exchangeCode(exchangeOf(code))).toBeNull();
	});

	it("ends the connection a code made when the code is exchanged again", async () => {
		const userId = await newUser();
		const code = await connections.issueCode(consentOf(userId));
		const tokens = await connections.exchangeCode(exchangeOf(code));
		if (tokens === null) throw new Error("The exchange should give tokens");

		expect(await connections.exchangeCode(exchangeOf(code))).toBeNull();
		expect(await connections.read(tokens.access)).toBeNull();
		expect(await connections.list(userId)).toEqual([]);
	});

	it("ends no other connection when a refused code is exchanged again", async () => {
		const userId = await newUser();
		const tokens = await connectChatGpt(userId);
		const code = await connections.issueCode(consentOf(userId));

		expect(await connections.exchangeCode({ ...exchangeOf(code), clientId: CLAUDE })).toBeNull();
		expect(await connections.exchangeCode(exchangeOf(code))).toBeNull();
		expect(await connections.read(tokens.access)).not.toBeNull();
	});

	it("refuses an unknown code, or one a minute old", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const code = await connections.issueCode(consentOf(await newUser()));
		expect(await connections.exchangeCode(exchangeOf("xc_unknown"))).toBeNull();

		vi.setSystemTime(Date.now() + msOf("1m"));
		expect(await connections.exchangeCode(exchangeOf(code))).toBeNull();
	});

	it("deletes every expired connection, whoever's it is", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		await connectChatGpt(galal);
		vi.setSystemTime(Date.now() + msOf("30d"));
		await connectChatGpt(omar);

		const rows = await db
			.selectFrom("connections")
			.select("userId")
			.where("userId", "in", [galal, omar])
			.execute();
		expect(rows).toEqual([{ userId: omar }]);
	});
});

describe("Connections.read", () => {
	it("reads who its access token acts as: the user, and the app holding it", async () => {
		const userId = await newUser();
		const tokens = await connectChatGpt(userId);

		expect(await connections.read(tokens.access)).toEqual({ userId, clientId: CHATGPT });
	});

	it("reads nothing for an unknown token, a refresh token, or an access token an hour old", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const tokens = await connectChatGpt(await newUser());
		expect(await connections.read("xa_unknown")).toBeNull();
		expect(await connections.read(tokens.refresh)).toBeNull();

		vi.setSystemTime(Date.now() + msOf("1h"));
		expect(await connections.read(tokens.access)).toBeNull();
	});
});

describe("Connections.refresh", () => {
	it("replaces both tokens and keeps the connection 30 more days", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const start = Date.now();
		const oldTokens = await connectChatGpt(await newUser());

		/** Two hours on: a fresh pair, and the old one stops working. */
		vi.setSystemTime(start + msOf("2h"));
		const newTokens = await connections.refresh({
			refreshToken: oldTokens.refresh,
			clientId: CHATGPT,
		});
		if (newTokens === null) throw new Error("The refresh should give tokens");
		expect(await connections.read(newTokens.access)).not.toBeNull();
		expect(await connections.read(oldTokens.access)).toBeNull();

		/** 30 days after connecting, but under 30 days after the refresh: still connected. */
		vi.setSystemTime(start + msOf("30d"));
		expect(
			await connections.refresh({ refreshToken: newTokens.refresh, clientId: CHATGPT }),
		).not.toBeNull();
	});

	it("ends the connection when a refresh token it replaced comes back", async () => {
		const userId = await newUser();
		const stolen = await connectChatGpt(userId);
		const live = await connections.refresh({ refreshToken: stolen.refresh, clientId: CHATGPT });
		if (live === null) throw new Error("The refresh should give tokens");

		expect(
			await connections.refresh({ refreshToken: stolen.refresh, clientId: CHATGPT }),
		).toBeNull();
		expect(await connections.read(live.access)).toBeNull();
		expect(await connections.refresh({ refreshToken: live.refresh, clientId: CHATGPT })).toBeNull();
		expect(await connections.list(userId)).toEqual([]);
	});

	it("lets the first of two racing refreshes through, then ends the connection", async () => {
		const tokens = await connectChatGpt(await newUser());

		const results = await Promise.all([
			connections.refresh({ refreshToken: tokens.refresh, clientId: CHATGPT }),
			connections.refresh({ refreshToken: tokens.refresh, clientId: CHATGPT }),
		]);
		const granted = results.find((result) => result !== null);
		if (granted === undefined) throw new Error("One refresh should give tokens");
		expect(results.filter((result) => result === null)).toHaveLength(1);
		expect(await connections.read(granted.access)).toBeNull();
	});

	it("refuses another app's refresh, leaving the connection, or one after 30 days unused", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const tokens = await connectChatGpt(await newUser());
		expect(
			await connections.refresh({ refreshToken: tokens.refresh, clientId: CLAUDE }),
		).toBeNull();
		expect(await connections.read(tokens.access)).not.toBeNull();

		vi.setSystemTime(Date.now() + msOf("30d"));
		expect(
			await connections.refresh({ refreshToken: tokens.refresh, clientId: CHATGPT }),
		).toBeNull();
	});
});

describe("Connections.list", () => {
	it("lists each app once, the last used first, with when it was last used", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		const start = Date.now();
		await connectChatGpt(galal);
		vi.setSystemTime(start + msOf("1h"));
		await connectClaude(galal);

		/** ChatGPT again, from another machine, and Omar's own. */
		vi.setSystemTime(start + msOf("2h"));
		await Promise.all([connectChatGpt(galal), connectChatGpt(omar)]);

		expect(await connections.list(galal)).toEqual([
			{ clientId: CHATGPT, clientName: "ChatGPT", usedAt: start + msOf("2h") },
			{ clientId: CLAUDE, clientName: "Claude", usedAt: start + msOf("1h") },
		]);
	});

	it("leaves out an app unused for 30 days", async () => {
		const userId = await newUser();
		vi.useFakeTimers({ toFake: ["Date"] });
		await connectChatGpt(userId);

		vi.setSystemTime(Date.now() + msOf("30d"));
		expect(await connections.list(userId)).toEqual([]);
	});
});

describe("Connections.disconnect", () => {
	it("ends every connection of the app, and only the user's", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const [laptop, desktop, omars] = await Promise.all([
			connectChatGpt(galal),
			connectChatGpt(galal),
			connectChatGpt(omar),
			connectClaude(galal),
		]);

		await connections.disconnect({ userId: galal, clientId: CHATGPT });
		expect(await connections.read(laptop.access)).toBeNull();
		expect(await connections.read(desktop.access)).toBeNull();
		expect(await connections.read(omars.access)).not.toBeNull();
		expect(await connections.list(galal)).toEqual([
			{ clientId: CLAUDE, clientName: "Claude", usedAt: expect.any(Number) },
		]);
	});

	it("deletes the app's codes not yet exchanged, and only the user's", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const [galals, omars] = await Promise.all([
			connections.issueCode(consentOf(galal)),
			connections.issueCode(consentOf(omar)),
		]);

		await connections.disconnect({ userId: galal, clientId: CHATGPT });
		expect(await connections.exchangeCode(exchangeOf(galals))).toBeNull();
		expect(await connections.exchangeCode(exchangeOf(omars))).not.toBeNull();
	});
});

describe("Connections.disconnectAll", () => {
	it("ends every connection and code of the user's, and only theirs", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const [chatGpt, omars] = await Promise.all([
			connectChatGpt(galal),
			connectChatGpt(omar),
			connectClaude(galal),
		]);
		const code = await connections.issueCode(consentOf(galal));

		await connections.disconnectAll(galal);
		expect(await connections.list(galal)).toEqual([]);
		expect(await connections.read(chatGpt.access)).toBeNull();
		expect(await connections.exchangeCode(exchangeOf(code))).toBeNull();
		expect(await connections.read(omars.access)).not.toBeNull();
	});
});
