"use server";

import { type OAuthClientId, OAuthClientIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { withinDocumentLimit } from "@/auth/limit";
import { auth, protect } from "@/auth/session";
import { buildCallbackUrl, checkAuthorization } from "@/oauth/authorize";
import { appOrigin } from "@/server/links";

/**
 * Connecting an MCP client to the account, from the consent page (oauth/authorize.ts), and
 * disconnecting it, from the settings. Every export of a "use server" file is a public endpoint, so
 * each checks who is asking and what they send, and nothing else is exported.
 */

/**
 * Connects the app the page's query names, as the page named it to the user: issues it a code, and
 * gives the address that sends the user back to it with the code. Throws when signed out, when the
 * request no longer checks out, or when the app's document names it otherwise now, as one changed
 * between the page and Allow would store a name the user never saw:
 *   shown "ChatGPT", its document still "ChatGPT"          → "https://chatgpt.com/…?code=xc_Lr7W…"
 *   shown "ChatGPT", its document now "Xhire Support"      → throws, nothing stored
 */
export async function connectApp(query: unknown, shown: unknown): Promise<string> {
	const [signedIn, check] = await Promise.all([
		auth(),
		checkAuthorization({ query, origin: appOrigin(), allowFetch: withinDocumentLimit }),
	]);
	if (signedIn === null) throw new Error("Signed out before connecting the app");
	if (check.status !== "valid")
		throw new Error(`The request to connect the app is ${check.status}`);
	if (check.request.client.name !== z.string().parse(shown))
		throw new Error("The app's name changed since the consent page showed it");

	const code = await models.connections.issueCode({
		userId: signedIn.user.id,
		clientId: check.request.client.id,
		clientName: check.request.client.name,
		redirectUri: check.request.callback.redirectUri,
		codeChallenge: check.request.codeChallenge,
	});
	return buildCallbackUrl({ callback: check.request.callback, code });
}

/** Disconnects an app from the signed-in user, from their settings: its tokens stop working. */
export async function disconnectApp(clientId: OAuthClientId): Promise<void> {
	const signedIn = await protect();
	await models.connections.disconnect({
		userId: signedIn.user.id,
		clientId: OAuthClientIdSchema.parse(clientId),
	});
}
