import { redirect } from "next/navigation";

import { connectApp } from "@/auth/connect";
import { withinDocumentLimit } from "@/auth/limit";
import { protect } from "@/auth/session";
import { ConnectApp, UnknownApp } from "@/components/auth/connect";
import { buildCallbackUrl, checkAuthorization } from "@/oauth/authorize";
import { appOrigin } from "@/server/links";

/**
 * The consent page (oauth/authorize.ts), where an MCP client sends the user to connect it to their
 * account. A request we can't trust says so; one refused goes back to the app; anyone signed out
 * signs in first, then comes back here.
 */
export default async function AuthorizePage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	/** The request checked, its app's document read unless this IP has had too many read. */
	const query = await searchParams;
	const check = await checkAuthorization({
		query,
		origin: appOrigin(),
		allowFetch: withinDocumentLimit,
	});
	if (check.status === "unknown-app") return <UnknownApp />;
	if (check.status === "refused") redirect(check.redirect);
	const signedIn = await protect();

	/** The app as the page names it, the name Allow checks it still has (auth/connect.ts). */
	const app = { name: check.request.client.name, host: check.request.client.host };
	return (
		<ConnectApp
			app={app}
			email={signedIn.user.email}
			cancelUrl={buildCallbackUrl({ callback: check.request.callback, error: "access_denied" })}
			connect={connectApp.bind(null, query, app.name)}
		/>
	);
}
