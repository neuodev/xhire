import {
	ACCESS_TOKEN_LIFETIME_MS,
	msOf,
	newConnectionId,
	type OAuthClientId,
	type UserId,
} from "@xhire/common";
import { uniqueBy } from "remeda";

import { codeChallengeOf, hashToken, newToken } from "@/cipher";
import { batch, db, type Tables } from "@/db";
import {
	type ConnectedApp,
	ConnectedAppSchema,
	type Connection,
	ConnectionSchema,
	type ConnectionTokens,
	type Consent,
	ConsentSchema,
} from "@/schemas/auth";

/** An authorization code's prefix: "xc_Lr7Wq0aP…". */
const AUTHORIZATION_CODE_PREFIX = "xc_";

/** An access token's prefix: "xa_Lr7Wq0aP…". */
const ACCESS_TOKEN_PREFIX = "xa_";

/** A refresh token's prefix: "xr_Lr7Wq0aP…". */
const REFRESH_TOKEN_PREFIX = "xr_";

/** How long an authorization code waits to be exchanged: a minute, as an app exchanges it at once. */
const AUTHORIZATION_CODE_LIFETIME_MS = msOf("1m");

/** How long a refresh token, and so a connection, lasts unused: 30 days, as a session does. */
const REFRESH_TOKEN_LIFETIME_MS = msOf("30d");

/** The columns that keep a pair of tokens: their hashes and when each stops working. */
type TokenColumns = Pick<
	Tables["connections"],
	"accessHash" | "accessExpiresAt" | "refreshHash" | "refreshExpiresAt"
>;

/**
 * The apps a user let act as them through our MCP server (connections), and OAuth's one-time
 * authorization codes that connect them (authorization_codes): the consent page issues the app a
 * code, the app exchanges it for an access token and a refresh token, sends the access token with
 * every call to /mcp, and exchanges the refresh token for a fresh pair before the hour is up. Only
 * the hashes of the code and the tokens are kept. A code or a refresh token used a second time was
 * stolen, and ends the connection it made.
 *
 *   const code = await connections.issueCode({ userId, clientId, clientName, … })
 *                                                   → "xc_Lr7W…"
 *   await connections.exchangeCode({ code, clientId, redirectUri, codeVerifier })
 *                                                   → { access: "xa_3fA9…", refresh: "xr_Q2h4…" }
 *   await connections.read("xa_3fA9…")             → { userId: "3f9a…", clientId }
 *   await connections.refresh({ refreshToken: "xr_Q2h4…", clientId })
 *                                                   → { access: "xa_Zm9v…", refresh: "xr_9b1e…" }
 *   await connections.list(userId)                 → [{ clientId, clientName: "ChatGPT", usedAt }]
 *   await connections.disconnect({ userId, clientId })
 *   await connections.disconnectAll(userId)
 */
export class Connections {
	/**
	 * Keeps what the user allowed and gives the authorization code the app exchanges for its tokens,
	 * shown only now; every expired code is deleted in the same batch.
	 */
	async issueCode(consent: Consent): Promise<string> {
		const { token: code } = newToken(AUTHORIZATION_CODE_PREFIX);
		const now = Date.now();
		await batch([
			db.deleteFrom("authorizationCodes").where("expiresAt", "<=", now),
			db.insertInto("authorizationCodes").values({
				...ConsentSchema.parse(consent),
				hash: await hashToken(code),
				usedAt: null,
				connectionId: null,
				expiresAt: now + AUTHORIZATION_CODE_LIFETIME_MS,
				createdAt: now,
			}),
		]);
		return code;
	}

	/**
	 * Exchanges an authorization code for the connection's tokens, shown only now; null for an
	 * unknown, used or expired code, or an exchange that is not the app's own. The code is used up by
	 * the first exchange, right or wrong, so it works once even when two exchanges race. A used code
	 * exchanged again was stolen, by whoever is second: the connection its first exchange made ends,
	 * as RFC 6749 §4.1.2 asks. Every expired connection is deleted in the same batch as the new one
	 * is made.
	 */
	async exchangeCode({
		code,
		clientId,
		redirectUri,
		codeVerifier,
	}: {
		code: string;
		clientId: OAuthClientId;
		redirectUri: string;
		codeVerifier: string;
	}): Promise<ConnectionTokens | null> {
		const now = Date.now();
		const hash = await hashToken(code);
		const connectionId = newConnectionId();

		/**
		 * The code, if live and unused, marked used by this exchange and the connection it is to make,
		 * so a second exchange finds which to end.
		 */
		const usedCode = await db
			.updateTable("authorizationCodes")
			.set({ usedAt: now, connectionId })
			.where("hash", "=", hash)
			.where("usedAt", "is", null)
			.where("expiresAt", ">", now)
			.returning(["userId", "clientId", "clientName", "redirectUri", "codeChallenge"])
			.executeTakeFirst();
		if (usedCode === undefined) {
			await endReplayed(hash);
			return null;
		}

		/**
		 * The exchange is the app's own: by the app the code was issued to, naming where it sent the
		 * user back, with the code verifier its code challenge was made from.
		 */
		const verifierChallenge = await codeChallengeOf(codeVerifier);
		if (
			usedCode.clientId !== clientId ||
			usedCode.redirectUri !== redirectUri ||
			usedCode.codeChallenge !== verifierChallenge
		)
			return null;

		/** The connection made, under the id the code now names. */
		const issuedTokens = await issueTokens(now);
		await batch([
			db.deleteFrom("connections").where("refreshExpiresAt", "<=", now),
			db.insertInto("connections").values({
				id: connectionId,
				userId: usedCode.userId,
				clientId: usedCode.clientId,
				clientName: usedCode.clientName,
				previousRefreshHash: null,
				createdAt: now,
				...issuedTokens.columns,
			}),
		]);
		return issuedTokens.tokens;
	}

	/** Who a live access token acts as, for a call to /mcp; null for an unknown or expired one. */
	async read(accessToken: string): Promise<Connection | null> {
		const row = await db
			.selectFrom("connections")
			.select(ConnectionSchema.keyof().options)
			.where("accessHash", "=", await hashToken(accessToken))
			.where("accessExpiresAt", ">", Date.now())
			.executeTakeFirst();
		if (row === undefined) return null;
		return ConnectionSchema.parse(row);
	}

	/**
	 * Exchanges the app's refresh token for a fresh pair, shown only now, which replaces both old
	 * tokens and keeps the connection for 30 more days; null for an unknown or expired token, or one
	 * another app holds. The token a refresh replaced coming back means it was stolen, and the thief
	 * or the app has refreshed with it since: no one can tell which holds the live pair, so the
	 * connection ends, and the app must be allowed again (RFC 9700 §4.14.2). Two refreshes racing
	 * with one token look the same: the first gets a pair, the second ends the connection.
	 */
	async refresh({
		refreshToken,
		clientId,
	}: {
		refreshToken: string;
		clientId: OAuthClientId;
	}): Promise<ConnectionTokens | null> {
		const now = Date.now();
		const [refreshHash, issuedTokens] = await Promise.all([
			hashToken(refreshToken),
			issueTokens(now),
		]);

		/** The live token of this app swapped for the fresh pair, and kept as the one replaced. */
		const refreshed = await db
			.updateTable("connections")
			.set({ ...issuedTokens.columns, previousRefreshHash: refreshHash })
			.where("refreshHash", "=", refreshHash)
			.where("clientId", "=", clientId)
			.where("refreshExpiresAt", ">", now)
			.executeTakeFirst();
		if (refreshed.numUpdatedRows === 1n) return issuedTokens.tokens;

		/** Otherwise, a token already replaced ends the connection it was replaced in. */
		await db.deleteFrom("connections").where("previousRefreshHash", "=", refreshHash).execute();
		return null;
	}

	/**
	 * The apps the user has connected, the last used first, each once however many connections it
	 * has (one per machine for Claude Code). When one was last used is when its refresh token was
	 * issued, its expiry less its 30 days: an expiry of Dec 19 → used Nov 19.
	 */
	async list(userId: UserId): Promise<ConnectedApp[]> {
		const rows = await db
			.selectFrom("connections")
			.select(["clientId", "clientName", "refreshExpiresAt"])
			.where("userId", "=", userId)
			.where("refreshExpiresAt", ">", Date.now())
			.orderBy("refreshExpiresAt", "desc")
			.execute();
		return uniqueBy(rows, (row) => row.clientId).map((row) =>
			ConnectedAppSchema.parse({
				clientId: row.clientId,
				clientName: row.clientName,
				usedAt: row.refreshExpiresAt - REFRESH_TOKEN_LIFETIME_MS,
			}),
		);
	}

	/**
	 * Disconnects an app from the user: every one of its connections, whose tokens stop working, and
	 * its codes, so one the user allowed a moment ago connects nothing; in one batch.
	 */
	async disconnect({
		userId,
		clientId,
	}: {
		userId: UserId;
		clientId: OAuthClientId;
	}): Promise<void> {
		await batch([
			db.deleteFrom("connections").where("userId", "=", userId).where("clientId", "=", clientId),
			db
				.deleteFrom("authorizationCodes")
				.where("userId", "=", userId)
				.where("clientId", "=", clientId),
		]);
	}

	/**
	 * Disconnects every app from the user, as resetting their password does, so an app connected by
	 * whoever had it loses it too: every connection and every code, in one batch.
	 */
	async disconnectAll(userId: UserId): Promise<void> {
		await batch([
			db.deleteFrom("connections").where("userId", "=", userId),
			db.deleteFrom("authorizationCodes").where("userId", "=", userId),
		]);
	}
}

/**
 * Ends the connection a used code's first exchange made, as it is exchanged again; nothing for a
 * code unknown, or deleted once expired, or one whose first exchange was refused and made none.
 */
async function endReplayed(hash: string): Promise<void> {
	await db
		.deleteFrom("connections")
		.where("id", "=", (eb) =>
			eb.selectFrom("authorizationCodes").select("connectionId").where("hash", "=", hash),
		)
		.execute();
}

/**
 * A fresh pair of tokens issued at `now`, and the columns that keep them:
 *   now 1761500000000 → accessExpiresAt 1761503600000 (an hour on),
 *                       refreshExpiresAt 1764092000000 (30 days on)
 */
async function issueTokens(
	now: number,
): Promise<{ tokens: ConnectionTokens; columns: TokenColumns }> {
	const tokens = {
		access: newToken(ACCESS_TOKEN_PREFIX).token,
		refresh: newToken(REFRESH_TOKEN_PREFIX).token,
	};
	const [accessHash, refreshHash] = await Promise.all([
		hashToken(tokens.access),
		hashToken(tokens.refresh),
	]);
	return {
		tokens,
		columns: {
			accessHash,
			accessExpiresAt: now + ACCESS_TOKEN_LIFETIME_MS,
			refreshHash,
			refreshExpiresAt: now + REFRESH_TOKEN_LIFETIME_MS,
		},
	};
}
