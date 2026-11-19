"use server";

import { models } from "@xhire/db/worker";

import { auth } from "@/auth/session";
import { buildCallbackUrl, checkAuthorization } from "@/oauth/authorize";
import { appOrigin } from "@/server/links";

/**
 * Connecting an MCP client to the account, from the consent page (oauth/authorize.ts). Every export
 * of a "use server" file is a public endpoint, so it checks the request again as the page did, and
 * nothing else is exported.
 */

/**
 * Connects the app the page's query names: issues it a code, and gives the address that sends the
 * user back to it with the code. Throws when signed out, or when the request no longer checks out.
 */
export async function connectApp(query: unknown): Promise<string> {
	const [signedIn, check] = await Promise.all([
		auth(),
		checkAuthorization({ query, origin: appOrigin() }),
	]);
	if (signedIn === null) throw new Error("Signed out before connecting the app");
	if (check.status !== "valid")
		throw new Error(`The request to connect the app is ${check.status}`);

	const code = await models.connections.issueCode({
		userId: signedIn.user.id,
		clientId: check.request.client.id,
		redirectUri: check.request.callback.redirectUri,
		codeChallenge: check.request.codeChallenge,
	});
	return buildCallbackUrl({ callback: check.request.callback, code });
}
